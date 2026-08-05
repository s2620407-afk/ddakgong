begin;

-- demo 전용: 세 시간대와 다양한 식품 공동수요를 시연하기 위한 데이터입니다.
update public.marts
set delivery_slots = array['05:00-08:00', '09:00-12:00', '13:00-18:00']
where id in (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003'
);

insert into public.mart_products (mart_id, product_name, price_per_unit, price_unit, stock_quantity, portion_unit, unit)
values
  ('10000000-0000-4000-8000-000000000001', '바나나', 900, 1, 80, 1, '개'),
  ('10000000-0000-4000-8000-000000000001', '딸기', 6500, 1, 30, 1, '팩'),
  ('10000000-0000-4000-8000-000000000001', '완숙 토마토', 220, 100, 20000, 100, 'g'),
  ('10000000-0000-4000-8000-000000000002', '바나나', 820, 1, 60, 2, '개'),
  ('10000000-0000-4000-8000-000000000002', '딸기', 6100, 1, 24, 1, '팩'),
  ('10000000-0000-4000-8000-000000000002', '완숙 토마토', 205, 100, 16000, 500, 'g'),
  ('10000000-0000-4000-8000-000000000003', '바나나', 850, 1, 70, 1, '개'),
  ('10000000-0000-4000-8000-000000000003', '딸기', 6300, 1, 28, 1, '팩'),
  ('10000000-0000-4000-8000-000000000003', '완숙 토마토', 210, 100, 18000, 100, 'g')
on conflict (mart_id, product_name, unit) do update set
  price_per_unit = excluded.price_per_unit,
  price_unit = excluded.price_unit,
  stock_quantity = excluded.stock_quantity,
  portion_unit = excluded.portion_unit,
  updated_at = now();

insert into public.users (id, anonymous_id, area, latitude, longitude)
values
  ('30000000-0000-4000-8000-000000000001', 'region-timeslot-demo-01', 'seongsu-1ga', 37.5446, 127.0559),
  ('30000000-0000-4000-8000-000000000002', 'region-timeslot-demo-02', 'seongsu-1ga', 37.5448, 127.0561),
  ('30000000-0000-4000-8000-000000000003', 'region-timeslot-demo-03', 'seongsu-1ga', 37.5444, 127.0557),
  ('30000000-0000-4000-8000-000000000004', 'region-timeslot-demo-04', 'seongsu-1ga', 37.5450, 127.0555),
  ('30000000-0000-4000-8000-000000000005', 'region-timeslot-demo-05', 'seongsu-1ga', 37.5442, 127.0563),
  ('30000000-0000-4000-8000-000000000006', 'region-timeslot-demo-06', 'seongsu-1ga', 37.5449, 127.0558),
  ('30000000-0000-4000-8000-000000000007', 'region-timeslot-demo-07', 'seongsu-1ga', 37.5443, 127.0560)
on conflict (id) do update set area = excluded.area, latitude = excluded.latitude, longitude = excluded.longitude;

do $$
declare
  v_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day 13 hours') at time zone 'Asia/Seoul';
  v_end timestamptz := v_start + interval '5 hours';
  v_slot text;
begin
  v_slot := to_char(v_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '/' || to_char(v_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  insert into public.orders (order_number, user_id, product_name, quantity, unit, original_quantity, original_unit, target_quantity, area, delivery_slot, delivery_option, status)
  values
    ('DG-260805-RTD00001', '30000000-0000-4000-8000-000000000001', '부사 사과', 4, '개', 4, '개', 20, 'seongsu-1ga', v_slot, '13:00-18:00', 'confirmed'),
    ('DG-260805-RTD00002', '30000000-0000-4000-8000-000000000002', '바나나', 4, '개', 4, '개', 20, 'seongsu-1ga', v_slot, '13:00-18:00', 'confirmed'),
    ('DG-260805-RTD00003', '30000000-0000-4000-8000-000000000003', '딸기', 2, '팩', 2, '팩', 10, 'seongsu-1ga', v_slot, '13:00-18:00', 'confirmed'),
    ('DG-260805-RTD00004', '30000000-0000-4000-8000-000000000004', '완숙 토마토', 500, 'g', 500, 'g', 5000, 'seongsu-1ga', v_slot, '13:00-18:00', 'confirmed'),
    ('DG-260805-RTD00005', '30000000-0000-4000-8000-000000000005', '햇감자', 1000, 'g', 1, 'kg', 5000, 'seongsu-1ga', v_slot, '13:00-18:00', 'confirmed'),
    ('DG-260805-RTD00006', '30000000-0000-4000-8000-000000000006', '국산 양파', 500, 'g', 500, 'g', 5000, 'seongsu-1ga', v_slot, '13:00-18:00', 'confirmed'),
    ('DG-260805-RTD00007', '30000000-0000-4000-8000-000000000007', '무항생제 계란', 6, '개', 6, '개', 30, 'seongsu-1ga', v_slot, '13:00-18:00', 'confirmed')
  on conflict (order_number, product_name, unit) do update set
    user_id = excluded.user_id, quantity = excluded.quantity, original_quantity = excluded.original_quantity,
    original_unit = excluded.original_unit, target_quantity = excluded.target_quantity, area = excluded.area,
    delivery_slot = excluded.delivery_slot, delivery_option = excluded.delivery_option, status = excluded.status;
end $$;

commit;
