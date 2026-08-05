begin;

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

  select array_agg(id order by id) into v_hub_ids
  from public.delivery_hubs
  where region_code = p_region_code and active;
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

revoke all on function public.ensure_demo_region_coverage(text, text, numeric, numeric) from public, anon, authenticated;
grant execute on function public.ensure_demo_region_coverage(text, text, numeric, numeric) to service_role;

commit;

NOTIFY pgrst, 'reload schema';
