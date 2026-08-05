import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { listDatabaseGroups } from "../lib/db-order-service.ts";
import { NATIONWIDE_REGIONS, REGION_PROVINCES } from "../lib/regions.ts";

test("전국 시도와 대표 생활권 좌표를 제공한다", () => {
  for (const province of ["서울", "경기", "인천", "강원", "충청", "전라", "경상", "부산", "대구", "광주", "대전", "울산", "세종", "제주"]) {
    assert.ok(REGION_PROVINCES.includes(province));
    assert.ok(NATIONWIDE_REGIONS.some((region) => region.province === province));
  }
  assert.ok(NATIONWIDE_REGIONS.some((region) => region.name.includes("송파구") && region.name.includes("잠실")));
  assert.ok(NATIONWIDE_REGIONS.some((region) => region.name.includes("강릉시")));
  assert.ok(NATIONWIDE_REGIONS.every((region) => Number.isFinite(region.latitude) && Number.isFinite(region.longitude)));
});

test("카테고리·실제 공동수요 갱신·지도 상세·완료 액션을 제공한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  for (const label of ["채소", "과일", "육류", "유제품", "곡물·면", "기타", "사과", "바나나", "딸기", "달걀"]) assert.match(page, new RegExp(label));
  assert.match(page, /setInterval\(\(\) => void loadGroups\(\), 10_000\)/);
  assert.match(page, /상품금액/);
  assert.match(page, /최종 예상금액/);
  assert.match(page, /주문 접수/);
  assert.match(page, /마트 확인 대기/);
  assert.match(page, /내 주문 보기/);
  assert.match(page, /우리 동네 공동구매 더 보기/);
  assert.match(page, /새 주문하기/);
  assert.doesNotMatch(page, /Supabase DB 모드|실시간 DB|DB 설정 필요/);
});

test("공동구매 카드는 DB 수량·마감과 마트 가격 차이로 절약액을 계산한다", async () => {
  const start = "2099-08-06T11:00:00.000Z";
  const end = "2099-08-06T13:00:00.000Z";
  const client = {
    async select(table) {
      if (table === "group_orders") return [{
        id: "group-1", product_name: "국산 양파", unit: "g", area: "seongsu-1ga",
        delivery_slot: `${start}/${end}`, delivery_option: "20:00-22:00", target_quantity: 5000,
        current_quantity: 1000, participant_count: 2, status: "collecting", updated_at: start,
      }];
      if (table === "mart_products") return [
        { product_name: "국산 양파", unit: "g", price_per_unit: 180, price_unit: 100, stock_quantity: 10000, portion_unit: 100 },
        { product_name: "국산 양파", unit: "g", price_per_unit: 210, price_unit: 100, stock_quantity: 10000, portion_unit: 100 },
      ];
      throw new Error(`unexpected table ${table}`);
    },
  };
  const groups = await listDatabaseGroups("seongsu-1ga", start, end, client);
  assert.equal(groups[0].deadline, start);
  assert.equal(groups[0].estimatedSavings, 300);
  assert.equal(groups[0].orderCount, 2);
});
