alter table public.promotions add column version integer not null default 0;
alter table public.store_settings add column version integer not null default 0;
alter table public.store_settings add column logo_url text;
alter table public.store_settings add column collection_hours jsonb check (collection_hours is null or jsonb_typeof(collection_hours) = 'array');

create function public.save_promotion(p_promotion jsonb, p_id uuid default null, p_version integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare promotion_id uuid; current_promotion public.promotions%rowtype; selected_kind public.promotion_kind; item jsonb;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  selected_kind := (p_promotion->>'kind')::public.promotion_kind;
  if coalesce(length(trim(p_promotion->>'name')),0) = 0 then raise exception 'Promotion name is required.'; end if;
  if coalesce(jsonb_typeof(p_promotion->'promotion_products'),'') <> 'array' or jsonb_array_length(p_promotion->'promotion_products') = 0 then raise exception 'Choose at least one product.'; end if;
  if p_id is null then
    insert into public.promotions(name,kind,value,starts_at,ends_at,enabled) values (p_promotion->>'name',selected_kind,(p_promotion->>'value')::integer,(p_promotion->>'starts_at')::timestamptz,(p_promotion->>'ends_at')::timestamptz,(p_promotion->>'enabled')::boolean) returning id into promotion_id;
  else
    select * into current_promotion from public.promotions where id=p_id for update;
    if not found or current_promotion.version is distinct from p_version then raise exception 'This promotion has changed. Refresh and try again.'; end if;
    update public.promotions set name=p_promotion->>'name',kind=selected_kind,value=(p_promotion->>'value')::integer,starts_at=(p_promotion->>'starts_at')::timestamptz,ends_at=(p_promotion->>'ends_at')::timestamptz,enabled=(p_promotion->>'enabled')::boolean,version=version+1 where id=p_id;
    promotion_id := p_id;
    delete from public.promotion_products where promotion_products.promotion_id=p_id;
  end if;
  for item in select value from jsonb_array_elements(p_promotion->'promotion_products') loop
    insert into public.promotion_products(promotion_id,product_id,quantity) values (promotion_id,(item->>'product_id')::uuid,case when selected_kind='combo' then (item->>'quantity')::integer else 1 end);
  end loop;
  return promotion_id;
end;
$$;
revoke all on function public.save_promotion(jsonb,uuid,integer) from public;
grant execute on function public.save_promotion(jsonb,uuid,integer) to authenticated;

create function private.validate_hours(p_hours jsonb) returns void language plpgsql set search_path = '' as $$
declare hours jsonb; day integer; seen integer[] := '{}';
begin
  for hours in select value from jsonb_array_elements(p_hours) loop
    day := (hours->>'day')::integer;
    if day is null or day not between 0 and 6 or day=any(seen) or (hours->>'enabled')::boolean is null then raise exception 'Each day must have unique valid hours.'; end if;
    if (hours->>'opens') is null or (hours->>'closes') is null or (hours->>'opens')::time >= (hours->>'closes')::time then raise exception 'Opening hours must precede closing hours.'; end if;
    seen := array_append(seen,day);
  end loop;
end;
$$;

create function private.validate_settings() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(new.name))=0 then raise exception 'Store name is required.'; end if;
  if new.maximum_advance_days>90 then raise exception 'Advance ordering is limited to 90 days.'; end if;
  perform private.validate_hours(new.trading_hours);
  if new.collection_hours is not null then
    perform private.validate_hours(new.collection_hours);
    if exists (select 1 from jsonb_array_elements(new.collection_hours) collection where (collection->>'enabled')::boolean and not exists (
      select 1 from jsonb_array_elements(new.trading_hours) trading where trading->>'day'=collection->>'day' and (trading->>'enabled')::boolean and (collection->>'opens')::time >= (trading->>'opens')::time and (collection->>'closes')::time <= (trading->>'closes')::time
    )) then raise exception 'Collection hours must fall within trading hours.'; end if;
  end if;
  if new.whatsapp<>'' and new.whatsapp !~ '^[1-9][0-9]{8,14}$' then raise exception 'WhatsApp number must include the country code, using digits only.'; end if;
  new.version := old.version+1;
  return new;
end;
$$;
create trigger validate_store_settings before update on public.store_settings for each row execute function private.validate_settings();

create or replace function private.collection_slots(p_settings public.store_settings, p_preparation_minutes integer)
returns setof timestamptz language sql stable set search_path = '' as $$
  with local_dates as (
    select (now() at time zone 'Africa/Johannesburg')::date + day_offset as local_date
    from generate_series(0, least(p_settings.maximum_advance_days, 90)) day_offset
  ), trading as (
    select local_date, (hours->>'opens')::time as opens, (hours->>'closes')::time as closes
    from local_dates cross join jsonb_array_elements(coalesce(p_settings.collection_hours,p_settings.trading_hours)) hours
    where (hours->>'enabled')::boolean and (hours->>'day')::integer = extract(dow from local_date)
      and not local_date = any(p_settings.unavailable_dates)
  )
  select distinct slot at time zone 'Africa/Johannesburg' as collection_at
  from trading cross join lateral generate_series(local_date + opens, local_date + closes - interval '1 second', make_interval(mins => p_settings.collection_interval_minutes)) slot
  where slot at time zone 'Africa/Johannesburg' >= now() + make_interval(mins => greatest(p_settings.minimum_lead_minutes, p_preparation_minutes))
    and slot at time zone 'Africa/Johannesburg' <= now() + make_interval(days => p_settings.maximum_advance_days)
  order by collection_at
$$;
