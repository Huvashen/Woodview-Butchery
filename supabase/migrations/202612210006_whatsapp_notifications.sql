alter table public.orders add column whatsapp_opt_in boolean not null default false;

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.order_events(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  audience text not null check (audience in ('customer','staff')),
  event_key text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','skipped')),
  attempts integer not null default 0,
  external_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,audience)
);
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon,authenticated;
grant select on public.notification_outbox to authenticated;
create policy "Admins read notification status" on public.notification_outbox for select to authenticated using (public.is_admin());

create table public.whatsapp_inbound_events (message_id text primary key, received_at timestamptz not null default now());
create table public.whatsapp_sessions (phone text primary key, state jsonb not null default '{}', updated_at timestamptz not null default now());
alter table public.whatsapp_inbound_events enable row level security;
alter table public.whatsapp_sessions enable row level security;
revoke all on public.whatsapp_inbound_events,public.whatsapp_sessions from anon,authenticated;
grant all on public.notification_outbox,public.whatsapp_inbound_events,public.whatsapp_sessions to service_role;

create function private.enqueue_order_notification() returns trigger language plpgsql security definer set search_path = '' as $$
declare settings public.store_settings%rowtype; current_order public.orders%rowtype; event_key text;
begin
  select * into settings from public.store_settings where id=1;
  select * into current_order from public.orders where id=new.order_id;
  event_key := case when new.event_type='edited' then 'edited' else new.status::text end;
  if current_order.whatsapp_opt_in and settings.customer_notifications->>event_key = 'true' then
    insert into public.notification_outbox(event_id,order_id,audience,event_key) values(new.id,new.order_id,'customer',event_key) on conflict do nothing;
  end if;
  if new.event_type='submitted' and settings.staff_whatsapp_alerts then
    insert into public.notification_outbox(event_id,order_id,audience,event_key) values(new.id,new.order_id,'staff','new') on conflict do nothing;
  end if;
  return new;
exception when others then
  raise warning 'Notification enqueue failed for event % (SQLSTATE %)', new.id, sqlstate;
  return new;
end;
$$;
create trigger enqueue_order_notifications after insert on public.order_events for each row execute function private.enqueue_order_notification();

create function public.claim_order_notifications(p_limit integer default 10) returns setof public.notification_outbox
language sql security definer set search_path = '' as $$
  update public.notification_outbox set status='failed',last_error='Delivery outcome unknown after worker interruption',updated_at=now()
  where status='sending' and updated_at < now()-interval '10 minutes';
  update public.notification_outbox notification set status='sending',attempts=attempts+1,updated_at=now()
  where id in (select id from public.notification_outbox where status='pending' order by created_at limit greatest(1,least(p_limit,50)) for update skip locked)
  returning notification.*
$$;
revoke all on function public.claim_order_notifications(integer) from public,anon,authenticated;
grant execute on function public.claim_order_notifications(integer) to service_role;

create function public.quote_whatsapp_order(p_items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare settings public.store_settings%rowtype;
begin
  select * into strict settings from public.store_settings where id=1;
  return private.quote_order(p_items,settings);
end;
$$;
revoke all on function public.quote_whatsapp_order(jsonb) from public,anon,authenticated;
grant execute on function public.quote_whatsapp_order(jsonb),public.get_collection_times(jsonb) to service_role;
create or replace function public.place_order(p_request jsonb, p_source public.order_source default 'website')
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
  if p_source <> 'website' and not public.is_admin() and not (p_source = 'whatsapp' and coalesce(auth.role(),'') = 'service_role') then raise exception 'Administrator access required.'; end if;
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
    estimated_total_cents, cooking_fee_cents, discount_cents, stock_committed, whatsapp_opt_in)
  values (submission, p_source, order_status, name, phone, collection_at, is_asap, instructions,
    (quote->>'estimated_total_cents')::integer, (quote->>'cooking_fee_cents')::integer, (quote->>'discount_cents')::integer, settings.auto_accept, coalesce((p_request->>'whatsapp_opt_in')::boolean,false))
  returning id into order_id;
  perform private.write_order_items(order_id, quote->'items', settings.auto_accept);
  insert into public.order_events (order_id, event_type, status) values (order_id, 'submitted', order_status);
  return private.order_view(order_id);
end;
$$;


grant execute on function public.place_order(jsonb,public.order_source) to service_role;

create function public.opt_out_whatsapp(p_phone text) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.orders set whatsapp_opt_in=false where regexp_replace(case when cellphone like '0%' then '27'||substr(cellphone,2) else cellphone end,'[^0-9]','','g')=p_phone;
  update public.notification_outbox set status='skipped',updated_at=now() where audience='customer' and status='pending' and order_id in (select id from public.orders where not whatsapp_opt_in);
end;
$$;
revoke all on function public.opt_out_whatsapp(text) from public,anon,authenticated;
grant execute on function public.opt_out_whatsapp(text) to service_role;
grant select on public.products,public.store_settings,public.orders to service_role;
