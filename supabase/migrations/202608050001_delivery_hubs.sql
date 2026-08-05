begin;

create table if not exists public.delivery_hubs (
  id uuid primary key default gen_random_uuid(),
  region_code text not null,
  name text not null,
  hub_type text not null check (hub_type in ('campus', 'dormitory', 'apartment', 'neighborhood')),
  university_name text,
  residential_name text,
  address_label text not null,
  latitude numeric(9, 6) not null,
  longitude numeric(9, 6) not null,
  delivery_slots text[] not null default array['05:00-08:00', '09:00-12:00', '13:00-18:00'],
  active boolean not null default true,
  demo_data boolean not null default false,
  created_at timestamptz not null default now(),
  unique (region_code, name)
);

alter table public.orders add column if not exists delivery_hub_id uuid references public.delivery_hubs(id);
alter table public.orders add column if not exists delivery_destination text;
update public.orders set delivery_destination = '' where delivery_destination is null;
alter table public.orders alter column delivery_destination set default '';
alter table public.orders alter column delivery_destination set not null;
alter table public.group_orders add column if not exists delivery_hub_id uuid references public.delivery_hubs(id);
alter table public.group_orders add column if not exists delivery_destination text not null default '';
alter table public.marts add column if not exists delivery_hub_ids uuid[] not null default '{}';
alter table public.marts add column if not exists minimum_order integer not null default 0 check (minimum_order >= 0);

alter table public.group_orders drop constraint if exists group_orders_product_name_unit_area_delivery_slot_key;
alter table public.group_orders drop constraint if exists group_orders_product_unit_area_slot_hub_key;
alter table public.group_orders add constraint group_orders_product_unit_area_slot_hub_key
  unique (product_name, unit, area, delivery_slot, delivery_hub_id, delivery_destination);

create index if not exists delivery_hubs_region_idx on public.delivery_hubs (region_code, active);
create index if not exists orders_hub_group_idx on public.orders (delivery_hub_id, delivery_slot, status);
create index if not exists group_orders_hub_slot_idx on public.group_orders (delivery_hub_id, delivery_slot, status);

drop trigger if exists orders_sync_group_order on public.orders;
drop function if exists public.refresh_group_order(text, text, text, text, text, numeric);

create or replace function public.refresh_group_order(
  p_product_name text,
  p_unit text,
  p_area text,
  p_delivery_slot text,
  p_delivery_option text,
  p_target_quantity numeric,
  p_delivery_hub_id uuid,
  p_delivery_destination text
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
    and delivery_hub_id is not distinct from p_delivery_hub_id
    and delivery_destination = coalesce(trim(p_delivery_destination), '')
    and status in ('pending', 'confirmed');

  if v_current > 0 then
    insert into public.group_orders (
      product_name, unit, area, delivery_slot, delivery_option, delivery_hub_id, delivery_destination,
      target_quantity, current_quantity, participant_count, status
    ) values (
      p_product_name, p_unit, p_area, p_delivery_slot, p_delivery_option, p_delivery_hub_id, coalesce(trim(p_delivery_destination), ''),
      p_target_quantity, v_current, v_participants,
      case when v_current >= p_target_quantity then 'ready' else 'collecting' end
    )
    on conflict (product_name, unit, area, delivery_slot, delivery_hub_id, delivery_destination) do update set
      delivery_option = excluded.delivery_option,
      target_quantity = excluded.target_quantity,
      current_quantity = excluded.current_quantity,
      participant_count = excluded.participant_count,
      status = excluded.status,
      updated_at = now();
  else
    update public.group_orders
    set current_quantity = 0, participant_count = 0, status = 'cancelled', updated_at = now()
    where product_name = p_product_name
      and unit = p_unit
      and area = p_area
      and delivery_slot = p_delivery_slot
      and delivery_hub_id is not distinct from p_delivery_hub_id
      and delivery_destination = coalesce(trim(p_delivery_destination), '');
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
    perform public.refresh_group_order(old.product_name, old.unit, old.area, old.delivery_slot, old.delivery_option, old.target_quantity, old.delivery_hub_id, old.delivery_destination);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.refresh_group_order(new.product_name, new.unit, new.area, new.delivery_slot, new.delivery_option, new.target_quantity, new.delivery_hub_id, new.delivery_destination);
  end if;
  return coalesce(new, old);
end;
$$;

create trigger orders_sync_group_order
after insert or update or delete on public.orders
for each row execute function public.sync_group_order_from_order();

drop function if exists public.create_pending_order(text, text, text, numeric, numeric, text, text, jsonb);
create or replace function public.create_pending_order(
  p_order_number text,
  p_anonymous_id text,
  p_area text,
  p_latitude numeric,
  p_longitude numeric,
  p_delivery_slot text,
  p_delivery_option text,
  p_delivery_hub_id uuid,
  p_delivery_destination text,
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
  if p_order_number !~ '^DG-[0-9]{6}-[A-Z0-9]{8}$' then raise exception 'invalid order number'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'items are required'; end if;
  if exists (select 1 from public.orders where order_number = p_order_number) then raise exception 'order number already exists'; end if;
  if not exists (select 1 from public.delivery_hubs where id = p_delivery_hub_id and region_code = p_area and active) then
    raise exception 'active delivery hub not found';
  end if;

  insert into public.users (anonymous_id, area, latitude, longitude)
  values (p_anonymous_id, p_area, p_latitude, p_longitude)
  on conflict (anonymous_id) do update set area = excluded.area, latitude = excluded.latitude, longitude = excluded.longitude
  returning id into v_user_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    insert into public.orders (
      order_number, user_id, product_name, quantity, unit, original_quantity, original_unit,
      target_quantity, area, delivery_slot, delivery_option, delivery_hub_id, delivery_destination, status
    ) values (
      p_order_number, v_user_id, trim(v_item->>'productName'), (v_item->>'quantity')::numeric,
      v_item->>'unit', (v_item->>'originalQuantity')::numeric, v_item->>'originalUnit',
      (v_item->>'targetQuantity')::numeric, p_area, p_delivery_slot, p_delivery_option,
      p_delivery_hub_id, coalesce(trim(p_delivery_destination), ''), 'pending'
    );
  end loop;
  return jsonb_build_object('orderNumber', p_order_number, 'userId', v_user_id, 'status', 'pending');
end;
$$;

create or replace function public.confirm_order_match(
  p_order_number text, p_anonymous_id text, p_group_order_id uuid, p_mart_id uuid,
  p_distance_km numeric, p_product_amount integer, p_delivery_fee integer,
  p_final_estimated_amount integer, p_selection_reason text, p_candidate_results jsonb, p_order_details jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid;
begin
  select id into v_user_id from public.users where anonymous_id = p_anonymous_id;
  if v_user_id is null then raise exception 'user not found'; end if;
  if not exists (
    select 1 from public.orders o
    join public.group_orders g on g.product_name = o.product_name and g.unit = o.unit
      and g.area = o.area and g.delivery_slot = o.delivery_slot
      and g.delivery_hub_id is not distinct from o.delivery_hub_id
      and g.delivery_destination = coalesce(o.delivery_destination, '')
    where o.order_number = p_order_number and o.user_id = v_user_id and o.status = 'pending' and g.id = p_group_order_id
  ) then raise exception 'pending order group not found'; end if;
  perform 1 from public.orders where order_number = p_order_number and user_id = v_user_id for update;
  update public.orders set status = 'confirmed' where order_number = p_order_number and user_id = v_user_id and status = 'pending';
  insert into public.matches (
    order_number, group_order_id, user_id, mart_id, distance_km, product_amount, delivery_fee,
    final_estimated_amount, selection_reason, candidate_results, order_details, status
  ) values (
    p_order_number, p_group_order_id, v_user_id, p_mart_id, p_distance_km, p_product_amount, p_delivery_fee,
    p_final_estimated_amount, p_selection_reason, p_candidate_results, p_order_details, 'confirmed'
  ) on conflict (order_number) do update set
    group_order_id = excluded.group_order_id, mart_id = excluded.mart_id, distance_km = excluded.distance_km,
    product_amount = excluded.product_amount, delivery_fee = excluded.delivery_fee,
    final_estimated_amount = excluded.final_estimated_amount, selection_reason = excluded.selection_reason,
    candidate_results = excluded.candidate_results, order_details = excluded.order_details,
    status = 'confirmed', created_at = now();
  return jsonb_build_object('orderNumber', p_order_number, 'status', 'confirmed');
end;
$$;

create or replace function public.ensure_demo_region_coverage(
  p_region_code text,
  p_region_name text,
  p_latitude numeric,
  p_longitude numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hub_ids uuid[];
  v_limited_hub_ids uuid[];
  v_mart_a uuid := md5('demo-mart-a:' || p_region_code)::uuid;
  v_mart_b uuid := md5('demo-mart-b:' || p_region_code)::uuid;
  v_mart_c uuid := md5('demo-mart-c:' || p_region_code)::uuid;
begin
  if p_region_code = '' or p_latitude not between 32 and 39 or p_longitude not between 124 and 132 then
    raise exception 'invalid demo region';
  end if;

  insert into public.delivery_hubs (id, region_code, name, hub_type, residential_name, address_label, latitude, longitude, active, demo_data)
  values
    (md5('demo-hub-apartment:' || p_region_code)::uuid, p_region_code, p_region_name || ' 아파트 공동택배함', 'apartment', p_region_name, '아파트 관리동 앞 무인 택배보관함', p_latitude + 0.0005, p_longitude + 0.0004, true, true),
    (md5('demo-hub-resident:' || p_region_code)::uuid, p_region_code, p_region_name || ' 주민 공동수령존', 'neighborhood', p_region_name, '생활권 중심 안내 표지 옆 공동수령대', p_latitude - 0.0004, p_longitude + 0.0005, true, true),
    (md5('demo-hub-neighborhood:' || p_region_code)::uuid, p_region_code, p_region_name || ' 생활권 공동택배함', 'neighborhood', p_region_name, '생활권 입구 공동택배함', p_latitude + 0.0003, p_longitude - 0.0005, true, true),
    (md5('demo-hub-custom:' || p_region_code)::uuid, p_region_code, '직접 입력한 배송지', 'neighborhood', p_region_name, '선택 후 상세 공동수령 위치를 입력해 주세요', p_latitude, p_longitude, true, true)
  on conflict (region_code, name) do update set
    address_label = excluded.address_label, latitude = excluded.latitude, longitude = excluded.longitude, active = true;

  select array_agg(id order by id) into v_hub_ids from public.delivery_hubs where region_code = p_region_code and active;
  v_limited_hub_ids := v_hub_ids[1:greatest(1, least(2, cardinality(v_hub_ids)))];

  insert into public.marts (id, name, latitude, longitude, delivery_fee, minimum_order, delivery_areas, delivery_hub_ids, delivery_slots)
  values
    (v_mart_a, p_region_name || ' 청춘마켓', p_latitude + 0.0030, p_longitude + 0.0020, 1900, 0, array[p_region_code], v_hub_ids, array['05:00-08:00','09:00-12:00','13:00-18:00']),
    (v_mart_b, p_region_name || ' 캠퍼스마켓', p_latitude + 0.0060, p_longitude + 0.0010, 1200, 0, array[p_region_code], v_hub_ids, array['05:00-08:00','09:00-12:00','13:00-18:00']),
    (v_mart_c, p_region_name || ' 생활마트', p_latitude + 0.0050, p_longitude - 0.0025, 0, 5000, array[p_region_code], v_limited_hub_ids, array['13:00-18:00'])
  on conflict (name) do update set
    latitude = excluded.latitude, longitude = excluded.longitude, delivery_fee = excluded.delivery_fee,
    minimum_order = excluded.minimum_order, delivery_areas = excluded.delivery_areas,
    delivery_hub_ids = excluded.delivery_hub_ids, delivery_slots = excluded.delivery_slots;

  insert into public.mart_products (mart_id, product_name, price_per_unit, price_unit, stock_quantity, portion_unit, unit)
  select mart.id, product.name, product.base_price + mart.price_delta, product.price_unit,
    greatest(product.portion, product.stock - mart.stock_delta),
    case when mart.coarse_portion and product.unit = 'g' then 100 else product.portion end,
    product.unit
  from (values (v_mart_a, 0, 0, false), (v_mart_b, 25, 1000, false), (v_mart_c, 45, 2000, true)) as mart(id, price_delta, stock_delta, coarse_portion)
  cross join (values
    ('국산 양파', 180, 100, 100000, 1, 'g'), ('햇감자', 160, 100, 100000, 1, 'g'),
    ('완숙 토마토', 210, 100, 100000, 1, 'g'), ('부사 사과', 1100, 1, 10000, 1, '개'),
    ('바나나', 800, 1, 10000, 1, '개'), ('딸기', 5900, 1, 5000, 1, '팩'),
    ('무항생제 계란', 390, 1, 10000, 1, '개'), ('신선 우유', 2300, 1, 5000, 1, '팩'),
    ('요거트', 1200, 1, 5000, 1, '팩'), ('냉장 닭가슴살', 1100, 100, 100000, 1, 'g'),
    ('돼지고기', 1380, 100, 100000, 1, 'g'), ('쌀', 14500, 1, 5000, 1, '봉'),
    ('라면', 760, 1, 10000, 1, '봉'), ('국산 대파', 1600, 1, 5000, 1, '봉'),
    ('두부', 1450, 1, 5000, 1, '팩')
  ) as product(name, base_price, price_unit, stock, portion, unit)
  on conflict (mart_id, product_name, unit) do update set
    price_per_unit = excluded.price_per_unit, price_unit = excluded.price_unit,
    stock_quantity = excluded.stock_quantity, portion_unit = excluded.portion_unit, updated_at = now();

  return jsonb_build_object('regionCode', p_region_code, 'hubCount', cardinality(v_hub_ids), 'martCount', 3);
end;
$$;

alter table public.delivery_hubs enable row level security;
revoke all on public.delivery_hubs from anon, authenticated;
grant all on public.delivery_hubs to service_role;
revoke all on function public.refresh_group_order(text, text, text, text, text, numeric, uuid, text) from public, anon, authenticated;
revoke all on function public.create_pending_order(text, text, text, numeric, numeric, text, text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.ensure_demo_region_coverage(text, text, numeric, numeric) from public, anon, authenticated;
grant execute on function public.create_pending_order(text, text, text, numeric, numeric, text, text, uuid, text, jsonb) to service_role;
grant execute on function public.ensure_demo_region_coverage(text, text, numeric, numeric) to service_role;

commit;

NOTIFY pgrst, 'reload schema';
