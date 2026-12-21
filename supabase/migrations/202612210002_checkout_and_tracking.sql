create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.quantity_amount(p_price integer, p_quantity integer, p_unit public.sale_unit)
returns integer language sql immutable set search_path = '' as $$
  select round(p_price::numeric * p_quantity / case when p_unit = 'kg' then 1000 else 1 end)::integer
$$;

create function private.unit_price(p_product public.products)
returns integer language sql stable set search_path = '' as $$
  select least(p_product.price_cents, coalesce(min(case when promotion.kind = 'fixed' then promotion.value
      else round(p_product.price_cents::numeric * (100 - promotion.value) / 100)::integer end), p_product.price_cents))
  from public.promotions promotion
  join public.promotion_products product on product.promotion_id = promotion.id
  where product.product_id = p_product.id and promotion.kind <> 'combo'
    and promotion.enabled and now() between promotion.starts_at and promotion.ends_at
$$;

create function private.quote_order(p_items jsonb, p_settings public.store_settings)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  request_item jsonb;
  selected jsonb;
  option_group jsonb;
  option_choice jsonb;
  item public.products%rowtype;
  quantity integer;
  preparation text;
  selected_options jsonb;
  seen_options text[];
  calculated_items jsonb := '[]';
  base_cents integer;
  unit_cents integer;
  options_cents integer;
  cooking_cents integer;
  product_total integer := 0;
  cooking_total integer := 0;
  order_cooking integer := 0;
  discount integer := 0;
  preparation_minutes integer := 0;
  ordered_quantities jsonb := '{}';
  product_quantity record;
  combo record;
  combo_item record;
  bundle_count integer;
  bundle_price integer;
  available_quantity integer;
begin
  if not p_settings.ordering_enabled then raise exception 'Ordering is temporarily paused.'; end if;
  if coalesce(jsonb_typeof(p_items), '') <> 'array' then raise exception 'Order items must be an array.'; end if;
  if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Choose between 1 and 100 order lines.'; end if;

  for request_item in select value from jsonb_array_elements(p_items) loop
    select * into item from public.products where id = (request_item->>'product_id')::uuid;
    if not found or not item.active or not item.available then raise exception 'A selected product is unavailable.'; end if;
    quantity := (request_item->>'quantity')::integer;
    if quantity is null or quantity < item.min_quantity or quantity > item.max_quantity
      or not (quantity = any(item.quantity_presets) or (item.custom_quantity and mod(quantity - item.min_quantity, item.quantity_increment) = 0)) then
      raise exception 'Invalid quantity for %.', item.name;
    end if;
    preparation := request_item->>'preparation';
    if preparation is null or preparation not in ('raw', 'braaied', 'meal')
      or (item.category = 'cooked-meals' and preparation <> 'meal')
      or (item.category <> 'cooked-meals' and preparation = 'meal') then raise exception 'Invalid preparation for %.', item.name; end if;
    if preparation = 'braaied' and (not item.cooking_allowed or not p_settings.cooking_enabled) then
      raise exception 'Braai preparation is unavailable for %.', item.name;
    end if;
    if length(coalesce(request_item->>'instructions', '')) > 500 then raise exception 'Product instructions must be 500 characters or fewer.'; end if;

    if coalesce(jsonb_typeof(request_item->'options'), '') <> 'array' then raise exception 'Invalid product options.'; end if;
    selected_options := '[]';
    seen_options := '{}';
    options_cents := 0;
    for selected in select value from jsonb_array_elements(request_item->'options') loop
      if selected->>'option_id' is null or selected->>'choice_id' is null or (selected->>'option_id') = any(seen_options) then
        raise exception 'Invalid product option.';
      end if;
      select value into option_group from jsonb_array_elements(item.options)
      where value->>'id' = selected->>'option_id' and (value->'preparations') ? preparation;
      if not found then raise exception 'An option for % is unavailable.', item.name; end if;
      select value into option_choice from jsonb_array_elements(option_group->'choices') where value->>'id' = selected->>'choice_id';
      if not found or coalesce((option_choice->>'price_cents')::integer, -1) < 0 then raise exception 'An option for % is unavailable.', item.name; end if;
      seen_options := array_append(seen_options, selected->>'option_id');
      options_cents := options_cents + private.quantity_amount((option_choice->>'price_cents')::integer, quantity, item.unit);
      selected_options := selected_options || jsonb_build_array(jsonb_build_object(
        'option_id', option_group->>'id', 'option_label', option_group->>'label', 'choice_id', option_choice->>'id',
        'choice_label', option_choice->>'label', 'price_cents', (option_choice->>'price_cents')::integer));
    end loop;

    unit_cents := private.unit_price(item);
    base_cents := private.quantity_amount(unit_cents, quantity, item.unit);
    cooking_cents := 0;
    if preparation in ('braaied', 'meal') then preparation_minutes := greatest(preparation_minutes, item.cooking_minutes); end if;
    if preparation = 'braaied' then
      case p_settings.cooking_method
        when 'order' then order_cooking := p_settings.cooking_fee_cents;
        when 'kg' then if item.unit = 'kg' then cooking_cents := private.quantity_amount(p_settings.cooking_fee_cents, quantity, item.unit); end if;
        when 'item' then if item.unit <> 'kg' then cooking_cents := private.quantity_amount(p_settings.cooking_fee_cents, quantity, item.unit); end if;
        when 'product' then cooking_cents := private.quantity_amount(item.cooking_fee_cents, quantity, item.unit);
        else null;
      end case;
    end if;

    product_total := product_total + base_cents + options_cents;
    cooking_total := cooking_total + cooking_cents;
    ordered_quantities := jsonb_set(ordered_quantities, array[item.id::text], to_jsonb(coalesce((ordered_quantities->>item.id::text)::integer, 0) + quantity));
    calculated_items := calculated_items || jsonb_build_array(jsonb_build_object(
      'product_id', item.id, 'product_name', item.name, 'category', item.category, 'unit', item.unit, 'quantity', quantity,
      'preparation', preparation, 'options', selected_options, 'instructions', coalesce(request_item->>'instructions', ''),
      'price_cents', unit_cents, 'options_cents', options_cents, 'cooking_cents', cooking_cents,
      'subtotal_cents', base_cents + options_cents + cooking_cents, 'stock_quantity', case when item.track_stock then quantity else 0 end));
  end loop;

  for product_quantity in select key::uuid as product_id, value::integer as quantity from jsonb_each_text(ordered_quantities) loop
    select * into item from public.products where id = product_quantity.product_id;
    if item.track_stock and product_quantity.quantity > item.stock_quantity then raise exception 'Insufficient stock for %.', item.name; end if;
  end loop;

  -- Eligible combo quantities are consumed once, deterministically by promotion ID.
  for combo in select * from public.promotions where kind = 'combo' and enabled and now() between starts_at and ends_at order by id loop
    bundle_count := null;
    bundle_price := 0;
    for combo_item in select * from public.promotion_products where promotion_id = combo.id loop
      available_quantity := coalesce((ordered_quantities->>combo_item.product_id::text)::integer, 0);
      bundle_count := least(coalesce(bundle_count, available_quantity / combo_item.quantity), available_quantity / combo_item.quantity);
      select * into item from public.products where id = combo_item.product_id;
      bundle_price := bundle_price + private.quantity_amount(private.unit_price(item), combo_item.quantity, item.unit);
    end loop;
    if coalesce(bundle_count, 0) > 0 and bundle_price > combo.value then
      discount := discount + bundle_count * (bundle_price - combo.value);
      for combo_item in select * from public.promotion_products where promotion_id = combo.id loop
        ordered_quantities := jsonb_set(ordered_quantities, array[combo_item.product_id::text], to_jsonb((ordered_quantities->>combo_item.product_id::text)::integer - bundle_count * combo_item.quantity));
      end loop;
    end if;
  end loop;

  discount := least(discount, coalesce((select sum(private.quantity_amount((value->>'price_cents')::integer, (value->>'quantity')::integer, (value->>'unit')::public.sale_unit)) from jsonb_array_elements(calculated_items)), 0)::integer);
  return jsonb_build_object('items', calculated_items, 'product_total_cents', product_total,
    'cooking_fee_cents', cooking_total + order_cooking, 'order_cooking_cents', order_cooking,
    'discount_cents', discount, 'estimated_total_cents', product_total + cooking_total + order_cooking - discount,
    'preparation_minutes', preparation_minutes);
end;
$$;

create function private.collection_slots(p_settings public.store_settings, p_preparation_minutes integer)
returns setof timestamptz language sql stable set search_path = '' as $$
  with local_dates as (
    select (now() at time zone 'Africa/Johannesburg')::date + day_offset as local_date
    from generate_series(0, least(p_settings.maximum_advance_days, 90)) day_offset
  ), trading as (
    select local_date, (hours->>'opens')::time as opens, (hours->>'closes')::time as closes
    from local_dates cross join jsonb_array_elements(p_settings.trading_hours) hours
    where (hours->>'enabled')::boolean and (hours->>'day')::integer = extract(dow from local_date)
      and not local_date = any(p_settings.unavailable_dates)
  )
  select distinct slot at time zone 'Africa/Johannesburg' as collection_at
  from trading cross join lateral generate_series(local_date + opens, local_date + closes - interval '1 second', make_interval(mins => p_settings.collection_interval_minutes)) slot
  where slot at time zone 'Africa/Johannesburg' >= now() + make_interval(mins => greatest(p_settings.minimum_lead_minutes, p_preparation_minutes))
    and slot at time zone 'Africa/Johannesburg' <= now() + make_interval(days => p_settings.maximum_advance_days)
  order by collection_at
$$;

create function private.order_view(p_order_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('reference', o.reference, 'tracking_token', o.tracking_token, 'status', o.status,
    'collection_at', o.collection_at, 'collection_asap', o.collection_asap, 'estimated_total_cents', o.estimated_total_cents,
    'cooking_fee_cents', o.cooking_fee_cents, 'discount_cents', o.discount_cents, 'created_at', o.created_at,
    'updated_at', o.updated_at, 'order_items', coalesce((select jsonb_agg(to_jsonb(i) - 'stock_quantity' order by i.id) from public.order_items i where i.order_id = o.id), '[]'))
  from public.orders o where o.id = p_order_id
$$;

create function private.write_order_items(p_order_id uuid, p_items jsonb, p_commit_stock boolean)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.order_items (order_id, product_id, product_name, category, unit, quantity, preparation, options,
    instructions, price_cents, options_cents, cooking_cents, subtotal_cents, stock_quantity)
  select p_order_id, item.product_id, item.product_name, item.category, item.unit, item.quantity, item.preparation, item.options,
    item.instructions, item.price_cents, item.options_cents, item.cooking_cents, item.subtotal_cents, case when p_commit_stock then item.stock_quantity else 0 end
  from jsonb_to_recordset(p_items) as item(product_id uuid, product_name text, category public.product_category, unit public.sale_unit,
    quantity integer, preparation text, options jsonb, instructions text, price_cents integer, options_cents integer, cooking_cents integer, subtotal_cents integer, stock_quantity integer);
  if p_commit_stock then
    update public.products product set stock_quantity = product.stock_quantity - stock.quantity
    from (select product_id, sum(stock_quantity)::integer as quantity from public.order_items where order_id = p_order_id group by product_id) stock
    where product.id = stock.product_id and stock.quantity > 0;
  end if;
end;
$$;

create function public.get_collection_times(p_items jsonb)
returns setof timestamptz language plpgsql security definer stable set search_path = '' as $$
declare settings public.store_settings%rowtype; quote jsonb;
begin
  select * into strict settings from public.store_settings where id = 1;
  quote := private.quote_order(p_items, settings);
  return query select * from private.collection_slots(settings, (quote->>'preparation_minutes')::integer);
end;
$$;

create function public.place_order(p_request jsonb, p_source public.order_source default 'website')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  settings public.store_settings%rowtype;
  requested_items jsonb := p_request->'items';
  submission uuid := (p_request->>'submission_id')::uuid;
  order_id uuid;
  order_status public.order_status;
  collection_at timestamptz;
  is_asap boolean := coalesce((p_request->>'collection_asap')::boolean, false);
  name text := trim(coalesce(p_request->>'customer_name', ''));
  phone text := regexp_replace(coalesce(p_request->>'cellphone', ''), '[ ()-]', '', 'g');
  instructions text := coalesce(p_request->>'instructions', '');
  quote jsonb;
begin
  if p_source <> 'website' and not public.is_admin() then raise exception 'Administrator access required.'; end if;
  if submission is null then raise exception 'A submission ID is required.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(submission::text, 0));
  select id into order_id from public.orders where submission_id = submission;
  if found then return private.order_view(order_id); end if;

  if length(name) not between 1 and 120 then raise exception 'Enter a valid customer name.'; end if;
  if phone !~ '^\+?[0-9]{9,15}$' then raise exception 'Enter a valid cellphone number.'; end if;
  if length(instructions) > 1000 then raise exception 'Order instructions must be 1000 characters or fewer.'; end if;
  select * into strict settings from public.store_settings where id = 1 for share;
  if coalesce(jsonb_typeof(requested_items), '') <> 'array' then raise exception 'Order items are required.'; end if;
  perform product.id from public.products product where product.id in (select (value->>'product_id')::uuid from jsonb_array_elements(requested_items)) order by product.id for update;
  quote := private.quote_order(requested_items, settings);
  if (p_request->>'expected_total_cents')::integer is distinct from (quote->>'estimated_total_cents')::integer then
    raise exception 'The estimated order total has changed. Refresh your basket and review the current price.';
  end if;
  if is_asap then
    select min(slot) into collection_at from private.collection_slots(settings, (quote->>'preparation_minutes')::integer) slot;
  else
    select slot into collection_at from private.collection_slots(settings, (quote->>'preparation_minutes')::integer) slot where slot = (p_request->>'collection_at')::timestamptz limit 1;
  end if;
  if collection_at is null then raise exception 'Choose an available collection time.'; end if;
  order_status := case when settings.auto_accept then 'confirmed'::public.order_status else 'new'::public.order_status end;
  insert into public.orders (submission_id, source, status, customer_name, cellphone, collection_at, collection_asap, instructions,
    estimated_total_cents, cooking_fee_cents, discount_cents, stock_committed)
  values (submission, p_source, order_status, name, phone, collection_at, is_asap, instructions,
    (quote->>'estimated_total_cents')::integer, (quote->>'cooking_fee_cents')::integer, (quote->>'discount_cents')::integer, settings.auto_accept)
  returning id into order_id;
  perform private.write_order_items(order_id, quote->'items', settings.auto_accept);
  insert into public.order_events (order_id, event_type, status) values (order_id, 'submitted', order_status);
  return private.order_view(order_id);
end;
$$;

create function public.track_order(p_token uuid)
returns jsonb language sql security definer stable set search_path = '' as $$
  select private.order_view(id) from public.orders where tracking_token = p_token
$$;

create function public.cancel_new_order(p_token uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare order_row public.orders%rowtype;
begin
  select * into order_row from public.orders where tracking_token = p_token for update;
  if not found then raise exception 'Order not found.'; end if;
  if order_row.status = 'cancelled' then return private.order_view(order_row.id); end if;
  if order_row.status <> 'new' then raise exception 'Please contact the store to cancel an accepted order.'; end if;
  update public.orders set status = 'cancelled', updated_at = now() where id = order_row.id;
  insert into public.order_events (order_id, event_type, status) values (order_row.id, 'customer_cancelled', 'cancelled');
  return private.order_view(order_row.id);
end;
$$;

revoke all on function public.get_collection_times(jsonb), public.place_order(jsonb, public.order_source), public.track_order(uuid), public.cancel_new_order(uuid) from public;
grant execute on function public.get_collection_times(jsonb), public.place_order(jsonb, public.order_source), public.track_order(uuid), public.cancel_new_order(uuid) to anon, authenticated;
