create function private.lock_order_products(p_order_id uuid) returns void language sql set search_path = '' as $$
  select product.id from public.products product
  where product.id in (select product_id from public.order_items where order_id = p_order_id)
  order by product.id for update
$$;

create function private.reserve_order_stock(p_order_id uuid) returns void language plpgsql set search_path = '' as $$
declare item record;
begin
  perform private.lock_order_products(p_order_id);
  for item in select product.id, product.name, product.active, product.available, product.track_stock, product.stock_quantity, sum(line.quantity)::integer as quantity
    from public.order_items line join public.products product on product.id = line.product_id
    where line.order_id = p_order_id group by product.id
  loop
    if not item.active or not item.available then raise exception 'Product % is unavailable.', item.name; end if;
    if item.track_stock and item.stock_quantity < item.quantity then raise exception 'Insufficient stock for %.', item.name; end if;
    if item.track_stock then
      update public.products set stock_quantity = stock_quantity - item.quantity where id = item.id;
      update public.order_items set stock_quantity = quantity where order_id = p_order_id and product_id = item.id;
    end if;
  end loop;
  update public.orders set stock_committed = true where id = p_order_id;
end;
$$;

create function private.release_order_stock(p_order_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform private.lock_order_products(p_order_id);
  update public.products product set stock_quantity = coalesce(product.stock_quantity, 0) + reservation.quantity
  from (select product_id, sum(stock_quantity)::integer as quantity from public.order_items where order_id = p_order_id group by product_id) reservation
  where product.id = reservation.product_id and reservation.quantity > 0;
  update public.order_items set stock_quantity = 0 where order_id = p_order_id;
  update public.orders set stock_committed = false where id = p_order_id;
end;
$$;

create function public.transition_order(p_order_id uuid, p_status public.order_status, p_actual_paid_cents integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare current_order public.orders%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  select * into current_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if current_order.status = p_status then return; end if;
  if not coalesce(case current_order.status
    when 'new' then p_status in ('confirmed', 'declined', 'cancelled')
    when 'confirmed' then p_status in ('preparing', 'cancelled')
    when 'preparing' then p_status in ('ready', 'cancelled')
    when 'ready' then p_status in ('completed', 'cancelled')
    else false end, false) then raise exception 'This status transition is not permitted.'; end if;
  if p_status = 'completed' and (p_actual_paid_cents is null or p_actual_paid_cents < 0) then raise exception 'Record the actual amount paid.'; end if;
  if p_status = 'confirmed' and not current_order.stock_committed then perform private.reserve_order_stock(p_order_id); end if;
  if p_status = 'cancelled' and current_order.stock_committed then perform private.release_order_stock(p_order_id); end if;
  update public.orders set status = p_status,
    actual_paid_cents = case when p_status = 'completed' then p_actual_paid_cents else actual_paid_cents end,
    paid_at = case when p_status = 'completed' then now() else paid_at end,
    collected_at = case when p_status = 'completed' then now() else collected_at end,
    updated_at = clock_timestamp() where id = p_order_id;
  insert into public.order_events(order_id, event_type, status, details)
  values (p_order_id, 'status_changed', p_status, jsonb_build_object('previous_status', current_order.status, 'actual_paid_cents', p_actual_paid_cents));
end;
$$;

create function public.edit_order(p_order_id uuid, p_items jsonb, p_instructions text, p_expected_updated_at timestamptz, p_expected_total_cents integer)
returns void language plpgsql security definer set search_path = '' as $$
declare current_order public.orders%rowtype; settings public.store_settings%rowtype; quote jsonb; before_items jsonb;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  select * into current_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if current_order.updated_at is distinct from p_expected_updated_at then raise exception 'This order has changed. Refresh before editing.'; end if;
  if current_order.status not in ('new', 'confirmed', 'preparing', 'ready') then raise exception 'This order cannot be edited.'; end if;
  if length(coalesce(p_instructions, '')) > 1000 then raise exception 'Order instructions must be 1000 characters or fewer.'; end if;
  if coalesce(jsonb_typeof(p_items), '') <> 'array' then raise exception 'Order items are required.'; end if;
  select * into strict settings from public.store_settings where id = 1 for share;
  settings.ordering_enabled := true;
  -- Lock both old and replacement products in one deterministic order.
  perform product.id from public.products product where product.id in (
    select product_id from public.order_items where order_id = p_order_id
    union select (value->>'product_id')::uuid from jsonb_array_elements(p_items)
  ) order by product.id for update;
  select jsonb_agg(to_jsonb(item)) into before_items from public.order_items item where order_id = p_order_id;
  if current_order.stock_committed then perform private.release_order_stock(p_order_id); end if;
  quote := private.quote_order(p_items, settings);
  if p_expected_total_cents is distinct from (quote->>'estimated_total_cents')::integer then raise exception 'The estimated total has changed. Review the latest price.'; end if;
  delete from public.order_items where order_id = p_order_id;
  perform private.write_order_items(p_order_id, quote->'items', current_order.stock_committed);
  update public.orders set instructions = coalesce(p_instructions, ''), estimated_total_cents = (quote->>'estimated_total_cents')::integer,
    cooking_fee_cents = (quote->>'cooking_fee_cents')::integer, discount_cents = (quote->>'discount_cents')::integer,
    stock_committed = current_order.stock_committed, updated_at = clock_timestamp() where id = p_order_id;
  insert into public.order_events(order_id, event_type, status, details)
  values (p_order_id, 'edited', current_order.status, jsonb_build_object('previous_items', before_items, 'previous_total_cents', current_order.estimated_total_cents, 'new_total_cents', quote->'estimated_total_cents'));
end;
$$;

revoke all on function public.transition_order(uuid, public.order_status, integer), public.edit_order(uuid, jsonb, text, timestamptz, integer) from public;
grant execute on function public.transition_order(uuid, public.order_status, integer), public.edit_order(uuid, jsonb, text, timestamptz, integer) to authenticated;

-- The hosted Supabase installation already provides this publication.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then execute 'alter publication supabase_realtime add table public.orders'; end if;
end $$;
