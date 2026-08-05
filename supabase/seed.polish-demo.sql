begin;

-- 전국 선택 UI 시연용 상품 재고. 기존 테스트 마트 3곳에만 추가됩니다.
insert into public.mart_products (mart_id, product_name, price_per_unit, price_unit, stock_quantity, portion_unit, unit)
values
  ('10000000-0000-4000-8000-000000000001', '완숙 토마토', 220, 100, 20000, 100, 'g'),
  ('10000000-0000-4000-8000-000000000001', '바나나', 900, 1, 80, 1, '개'),
  ('10000000-0000-4000-8000-000000000001', '딸기', 6500, 1, 30, 1, '팩'),
  ('10000000-0000-4000-8000-000000000001', '냉장 닭가슴살', 1200, 100, 15000, 100, 'g'),
  ('10000000-0000-4000-8000-000000000001', '돼지고기', 1450, 100, 18000, 100, 'g'),
  ('10000000-0000-4000-8000-000000000001', '요거트', 1300, 1, 50, 1, '팩'),
  ('10000000-0000-4000-8000-000000000001', '쌀', 15800, 1, 25, 1, '봉'),
  ('10000000-0000-4000-8000-000000000001', '라면', 850, 1, 100, 1, '봉'),
  ('10000000-0000-4000-8000-000000000001', '두부', 1600, 1, 40, 1, '팩'),
  ('10000000-0000-4000-8000-000000000002', '완숙 토마토', 205, 100, 16000, 500, 'g'),
  ('10000000-0000-4000-8000-000000000002', '바나나', 820, 1, 60, 2, '개'),
  ('10000000-0000-4000-8000-000000000002', '딸기', 6100, 1, 24, 1, '팩'),
  ('10000000-0000-4000-8000-000000000002', '냉장 닭가슴살', 1150, 100, 12000, 500, 'g'),
  ('10000000-0000-4000-8000-000000000002', '돼지고기', 1380, 100, 14000, 500, 'g'),
  ('10000000-0000-4000-8000-000000000002', '요거트', 1200, 1, 40, 2, '팩'),
  ('10000000-0000-4000-8000-000000000002', '쌀', 14900, 1, 20, 1, '봉'),
  ('10000000-0000-4000-8000-000000000002', '라면', 790, 1, 80, 5, '봉'),
  ('10000000-0000-4000-8000-000000000002', '두부', 1500, 1, 35, 1, '팩'),
  ('10000000-0000-4000-8000-000000000003', '완숙 토마토', 210, 100, 18000, 100, 'g'),
  ('10000000-0000-4000-8000-000000000003', '바나나', 850, 1, 70, 1, '개'),
  ('10000000-0000-4000-8000-000000000003', '딸기', 6300, 1, 28, 1, '팩'),
  ('10000000-0000-4000-8000-000000000003', '냉장 닭가슴살', 1180, 100, 14000, 100, 'g'),
  ('10000000-0000-4000-8000-000000000003', '돼지고기', 1410, 100, 16000, 100, 'g'),
  ('10000000-0000-4000-8000-000000000003', '요거트', 1250, 1, 45, 1, '팩'),
  ('10000000-0000-4000-8000-000000000003', '쌀', 15300, 1, 22, 1, '봉'),
  ('10000000-0000-4000-8000-000000000003', '라면', 820, 1, 90, 1, '봉'),
  ('10000000-0000-4000-8000-000000000003', '두부', 1550, 1, 38, 1, '팩')
on conflict (mart_id, product_name, unit) do update set
  price_per_unit = excluded.price_per_unit,
  price_unit = excluded.price_unit,
  stock_quantity = excluded.stock_quantity,
  portion_unit = excluded.portion_unit,
  updated_at = now();

insert into public.users (id, anonymous_id, area, latitude, longitude)
values
  ('20000000-0000-4000-8000-000000000011', 'polish-demo-user-01', 'seongsu-1ga', 37.5446, 127.0559),
  ('20000000-0000-4000-8000-000000000012', 'polish-demo-user-02', 'seongsu-1ga', 37.5448, 127.0561),
  ('20000000-0000-4000-8000-000000000013', 'polish-demo-user-03', 'seongsu-1ga', 37.5444, 127.0557)
on conflict (id) do update set area = excluded.area, latitude = excluded.latitude, longitude = excluded.longitude;

do $$
declare
  v_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day 20 hours') at time zone 'Asia/Seoul';
  v_end timestamptz;
  v_slot text;
begin
  v_end := v_start + interval '2 hours';
  v_slot := to_char(v_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '/' || to_char(v_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  insert into public.orders (order_number, user_id, product_name, quantity, unit, original_quantity, original_unit, target_quantity, area, delivery_slot, delivery_option, status)
  values
    ('DG-000000-DEMO0001', '20000000-0000-4000-8000-000000000011', '국산 양파', 500, 'g', 500, 'g', 5000, 'seongsu-1ga', v_slot, '20:00-22:00', 'confirmed'),
    ('DG-000000-DEMO0002', '20000000-0000-4000-8000-000000000012', '국산 양파', 1000, 'g', 1, 'kg', 5000, 'seongsu-1ga', v_slot, '20:00-22:00', 'confirmed'),
    ('DG-000000-DEMO0003', '20000000-0000-4000-8000-000000000011', '햇감자', 1000, 'g', 1, 'kg', 5000, 'seongsu-1ga', v_slot, '20:00-22:00', 'confirmed'),
    ('DG-000000-DEMO0004', '20000000-0000-4000-8000-000000000013', '햇감자', 500, 'g', 500, 'g', 5000, 'seongsu-1ga', v_slot, '20:00-22:00', 'confirmed'),
    ('DG-000000-DEMO0005', '20000000-0000-4000-8000-000000000012', '무항생제 계란', 12, '개', 12, '개', 30, 'seongsu-1ga', v_slot, '20:00-22:00', 'confirmed'),
    ('DG-000000-DEMO0006', '20000000-0000-4000-8000-000000000013', '부사 사과', 6, '개', 6, '개', 20, 'seongsu-1ga', v_slot, '20:00-22:00', 'confirmed')
  on conflict (order_number, product_name, unit) do update set
    user_id = excluded.user_id,
    quantity = excluded.quantity,
    original_quantity = excluded.original_quantity,
    original_unit = excluded.original_unit,
    target_quantity = excluded.target_quantity,
    area = excluded.area,
    delivery_slot = excluded.delivery_slot,
    delivery_option = excluded.delivery_option,
    status = excluded.status;
end $$;

commit;
