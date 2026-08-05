import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { listDatabaseGroups, listLiveDatabaseGroups } from "../lib/db-order-service.ts";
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
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const seed = await readFile(new URL("../supabase/seed.video-demo.sql", import.meta.url), "utf8");
  for (const label of ["채소", "과일", "육류", "유제품", "곡물·면", "기타", "사과", "바나나", "딸기", "달걀"]) assert.match(page, new RegExp(label));
  for (const product of ["사과", "바나나", "딸기", "양파", "감자", "계란", "우유", "라면"]) assert.match(seed, new RegExp(product));
  assert.match(page, /setInterval\(\(\) => void loadGroups\(\), 5_000\)/);
  assert.match(page, /setInterval\(\(\) => setNowMs\(Date\.now\(\)\), 1_000\)/);
  assert.match(page, /지금 모이는 공동배송/);
  assert.match(page, /방금 업데이트/);
  assert.match(page, /formatCountdown/);
  assert.match(css, /1240px/);
  assert.match(css, /height: 460px/);
  assert.match(css, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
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
        current_quantity: 1000, participant_count: 2, status: "collecting",
        created_at: "2099-08-05T11:00:00.000Z", updated_at: start,
      }];
      if (table === "mart_products") return [
        { product_name: "국산 양파", unit: "g", price_per_unit: 180, price_unit: 100, stock_quantity: 10000, portion_unit: 100 },
        { product_name: "국산 양파", unit: "g", price_per_unit: 210, price_unit: 100, stock_quantity: 10000, portion_unit: 100 },
      ];
      throw new Error(`unexpected table ${table}`);
    },
  };
  const groups = await listDatabaseGroups("seongsu-1ga", start, end, client);
  assert.equal(groups[0].deadline, "2099-08-06T11:00:00.000Z");
  assert.equal(groups[0].estimatedSavings, 300);
  assert.equal(groups[0].orderCount, 2);
});

test("초기 공동배송 카드는 서버에서 created_at 기반 고정 마감과 수령지 정보를 제공한다", async () => {
  const client = {
    async select(table) {
      if (table === "group_orders") return [{
        id: "group-1", product_name: "부사 사과", unit: "개", area: "yongin-kyunghee",
        delivery_slot: "2099-08-06T04:00:00.000Z/2099-08-06T09:00:00.000Z", delivery_option: "13:00-18:00",
        delivery_hub_id: "hub-1", delivery_destination: "", target_quantity: 20,
        current_quantity: 10, participant_count: 4, status: "collecting",
        created_at: "2099-08-05T01:02:03.000Z", updated_at: "2099-08-05T02:00:00.000Z",
      }];
      if (table === "mart_products") return [
        { product_name: "부사 사과", unit: "개", price_per_unit: 900, price_unit: 1, stock_quantity: 100, portion_unit: 1 },
        { product_name: "부사 사과", unit: "개", price_per_unit: 1100, price_unit: 1, stock_quantity: 100, portion_unit: 1 },
      ];
      if (table === "delivery_hubs") return [{
        id: "hub-1", region_code: "yongin-kyunghee", name: "기숙사 택배보관함", hub_type: "dormitory",
        university_name: "경희대학교 국제캠퍼스", residential_name: null, address_label: "우정원 1층",
        latitude: 37.24, longitude: 127.08, delivery_slots: ["13:00-18:00"], active: true,
      }];
      throw new Error(`unexpected table ${table}`);
    },
  };
  const groups = await listLiveDatabaseGroups({ limit: 8 }, client);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].closesAt, "2099-08-06T01:02:03.000Z");
  assert.equal(groups[0].hubName, "기숙사 택배보관함");
  assert.equal(groups[0].deliveryOption, "13:00-18:00");
  assert.equal(groups[0].estimatedSavings, 2000);
});
