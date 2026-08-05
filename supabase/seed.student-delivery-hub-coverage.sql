begin;

-- demo 전용 대학가 공동수령지. 사용자 화면에는 개발용 구분을 노출하지 않습니다.
insert into public.delivery_hubs (
  id, region_code, name, hub_type, university_name, address_label,
  latitude, longitude, delivery_slots, active, demo_data
)
values
  (md5('campus:kyunghee-international')::uuid, 'yongin-kyunghee', '경희대학교 국제캠퍼스 기숙사 택배보관함', 'dormitory', '경희대학교 국제캠퍼스', '우정원 1층 택배보관함', 37.2407, 127.0807, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:kyunghee-seoul')::uuid, 'dongdaemun-kyunghee', '경희대학교 서울캠퍼스 기숙사 택배보관함', 'dormitory', '경희대학교 서울캠퍼스', '세화원 생활관 입구 택배보관함', 37.5965, 127.0520, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:konkuk')::uuid, 'jayang-dong', '건국대학교 기숙사 공동수령존', 'dormitory', '건국대학교', '쿨하우스 공동수령대', 37.5399, 127.0787, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:hanyang')::uuid, 'seongdong-hanyang', '한양대학교 학생회관 공동수령존', 'campus', '한양대학교', '학생회관 1층 안내데스크 옆', 37.5571, 127.0455, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:korea')::uuid, 'seongbuk-korea', '고려대학교 기숙사 택배보관함', 'dormitory', '고려대학교', '안암학사 택배보관 구역', 37.5897, 127.0322, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:yonsei')::uuid, 'seodaemun-yonsei', '연세대학교 기숙사 택배보관함', 'dormitory', '연세대학교', '무악학사 공동택배실', 37.5656, 126.9388, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:snu')::uuid, 'gwanak-snu', '서울대학교 기숙사 공동수령존', 'dormitory', '서울대학교', '관악학생생활관 공동수령대', 37.4597, 126.9521, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:gangneung-wonju')::uuid, 'gangneung-center', '강릉원주대학교 기숙사 택배보관함', 'dormitory', '강릉원주대학교', '학생생활관 택배보관실', 37.7702, 128.8690, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true),
  (md5('campus:pusan')::uuid, 'busan-pnu', '부산대학교 기숙사 공동수령존', 'dormitory', '부산대학교', '자유관 공동수령대', 35.2337, 129.0800, array['05:00-08:00','09:00-12:00','13:00-18:00'], true, true)
on conflict (region_code, name) do update set
  address_label = excluded.address_label, latitude = excluded.latitude, longitude = excluded.longitude,
  delivery_slots = excluded.delivery_slots, active = true;

select public.ensure_demo_region_coverage('yongin-kyunghee', '경희대학교 국제캠퍼스', 37.2410, 127.0805);
select public.ensure_demo_region_coverage('dongdaemun-kyunghee', '경희대학교 서울캠퍼스', 37.5963, 127.0522);
select public.ensure_demo_region_coverage('jayang-dong', '건국대학교', 37.5399, 127.0787);
select public.ensure_demo_region_coverage('seongdong-hanyang', '한양대학교', 37.5572, 127.0453);
select public.ensure_demo_region_coverage('seongbuk-korea', '고려대학교', 37.5895, 127.0324);
select public.ensure_demo_region_coverage('seodaemun-yonsei', '연세대학교', 37.5658, 126.9386);
select public.ensure_demo_region_coverage('gwanak-snu', '서울대학교', 37.4599, 126.9519);
select public.ensure_demo_region_coverage('gangneung-center', '강원 강릉시', 37.7519, 128.8761);
select public.ensure_demo_region_coverage('busan-pnu', '부산대학교', 35.2339, 129.0798);
select public.ensure_demo_region_coverage('songpa-jamsil', '서울 송파구 잠실동', 37.5133, 127.1001);

insert into public.users (id, anonymous_id, area, latitude, longitude)
values
  ('50000000-0000-4000-8000-000000000001', 'student-hub-demo-01', 'yongin-kyunghee', 37.2407, 127.0807),
  ('50000000-0000-4000-8000-000000000002', 'student-hub-demo-02', 'yongin-kyunghee', 37.2407, 127.0807),
  ('50000000-0000-4000-8000-000000000003', 'student-hub-demo-03', 'yongin-kyunghee', 37.2407, 127.0807),
  ('50000000-0000-4000-8000-000000000004', 'student-hub-demo-04', 'songpa-jamsil', 37.5138, 127.1005),
  ('50000000-0000-4000-8000-000000000005', 'student-hub-demo-05', 'songpa-jamsil', 37.5138, 127.1005),
  ('50000000-0000-4000-8000-000000000006', 'student-hub-demo-06', 'gangneung-center', 37.7515, 128.8766)
on conflict (id) do update set area = excluded.area, latitude = excluded.latitude, longitude = excluded.longitude;

do $$
declare
  v_day timestamp := date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day';
  v_dawn_start timestamptz := (v_day + interval '5 hours') at time zone 'Asia/Seoul';
  v_morning_start timestamptz := (v_day + interval '9 hours') at time zone 'Asia/Seoul';
  v_afternoon_start timestamptz := (v_day + interval '13 hours') at time zone 'Asia/Seoul';
  v_dawn text;
  v_morning text;
  v_afternoon text;
begin
  v_dawn := to_char(v_dawn_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '/' || to_char((v_dawn_start + interval '3 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_morning := to_char(v_morning_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '/' || to_char((v_morning_start + interval '3 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_afternoon := to_char(v_afternoon_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '/' || to_char((v_afternoon_start + interval '5 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  insert into public.orders (
    order_number, user_id, product_name, quantity, unit, original_quantity, original_unit,
    target_quantity, area, delivery_slot, delivery_option, delivery_hub_id, status
  ) values
    ('DG-260805-HUBDEM01', '50000000-0000-4000-8000-000000000001', '부사 사과', 4, '개', 4, '개', 20, 'yongin-kyunghee', v_afternoon, '13:00-18:00', md5('campus:kyunghee-international')::uuid, 'confirmed'),
    ('DG-260805-HUBDEM02', '50000000-0000-4000-8000-000000000002', '바나나', 4, '개', 4, '개', 20, 'yongin-kyunghee', v_afternoon, '13:00-18:00', md5('campus:kyunghee-international')::uuid, 'confirmed'),
    ('DG-260805-HUBDEM03', '50000000-0000-4000-8000-000000000003', '딸기', 2, '팩', 2, '팩', 10, 'yongin-kyunghee', v_afternoon, '13:00-18:00', md5('campus:kyunghee-international')::uuid, 'confirmed'),
    ('DG-260805-HUBDEM04', '50000000-0000-4000-8000-000000000004', '국산 양파', 500, 'g', 500, 'g', 5000, 'songpa-jamsil', v_morning, '09:00-12:00', md5('demo-hub-apartment:songpa-jamsil')::uuid, 'confirmed'),
    ('DG-260805-HUBDEM05', '50000000-0000-4000-8000-000000000005', '무항생제 계란', 6, '개', 6, '개', 30, 'songpa-jamsil', v_morning, '09:00-12:00', md5('demo-hub-apartment:songpa-jamsil')::uuid, 'confirmed'),
    ('DG-260805-HUBDEM06', '50000000-0000-4000-8000-000000000006', '신선 우유', 1, '팩', 1, '개', 10, 'gangneung-center', v_dawn, '05:00-08:00', md5('demo-hub-resident:gangneung-center')::uuid, 'confirmed')
  on conflict (order_number, product_name, unit) do update set
    user_id = excluded.user_id, quantity = excluded.quantity, original_quantity = excluded.original_quantity,
    original_unit = excluded.original_unit, target_quantity = excluded.target_quantity, area = excluded.area,
    delivery_slot = excluded.delivery_slot, delivery_option = excluded.delivery_option,
    delivery_hub_id = excluded.delivery_hub_id, status = excluded.status;
end $$;

commit;
