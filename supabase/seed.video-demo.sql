begin;

-- demo 전용: 2분 영상 촬영 당일 다시 실행하면 다음 날 오후 공동배송 데이터가 일정하게 준비됩니다.
insert into public.delivery_hubs (
  id, region_code, name, hub_type, university_name, address_label,
  latitude, longitude, delivery_slots, active, demo_data
)
values (
  md5('campus:kyunghee-international')::uuid,
  'yongin-kyunghee',
  '경희대학교 국제캠퍼스 기숙사 택배보관함',
  'dormitory',
  '경희대학교 국제캠퍼스',
  '우정원 1층 택배보관함',
  37.2407,
  127.0807,
  array['05:00-08:00','09:00-12:00','13:00-18:00'],
  true,
  true
)
on conflict (region_code, name) do update set
  address_label = excluded.address_label,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  delivery_slots = excluded.delivery_slots,
  active = true;

select public.ensure_demo_region_coverage(
  'yongin-kyunghee', '경희대학교 국제캠퍼스', 37.2410, 127.0805
);

-- 최저가와 가장 가까운 마트가 다르게 보이도록 실제 가격·배송비 조건을 구분합니다.
update public.marts
set delivery_fee = 2400
where id = md5('demo-mart-a:yongin-kyunghee')::uuid;

update public.marts
set delivery_fee = 900
where id = md5('demo-mart-b:yongin-kyunghee')::uuid;

update public.mart_products
set price_per_unit = greatest(1, price_per_unit - 20), updated_at = now()
where mart_id = md5('demo-mart-b:yongin-kyunghee')::uuid;

-- 조건 제외 사유도 화면에서 확인할 수 있는 반경 밖 비교 마트입니다.
insert into public.marts (
  id, name, latitude, longitude, delivery_fee, minimum_order,
  delivery_areas, delivery_hub_ids, delivery_slots
)
values (
  md5('video-demo-far-mart:yongin-kyunghee')::uuid,
  '경희대 외곽 창고마트',
  37.2710,
  127.0805,
  0,
  0,
  array['yongin-kyunghee'],
  array[md5('campus:kyunghee-international')::uuid],
  array['05:00-08:00','09:00-12:00','13:00-18:00']
)
on conflict (name) do update set
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  delivery_fee = excluded.delivery_fee,
  delivery_areas = excluded.delivery_areas,
  delivery_hub_ids = excluded.delivery_hub_ids,
  delivery_slots = excluded.delivery_slots;

insert into public.mart_products (
  mart_id, product_name, price_per_unit, price_unit, stock_quantity, portion_unit, unit
)
values
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '국산 양파', 130, 100, 100000, 1, 'g'),
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '햇감자', 120, 100, 100000, 1, 'g'),
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '완숙 토마토', 160, 100, 100000, 1, 'g'),
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '부사 사과', 850, 1, 10000, 1, '개'),
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '바나나', 600, 1, 10000, 1, '개'),
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '딸기', 4900, 1, 5000, 1, '팩'),
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '무항생제 계란', 310, 1, 10000, 1, '개'),
  (md5('video-demo-far-mart:yongin-kyunghee')::uuid, '신선 우유', 1900, 1, 5000, 1, '팩')
on conflict (mart_id, product_name, unit) do update set
  price_per_unit = excluded.price_per_unit,
  price_unit = excluded.price_unit,
  stock_quantity = excluded.stock_quantity,
  portion_unit = excluded.portion_unit,
  updated_at = now();

insert into public.users (id, anonymous_id, area, latitude, longitude)
values
  ('70000000-0000-4000-8000-000000000001', 'video-demo-student-01', 'yongin-kyunghee', 37.2407, 127.0807),
  ('70000000-0000-4000-8000-000000000002', 'video-demo-student-02', 'yongin-kyunghee', 37.2407, 127.0807),
  ('70000000-0000-4000-8000-000000000003', 'video-demo-student-03', 'yongin-kyunghee', 37.2407, 127.0807),
  ('70000000-0000-4000-8000-000000000004', 'video-demo-student-04', 'yongin-kyunghee', 37.2407, 127.0807),
  ('70000000-0000-4000-8000-000000000005', 'video-demo-student-05', 'yongin-kyunghee', 37.2407, 127.0807),
  ('70000000-0000-4000-8000-000000000006', 'video-demo-student-06', 'yongin-kyunghee', 37.2407, 127.0807),
  ('70000000-0000-4000-8000-000000000007', 'video-demo-student-07', 'yongin-kyunghee', 37.2407, 127.0807),
  ('70000000-0000-4000-8000-000000000008', 'video-demo-student-08', 'yongin-kyunghee', 37.2407, 127.0807)
on conflict (id) do update set
  area = excluded.area,
  latitude = excluded.latitude,
  longitude = excluded.longitude;

-- 재실행해도 참여 수량이 중복되지 않도록 영상용 주문만 교체합니다.
delete from public.orders
where user_id between '70000000-0000-4000-8000-000000000001'::uuid
                  and '70000000-0000-4000-8000-000000000008'::uuid;

do $$
declare
  v_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day 13 hours') at time zone 'Asia/Seoul';
  v_slot text;
  v_hub uuid := md5('campus:kyunghee-international')::uuid;
begin
  v_slot := to_char(v_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    || '/'
    || to_char((v_start + interval '5 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  insert into public.orders (
    order_number, user_id, product_name, quantity, unit, original_quantity, original_unit,
    target_quantity, area, delivery_slot, delivery_option, delivery_hub_id, delivery_destination, status
  ) values
    ('DG-VIDEO-DEMO01', '70000000-0000-4000-8000-000000000001', '부사 사과', 2, '개', 2, '개', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO01', '70000000-0000-4000-8000-000000000001', '신선 우유', 1, '팩', 1, '팩', 10, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO01', '70000000-0000-4000-8000-000000000001', '햇감자', 1000, 'g', 1, 'kg', 5000, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO02', '70000000-0000-4000-8000-000000000002', '부사 사과', 3, '개', 3, '개', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO02', '70000000-0000-4000-8000-000000000002', '무항생제 계란', 6, '개', 6, '개', 30, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO03', '70000000-0000-4000-8000-000000000003', '부사 사과', 2, '개', 2, '개', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO03', '70000000-0000-4000-8000-000000000003', '바나나', 2, '개', 2, '개', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO04', '70000000-0000-4000-8000-000000000004', '부사 사과', 3, '개', 3, '개', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO04', '70000000-0000-4000-8000-000000000004', '딸기', 1, '팩', 1, '팩', 10, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO05', '70000000-0000-4000-8000-000000000005', '부사 사과', 2, '개', 2, '개', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO05', '70000000-0000-4000-8000-000000000005', '국산 양파', 500, 'g', 500, 'g', 5000, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO06', '70000000-0000-4000-8000-000000000006', '신선 우유', 1, '팩', 1, '팩', 10, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO06', '70000000-0000-4000-8000-000000000006', '무항생제 계란', 6, '개', 6, '개', 30, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO07', '70000000-0000-4000-8000-000000000007', '바나나', 4, '개', 4, '개', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO07', '70000000-0000-4000-8000-000000000007', '무항생제 계란', 6, '개', 6, '개', 30, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO08', '70000000-0000-4000-8000-000000000008', '국산 양파', 500, 'g', 500, 'g', 5000, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO08', '70000000-0000-4000-8000-000000000008', '딸기', 1, '팩', 1, '팩', 10, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed'),
    ('DG-VIDEO-DEMO08', '70000000-0000-4000-8000-000000000008', '라면', 5, '봉', 5, '봉', 20, 'yongin-kyunghee', v_slot, '13:00-18:00', v_hub, '', 'confirmed');
end $$;

-- 영상용 공동수요의 마감 기준은 seed 실행 시각으로 한 번만 고정됩니다.
-- 화면 새로고침은 이 값을 바꾸지 않으며 서버가 created_at + 24시간으로 closes_at을 계산합니다.
update public.group_orders as grouped
set created_at = now(), updated_at = now()
where grouped.area = 'yongin-kyunghee'
  and grouped.delivery_hub_id = md5('campus:kyunghee-international')::uuid
  and exists (
    select 1
    from public.orders as demo_order
    where demo_order.order_number like 'DG-VIDEO-DEMO%'
      and demo_order.product_name = grouped.product_name
      and demo_order.unit = grouped.unit
      and demo_order.area = grouped.area
      and demo_order.delivery_slot = grouped.delivery_slot
      and demo_order.delivery_hub_id = grouped.delivery_hub_id
  );

commit;
