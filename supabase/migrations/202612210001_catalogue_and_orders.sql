create type public.product_category as enum ('fresh-meat', 'cooked-meals', 'braai-packs');
create type public.sale_unit as enum ('kg', 'item', 'pack');
create type public.cooking_method as enum ('free', 'order', 'kg', 'item', 'product');
create type public.promotion_kind as enum ('fixed', 'percentage', 'combo');
create type public.order_source as enum ('website', 'manual', 'whatsapp');
create type public.order_status as enum ('new', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled', 'declined');

-- Prices are stored in cents. Kilogram quantities are stored as integer grams.
-- Item and pack quantities are stored as integer counts.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  image_url text,
  category public.product_category not null,
  unit public.sale_unit not null,
  price_cents integer not null check (price_cents >= 0),
  quantity_presets integer[] not null check (cardinality(quantity_presets) > 0),
  min_quantity integer not null check (min_quantity > 0),
  max_quantity integer not null check (max_quantity >= min_quantity),
  quantity_increment integer not null check (quantity_increment > 0),
  custom_quantity boolean not null default false,
  active boolean not null default true,
  available boolean not null default true,
  track_stock boolean not null default false,
  stock_quantity integer check (stock_quantity >= 0),
  cooking_allowed boolean not null default false,
  cooking_fee_cents integer not null default 0 check (cooking_fee_cents >= 0),
  cooking_minutes integer not null default 0 check (cooking_minutes >= 0),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  created_at timestamptz not null default now(),
  check (not track_stock or stock_quantity is not null)
);

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  kind public.promotion_kind not null,
  -- Fixed and combo values are cents; percentage values are whole percentages.
  value integer not null check (value >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  enabled boolean not null default true,
  check (kind <> 'percentage' or value between 1 and 100)
);

create table public.promotion_products (
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  -- For a combo, quantity is the amount of this product in each deal.
  quantity integer not null default 1 check (quantity > 0),
  primary key (promotion_id, product_id)
);

create table public.store_settings (
  id integer primary key default 1 check (id = 1),
  name text not null default 'Woodview Butchery',
  address text not null default 'Phoenix, KwaZulu-Natal',
  phone text not null default '',
  whatsapp text not null default '',
  ordering_enabled boolean not null default true,
  auto_accept boolean not null default false,
  cooking_enabled boolean not null default true,
  cooking_method public.cooking_method not null default 'free',
  cooking_fee_cents integer not null default 0 check (cooking_fee_cents >= 0),
  minimum_lead_minutes integer not null default 30 check (minimum_lead_minutes >= 0),
  maximum_advance_days integer not null default 7 check (maximum_advance_days > 0),
  collection_interval_minutes integer not null default 30 check (collection_interval_minutes between 5 and 120),
  trading_hours jsonb not null default '[]' check (jsonb_typeof(trading_hours) = 'array'),
  unavailable_dates date[] not null default '{}',
  customer_notifications jsonb not null default '{"new":true,"confirmed":true,"ready":true,"cancelled":true,"declined":true,"edited":true}' check (jsonb_typeof(customer_notifications) = 'object'),
  audible_alerts boolean not null default true,
  staff_whatsapp_alerts boolean not null default false
);

insert into public.store_settings (trading_hours) values ('[
  {"day":0,"opens":"08:00","closes":"15:00","enabled":true},
  {"day":1,"opens":"08:00","closes":"18:00","enabled":true},
  {"day":2,"opens":"08:00","closes":"18:00","enabled":true},
  {"day":3,"opens":"08:00","closes":"18:00","enabled":true},
  {"day":4,"opens":"08:00","closes":"18:00","enabled":true},
  {"day":5,"opens":"08:00","closes":"18:00","enabled":true},
  {"day":6,"opens":"08:00","closes":"18:00","enabled":true}
]');

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create function public.is_admin() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.admin_users where user_id = auth.uid()) $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('WB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  tracking_token uuid not null unique default gen_random_uuid(),
  submission_id uuid not null unique,
  source public.order_source not null,
  status public.order_status not null default 'new',
  customer_name text not null check (length(trim(customer_name)) > 0),
  cellphone text not null check (length(trim(cellphone)) > 0),
  collection_at timestamptz not null,
  collection_asap boolean not null default false,
  instructions text not null default '',
  estimated_total_cents integer not null check (estimated_total_cents >= 0),
  cooking_fee_cents integer not null default 0 check (cooking_fee_cents >= 0),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  stock_committed boolean not null default false,
  actual_paid_cents integer check (actual_paid_cents >= 0),
  paid_at timestamptz,
  collected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'completed' or (actual_paid_cents is not null and paid_at is not null and collected_at is not null))
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  category public.product_category not null,
  unit public.sale_unit not null,
  quantity integer not null check (quantity > 0),
  preparation text not null check (preparation in ('raw', 'braaied', 'meal')),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  instructions text not null default '',
  price_cents integer not null check (price_cents >= 0),
  options_cents integer not null default 0 check (options_cents >= 0),
  cooking_cents integer not null default 0 check (cooking_cents >= 0),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0)
);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  status public.order_status not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index orders_status_collection_idx on public.orders(status, collection_at);
create index order_items_order_idx on public.order_items(order_id);
create index order_events_order_idx on public.order_events(order_id, created_at);
create index promotion_products_product_idx on public.promotion_products(product_id);

alter table public.products enable row level security;
alter table public.promotions enable row level security;
alter table public.promotion_products enable row level security;
alter table public.store_settings enable row level security;
alter table public.admin_users enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;

-- Catalogue reads are public. Admin mutations are explicit; order writes use RPCs.
create policy "Published products" on public.products for select to anon, authenticated using (active);
create policy "Admins manage products" on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Active promotions" on public.promotions for select to anon, authenticated using (enabled and now() between starts_at and ends_at);
create policy "Admins manage promotions" on public.promotions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Active promotion products" on public.promotion_products for select to anon, authenticated using (exists (select 1 from public.promotions p where p.id = promotion_id and p.enabled and now() between p.starts_at and p.ends_at));
create policy "Admins manage promotion products" on public.promotion_products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Public store settings" on public.store_settings for select to anon, authenticated using (true);
create policy "Admins update settings" on public.store_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins read orders" on public.orders for select to authenticated using (public.is_admin());
create policy "Admins read order items" on public.order_items for select to authenticated using (public.is_admin());
create policy "Admins read order history" on public.order_events for select to authenticated using (public.is_admin());

revoke all on public.admin_users, public.orders, public.order_items, public.order_events from anon, authenticated;
grant select on public.orders, public.order_items, public.order_events to authenticated;
grant select on public.products, public.promotions, public.promotion_products, public.store_settings to anon, authenticated;
grant insert, update, delete on public.products, public.promotions, public.promotion_products to authenticated;
grant update on public.store_settings to authenticated;
