begin;

create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  anonymous_id text not null unique,
  area text not null,
  latitude numeric(9, 6) not null,
  longitude numeric(9, 6) not null,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  product_name text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit text not null check (unit in ('g', '개', '봉', '팩')),
  original_quantity numeric(14, 3) not null check (original_quantity > 0),
  original_unit text not null check (original_unit in ('g', 'kg', '개', '봉', '팩')),
  target_quantity numeric(14, 3) not null check (target_quantity > 0),
  area text not null,
  delivery_slot text not null,
  delivery_option text not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (order_number, product_name, unit)
);

create table if not exists public.group_orders (
  id uuid primary key default gen_random_uuid(),
  product_name text not null,
  unit text not null check (unit in ('g', '개', '봉', '팩')),
  area text not null,
  delivery_slot text not null,
  delivery_option text not null,
  target_quantity numeric(14, 3) not null check (target_quantity > 0),
  current_quantity numeric(14, 3) not null default 0 check (current_quantity >= 0),
  participant_count integer not null default 0 check (participant_count >= 0),
  status text not null default 'collecting' check (status in ('collecting', 'ready', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_name, unit, area, delivery_slot)
);

create table if not exists public.marts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  latitude numeric(9, 6) not null,
  longitude numeric(9, 6) not null,
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  delivery_areas text[] not null default '{}',
  delivery_slots text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.mart_products (
  id uuid primary key default gen_random_uuid(),
  mart_id uuid not null references public.marts(id) on delete cascade,
  product_name text not null,
  price_per_unit integer not null check (price_per_unit >= 0),
  price_unit numeric(14, 3) not null check (price_unit > 0),
  stock_quantity numeric(14, 3) not null check (stock_quantity >= 0),
  portion_unit numeric(14, 3) not null check (portion_unit > 0),
  unit text not null check (unit in ('g', '개', '봉', '팩')),
  updated_at timestamptz not null default now(),
  unique (mart_id, product_name, unit)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  group_order_id uuid not null references public.group_orders(id),
  user_id uuid not null references public.users(id),
  mart_id uuid not null references public.marts(id),
  distance_km numeric(8, 3) not null check (distance_km >= 0),
  product_amount integer not null check (product_amount >= 0),
  delivery_fee integer not null check (delivery_fee >= 0),
  final_estimated_amount integer not null check (final_estimated_amount >= 0),
  selection_reason text not null,
  candidate_results jsonb not null default '[]'::jsonb,
  order_details jsonb not null default '{}'::jsonb,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists users_anonymous_id_idx on public.users (anonymous_id);
create index if not exists orders_group_idx on public.orders (product_name, unit, area, delivery_slot, status);
create index if not exists orders_user_history_idx on public.orders (user_id, created_at desc);
create index if not exists orders_order_number_idx on public.orders (order_number);
create index if not exists group_orders_slot_idx on public.group_orders (area, delivery_slot, status);
create index if not exists mart_products_lookup_idx on public.mart_products (mart_id, product_name, unit);
create index if not exists matches_user_history_idx on public.matches (user_id, created_at desc);

create or replace function public.refresh_group_order(
  p_product_name text,
  p_unit text,
  p_area text,
  p_delivery_slot text,
  p_delivery_option text,
  p_target_quantity numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current numeric(14, 3);
  v_participants integer;
begin
  select coalesce(sum(quantity), 0), count(distinct order_number)
    into v_current, v_participants
  from public.orders
  where product_name = p_product_name
    and unit = p_unit
    and area = p_area
    and delivery_slot = p_delivery_slot
    and status in ('pending', 'confirmed');

  if v_current > 0 then
    insert into public.group_orders (
      product_name,
      unit,
      area,
      delivery_slot,
      delivery_option,
      target_quantity,
      current_quantity,
      participant_count,
      status
    ) values (
      p_product_name,
      p_unit,
      p_area,
      p_delivery_slot,
      p_delivery_option,
      p_target_quantity,
      v_current,
      v_participants,
      case when v_current >= p_target_quantity then 'ready' else 'collecting' end
    )
    on conflict (product_name, unit, area, delivery_slot) do update set
      delivery_option = excluded.delivery_option,
      target_quantity = excluded.target_quantity,
      current_quantity = excluded.current_quantity,
      participant_count = excluded.participant_count,
      status = excluded.status,
      updated_at = now();
  else
    update public.group_orders
    set current_quantity = 0,
        participant_count = 0,
        status = 'cancelled',
        updated_at = now()
    where product_name = p_product_name
      and unit = p_unit
      and area = p_area
      and delivery_slot = p_delivery_slot;
  end if;
end;
$$;

create or replace function public.sync_group_order_from_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.refresh_group_order(
      old.product_name,
      old.unit,
      old.area,
      old.delivery_slot,
      old.delivery_option,
      old.target_quantity
    );
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    perform public.refresh_group_order(
      new.product_name,
      new.unit,
      new.area,
      new.delivery_slot,
      new.delivery_option,
      new.target_quantity
    );
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists orders_sync_group_order on public.orders;
create trigger orders_sync_group_order
after insert or update or delete on public.orders
for each row execute function public.sync_group_order_from_order();

create or replace function public.create_pending_order(
  p_order_number text,
  p_anonymous_id text,
  p_area text,
  p_latitude numeric,
  p_longitude numeric,
  p_delivery_slot text,
  p_delivery_option text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_item jsonb;
begin
  if p_order_number !~ '^DG-[0-9]{6}-[A-Z0-9]{8}$' then
    raise exception 'invalid order number';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items are required';
  end if;
  if exists (select 1 from public.orders where order_number = p_order_number) then
    raise exception 'order number already exists';
  end if;

  insert into public.users (anonymous_id, area, latitude, longitude)
  values (p_anonymous_id, p_area, p_latitude, p_longitude)
  on conflict (anonymous_id) do update set
    area = excluded.area,
    latitude = excluded.latitude,
    longitude = excluded.longitude
  returning id into v_user_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    insert into public.orders (
      order_number,
      user_id,
      product_name,
      quantity,
      unit,
      original_quantity,
      original_unit,
      target_quantity,
      area,
      delivery_slot,
      delivery_option,
      status
    ) values (
      p_order_number,
      v_user_id,
      trim(v_item->>'productName'),
      (v_item->>'quantity')::numeric,
      v_item->>'unit',
      (v_item->>'originalQuantity')::numeric,
      v_item->>'originalUnit',
      (v_item->>'targetQuantity')::numeric,
      p_area,
      p_delivery_slot,
      p_delivery_option,
      'pending'
    );
  end loop;

  return jsonb_build_object('orderNumber', p_order_number, 'userId', v_user_id, 'status', 'pending');
end;
$$;

create or replace function public.confirm_order_match(
  p_order_number text,
  p_anonymous_id text,
  p_group_order_id uuid,
  p_mart_id uuid,
  p_distance_km numeric,
  p_product_amount integer,
  p_delivery_fee integer,
  p_final_estimated_amount integer,
  p_selection_reason text,
  p_candidate_results jsonb,
  p_order_details jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  select id into v_user_id
  from public.users
  where anonymous_id = p_anonymous_id;

  if v_user_id is null then
    raise exception 'user not found';
  end if;
  if not exists (
    select 1
    from public.orders o
    join public.group_orders g
      on g.product_name = o.product_name
     and g.unit = o.unit
     and g.area = o.area
     and g.delivery_slot = o.delivery_slot
    where o.order_number = p_order_number
      and o.user_id = v_user_id
      and o.status = 'pending'
      and g.id = p_group_order_id
  ) then
    raise exception 'pending order group not found';
  end if;

  perform 1 from public.orders
  where order_number = p_order_number and user_id = v_user_id
  for update;

  update public.orders
  set status = 'confirmed'
  where order_number = p_order_number
    and user_id = v_user_id
    and status = 'pending';

  insert into public.matches (
    order_number,
    group_order_id,
    user_id,
    mart_id,
    distance_km,
    product_amount,
    delivery_fee,
    final_estimated_amount,
    selection_reason,
    candidate_results,
    order_details,
    status
  ) values (
    p_order_number,
    p_group_order_id,
    v_user_id,
    p_mart_id,
    p_distance_km,
    p_product_amount,
    p_delivery_fee,
    p_final_estimated_amount,
    p_selection_reason,
    p_candidate_results,
    p_order_details,
    'confirmed'
  )
  on conflict (order_number) do update set
    group_order_id = excluded.group_order_id,
    mart_id = excluded.mart_id,
    distance_km = excluded.distance_km,
    product_amount = excluded.product_amount,
    delivery_fee = excluded.delivery_fee,
    final_estimated_amount = excluded.final_estimated_amount,
    selection_reason = excluded.selection_reason,
    candidate_results = excluded.candidate_results,
    order_details = excluded.order_details,
    status = 'confirmed',
    created_at = now();

  return jsonb_build_object('orderNumber', p_order_number, 'status', 'confirmed');
end;
$$;

create or replace function public.cancel_order(
  p_order_number text,
  p_anonymous_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  select id into v_user_id from public.users where anonymous_id = p_anonymous_id;
  if v_user_id is null then
    raise exception 'user not found';
  end if;

  update public.orders
  set status = 'cancelled'
  where order_number = p_order_number
    and user_id = v_user_id
    and status in ('pending', 'confirmed');

  if not found then
    raise exception 'active order not found';
  end if;

  update public.matches
  set status = 'cancelled'
  where order_number = p_order_number and user_id = v_user_id;

  return jsonb_build_object('orderNumber', p_order_number, 'status', 'cancelled');
end;
$$;

alter table public.users enable row level security;
alter table public.orders enable row level security;
alter table public.group_orders enable row level security;
alter table public.marts enable row level security;
alter table public.mart_products enable row level security;
alter table public.matches enable row level security;

revoke all on public.users, public.orders, public.group_orders, public.marts, public.mart_products, public.matches from anon, authenticated;
grant all on public.users, public.orders, public.group_orders, public.marts, public.mart_products, public.matches to service_role;
revoke all on function public.refresh_group_order(text, text, text, text, text, numeric) from public, anon, authenticated;
revoke all on function public.sync_group_order_from_order() from public, anon, authenticated;
revoke all on function public.create_pending_order(text, text, text, numeric, numeric, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.confirm_order_match(text, text, uuid, uuid, numeric, integer, integer, integer, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.cancel_order(text, text) from public, anon, authenticated;
grant execute on function public.create_pending_order(text, text, text, numeric, numeric, text, text, jsonb) to service_role;
grant execute on function public.confirm_order_match(text, text, uuid, uuid, numeric, integer, integer, integer, text, jsonb, jsonb) to service_role;
grant execute on function public.cancel_order(text, text) to service_role;

commit;
