# 딱공 프로젝트 HANDOFF

> 기준 날짜: 2026-08-04
> 프로젝트: `/Users/hyun_yu/ddakgong`

## 1. 현재 런타임 경계

- 주문·사용자·공동수요·마트·상품·최종 매칭 저장소: Supabase Postgres
- 브라우저 localStorage 용도: `ddakgong-anonymous-id` UUID 1개만 저장
- DB의 `users.anonymous_id`: 브라우저 원본 UUID가 아니라 서버 HMAC-SHA256 결과
- 자연어 구조화: 서버의 OpenAI Responses API + strict JSON Schema
- OpenAI 실패/미설정: 로컬 규칙 파서 결과를 검토 화면에 열고 직접 수정 가능
- 거리·재고·소분·배송·가격·최종 선택: `lib/order.ts`의 결정적 규칙 코드
- 지도: 외부 지도 SDK가 아니라 실제 좌표를 2km 좌표계에 투영한 경량 시각화
- 키가 없는 상태: 실제 기능처럼 위장하지 않고 DB/AI 설정 필요 상태 표시
- seed 마트·상품: DB에 실제 저장되지만 운영 제휴 데이터가 아닌 기능 검증용 가상 데이터

## 2. 사용자 흐름

1. 브라우저 UUID를 생성하거나 복원한다.
2. `/api/config`에서 DB·AI 설정 여부만 받는다. 키 값은 반환하지 않는다.
3. 자연어 주문을 `/api/parse-order`로 보낸다.
4. OpenAI 결과 또는 정확히 표시된 로컬 fallback 결과를 사용자가 확인·수정한다.
5. `/api/orders` POST가 확인된 품목을 정규화하고 `create_pending_order` RPC로 DB에 저장한다.
6. DB 트리거가 같은 상품명·기준단위·지역·절대 배송범위의 `group_orders`를 재계산한다.
7. 서버가 같은 지역·배송범위의 pending/confirmed 주문과 DB 마트·상품을 읽는다.
8. Haversine 2km → 재고 → 개인별 소분 → 배송 지역 → 배송시간을 검사한다.
9. 통과 마트별 상품금액+배송비를 계산하고 최저 공동 총액, 동률이면 가까운 마트를 선택한다.
10. 화면에 모든 후보 판정, 제외 이유, 개인/공동 금액, 좌표 지도를 표시한다.
11. 사용자가 “이 조건으로 주문 확정”을 누르면 서버가 최신 DB로 다시 계산한다.
12. `confirm_order_match` RPC가 orders를 confirmed로 바꾸고 matches를 저장한다.
13. 완료 화면과 내 주문에서 DB 상태·금액·마트·배송시간을 다시 확인한다.
14. 취소 시 `cancel_order` RPC와 트리거가 공동수요를 다시 계산한다.

## 3. Supabase SQL

실행 순서:

1. `supabase/migrations/202608040001_actual_mvp.sql`
2. `supabase/seed.demo.sql`

마이그레이션이 만드는 필수 테이블:

- `users`
- `orders`
- `group_orders`
- `marts`
- `mart_products`
- `matches`

추가 구현 필드:

- 여러 품목을 한 주문으로 묶는 `orders.order_number`
- 원 입력 수량·단위를 보존하는 `original_quantity`, `original_unit`
- 날짜가 바뀌어도 잘못 합산되지 않는 절대 `delivery_slot`
- 마트 반복 배송조건 비교용 `delivery_option`
- matches의 전체 후보 판정과 완료 화면 복원용 JSONB

DB 함수:

- `create_pending_order`: 사용자 upsert와 다품목 pending 주문 저장
- `refresh_group_order`: 활성 주문을 다시 합산
- `sync_group_order_from_order`: 주문 insert/update/delete 후 그룹 재계산 트리거
- `confirm_order_match`: 주문 confirmed 전환과 최종 matches upsert
- `cancel_order`: 주문·매칭 취소와 그룹 재계산

모든 테이블은 RLS를 켜고 anon/authenticated 권한을 철회한다. 보안상 elevated key를 사용하는 서버 API만 접근한다. 보안 definer 함수의 public 실행 권한도 철회했다.

## 4. 서버 API

| 경로 | 메서드 | 역할 |
|---|---|---|
| `/api/config` | GET | DB·AI 설정 여부만 반환 |
| `/api/parse-order` | POST | OpenAI 구조화 출력으로 품목 추출 |
| `/api/groups` | GET | 지역·절대 배송시간의 실제 DB 공동수요 조회 |
| `/api/orders` | GET | 익명 사용자 주문 목록 또는 주문 결과 조회 |
| `/api/orders` | POST | pending 주문 DB 저장과 규칙 기반 매칭 |
| `/api/orders` | PATCH | 최종 확정 또는 취소 |

클라이언트는 Supabase/OpenAI에 직접 요청하지 않는다.

## 5. 환경변수

필수 DB:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` 권장, 또는 레거시 `SUPABASE_SERVICE_ROLE_KEY`
- `USER_ID_HASH_SECRET` 32자 이상

선택 AI:

- `OPENAI_API_KEY`
- `OPENAI_MODEL` 기본 `gpt-5.6-luna`

지도 키는 필요하지 않다.

## 6. 주요 파일

| 파일 | 책임 |
|---|---|
| `app/page.tsx` | 기존 UI 기반 입력→검토→DB 저장/매칭→지도→확정→완료→내 주문 |
| `app/api/parse-order/route.ts` | OpenAI 서버 경계 |
| `app/api/orders/route.ts` | 주문 생성·조회·확정·취소 서버 경계 |
| `app/api/groups/route.ts` | 실제 DB 공동수요 조회 |
| `lib/openai-order-parser.ts` | Responses API strict JSON Schema와 결과 검증 |
| `lib/supabase-rest.ts` | 서버 전용 PostgREST/RPC 클라이언트와 UUID HMAC |
| `lib/db-order-service.ts` | DB 행 정규화, 주문 흐름, 최신 데이터 매칭, history 복원 |
| `lib/order.ts` | Haversine, 합산, 조건 필터, 금액, 자동 선정 순수 로직 |
| `supabase/migrations/202608040001_actual_mvp.sql` | 실제 MVP 스키마·트리거·RPC·RLS |
| `supabase/seed.demo.sql` | 위치·가격·재고·소분·배송조건이 다른 테스트 마트 3곳 |
| `tests/server-data-flow.test.mjs` | OpenAI/DB 흐름 모의 검증과 SQL 보안 구조 확인 |

## 7. 중요 계산 규칙

- 상품 별칭과 kg/개수 무게 변환 후 기준 단위로 DB 저장한다.
- 공동수요 키: `product_name + unit + area + delivery_slot`.
- pending과 confirmed를 공동수요에 포함하고 cancelled는 제외한다.
- 마트 거리: Haversine, 최대 2,000m.
- 재고: 모든 공동수요 수량 이상.
- 소분: 각 주문의 기준 수량이 마트 portion_unit의 배수.
- 배송: area와 반복 시간 옵션 모두 일치.
- 가격: `(공동수량 / price_unit) × price_per_unit` 반올림 합계 + 배송비.
- 최종 선택: 공동 전체 예상금액 오름차순, 동률이면 거리 오름차순.
- 개인 배송비: 공동 배송비를 참여 주문 수로 나눈 뒤 올림.
- 최종 확정 직전에 DB를 다시 읽어 매칭을 재계산한다.

## 8. 검증과 아직 필요한 외부 설정

로컬 자동 테스트는 실제 비밀키 없이 fetch/DB 저장소를 모의해 다음을 검증한다.

- OpenAI 구조화 출력 파싱
- 사용자가 수정한 값의 DB payload 반영
- 같은 조건 합산과 다른 지역/배송시간 분리
- 2km, 재고, 소분, 배송조건 제외
- 가격·배송비에 따른 최저가 변경
- final confirm RPC와 confirmed 상태 저장
- DB history 재조회 복원
- 필수 SQL 테이블·트리거·RPC·RLS
- 클라이언트 비밀키 비포함

현재 로컬 환경에는 실제 Supabase/OpenAI 키가 없으므로 실제 원격 DB 왕복과 OpenAI 과금 호출은 실행하지 못한다. 시연 전에 SQL 2개 실행과 서버 환경변수 설정이 필요하다. 설정 전 UI는 `DB 설정 필요`와 OpenAI 직접 입력 fallback을 표시한다.

## 9. 남은 운영 확장 범위

- 실제 제휴 마트/실시간 재고·가격 feed
- 결제와 재고 예약 트랜잭션
- 정식 로그인·권한 모델
- 운영 지도 타일/주소 검색/GPS 동의
- 다중 서버 동시 최종확정 시 재고 잠금 정책
- 알림과 배송 상태 전환
