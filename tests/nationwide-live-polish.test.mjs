import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { listDatabaseGroups } from "../lib/db-order-service.ts";
import { NATIONWIDE_REGIONS, REGION_PROVINCES, searchNationwideRegions } from "../lib/regions.ts";

test("전국 시도와 대표 생활권 좌표를 제공한다", () => {
  for (const province of ["서울특별시", "부산광역시", "대구광역시", "인천광역시", "광주광역시", "대전광역시", "울산광역시", "세종특별자치시", "경기도", "강원특별자치도", "충청북도", "충청남도", "전북특별자치도", "전라남도", "경상북도", "경상남도", "제주특별자치도"]) {
    assert.ok(REGION_PROVINCES.includes(province));
    assert.ok(NATIONWIDE_REGIONS.some((region) => region.province === province));
  }
  assert.equal(REGION_PROVINCES.length, 17);
  assert.ok(NATIONWIDE_REGIONS.filter((region) => region.level === "시군구").length >= 229);
  assert.ok(NATIONWIDE_REGIONS.some((region) => region.name.includes("송파구") && region.name.includes("잠실")));
  assert.ok(NATIONWIDE_REGIONS.some((region) => region.name.includes("강릉시")));
  assert.ok(NATIONWIDE_REGIONS.every((region) => Number.isFinite(region.latitude) && Number.isFinite(region.longitude)));
  assert.equal(searchNationwideRegions("잠실")[0].id, "songpa-jamsil");
  assert.ok(searchNationwideRegions("송파").some((region) => region.district === "송파구"));
  assert.ok(searchNationwideRegions("강 릉 시").some((region) => region.district === "강릉시"));
  assert.ok(searchNationwideRegions("속초시").some((region) => region.district === "속초시"));
});

test("카테고리·실제 공동수요 갱신·지도 상세·완료 액션을 제공한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  for (const label of ["채소", "과일", "육류", "유제품", "곡물·면", "기타", "사과", "바나나", "딸기", "달걀"]) assert.match(page, new RegExp(label));
  assert.match(page, /setInterval\(\(\) => void loadGroups\(\), 5_000\)/);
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
