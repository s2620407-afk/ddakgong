import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { aggregateRowsForSlot, listDeliveryHubs, prepareDatabaseItems } from "../lib/db-order-service.ts";
import { LOCAL_PRODUCTS } from "../lib/local-data.ts";
import { matchMarts, normalizeOrderItems } from "../lib/order.ts";

const HUB_ID = "60000000-0000-4000-8000-000000000001";

test("시나리오 A: 경희대 국제캠퍼스 사과 오후 주문에 실제 규칙 통과 후보가 2곳 이상이다", () => {
  const result = scenario("yongin-kyunghee", 37.2407, 127.0807, "13:00-18:00", [{ id: "apple", name: "사과", quantity: 2, unit: "개" }]);
  assert.ok(result.selectedMart);
  assert.ok(result.candidates.filter((candidate) => candidate.eligible).length >= 2);
  assert.equal(result.personalItems[0].quantity, 2);
});

test("시나리오 B: 잠실 양파 500g·달걀 6개 오전 주문에 실제 규칙 통과 후보가 2곳 이상이다", () => {
  const result = scenario("songpa-jamsil", 37.5138, 127.1005, "09:00-12:00", [
    { id: "onion", name: "양파", quantity: 500, unit: "g" },
    { id: "egg", name: "달걀", quantity: 6, unit: "개" },
  ]);
  assert.ok(result.selectedMart);
  assert.ok(result.candidates.filter((candidate) => candidate.eligible).length >= 2);
  assert.ok(result.personalTotal > 0);
});

test("시나리오 C: 강릉 우유 1개 새벽 주문을 팩 재고로 변환해 매칭한다", () => {
  const prepared = prepareDatabaseItems([{ id: "milk", name: "우유", quantity: 1, unit: "개" }]);
  assert.equal(prepared[0].unit, "팩");
  const result = scenario("gangneung-center", 37.7515, 128.8766, "05:00-08:00", [{ id: "milk", name: "우유", quantity: 1, unit: "개" }]);
  assert.ok(result.selectedMart);
  assert.ok(result.candidates.filter((candidate) => candidate.eligible).length >= 2);
});

test("공동수요는 지역·시간대뿐 아니라 같은 공동수령지 주문만 합산한다", () => {
  const base = {
    product_name: "국산 양파", quantity: 500, unit: "g", original_quantity: 500,
    original_unit: "g", area: "songpa-jamsil", delivery_slot: "slot", status: "confirmed",
  };
  const rows = [
    { ...base, id: "1", order_number: "one", delivery_hub_id: HUB_ID },
    { ...base, id: "2", order_number: "two", delivery_hub_id: HUB_ID },
    { ...base, id: "3", order_number: "other", delivery_hub_id: "60000000-0000-4000-8000-000000000002" },
  ];
  const groups = aggregateRowsForSlot(rows, "songpa-jamsil", "slot", HUB_ID);
  assert.equal(groups[0].currentQuantity, 1000);
  assert.equal(groups[0].orderCount, 2);
});

test("수령지 API 서비스는 서버에서 지역 커버리지를 준비하고 실제 주문 건수를 집계한다", async () => {
  const calls = [];
  const client = {
    async rpc(name, body) { calls.push({ name, body }); return {}; },
    async select(table) {
      if (table === "delivery_hubs") return [{
        id: HUB_ID, region_code: "songpa-jamsil", name: "잠실 아파트 공동택배함", hub_type: "apartment",
        university_name: null, residential_name: "잠실", address_label: "관리동 앞", latitude: 37.5138,
        longitude: 127.1005, delivery_slots: ["09:00-12:00"], active: true,
      }];
      if (table === "orders") return [
        { order_number: "one", delivery_hub_id: HUB_ID }, { order_number: "one", delivery_hub_id: HUB_ID },
        { order_number: "two", delivery_hub_id: HUB_ID },
      ];
      throw new Error(`unexpected ${table}`);
    },
  };
  const hubs = await listDeliveryHubs("songpa-jamsil", "09:00-12:00", client);
  assert.equal(calls[0].name, "ensure_demo_region_coverage");
  assert.equal(hubs[0].currentOrderCount, 2);
});

test("migration·seed·화면이 수령지 저장, 대학가 거점, 완료 정보를 연결한다", async () => {
  const [migration, seed, page] = await Promise.all([
    readFile(new URL("../supabase/migrations/202608050001_delivery_hubs.sql", import.meta.url), "utf8"),
    readFile(new URL("../supabase/seed.student-delivery-hub-coverage.sql", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
  ]);
  for (const value of ["delivery_hubs", "delivery_hub_id", "delivery_destination", "ensure_demo_region_coverage", "minimum_order", "delivery_hub_ids"]) assert.match(migration, new RegExp(value));
  for (const value of ["경희대학교 국제캠퍼스", "건국대학교", "한양대학교", "고려대학교", "연세대학교", "서울대학교", "강릉원주대학교", "부산대학교", "국산 양파", "신선 우유", "냉장 닭가슴살"]) assert.match(`${migration}${seed}`, new RegExp(value));
  for (const value of ["기숙사와 대학가 주문을 한곳으로 모아 배송비를 줄여요", "공동배송 수령지", "상세 공동수령 위치", "함께 배송", "예상 도착 시간", "수령지배송"]) assert.match(page, new RegExp(value));
});

test("영상용 seed는 촬영 당일 공동수요와 비교 마트를 중복 없이 준비한다", async () => {
  const [seed, scenario] = await Promise.all([
    readFile(new URL("../supabase/seed.video-demo.sql", import.meta.url), "utf8"),
    readFile(new URL("../DEMO_VIDEO_SCENARIO.md", import.meta.url), "utf8"),
  ]);
  for (const value of ["경희대학교 국제캠퍼스 기숙사 택배보관함", "경희대 외곽 창고마트", "delete from public.orders", "부사 사과", "신선 우유", "무항생제 계란", "13:00-18:00"]) {
    assert.match(seed, new RegExp(value));
  }
  assert.match(seed, /반경 밖 비교 마트/);
  assert.match(scenario, /0:00~0:10/);
  assert.match(scenario, /이 조건으로 주문 확정/);
  assert.match(scenario, /내 주문 보기/);
});

function scenario(regionId, latitude, longitude, deliveryWindow, items) {
  const normalized = normalizeOrderItems(items, LOCAL_PRODUCTS);
  const orders = [{ id: "current", items: normalized }];
  const inventories = normalized.map((item, index) => ({
    productId: item.productId, productName: item.productName, stockQuantity: 100000,
    unit: item.baseUnit, splitUnit: 1, priceQuantity: item.baseUnit === "g" ? 100 : 1,
    unitPrice: 200 + index * 300,
  }));
  const marts = [
    mart("a", "청춘마켓", latitude + 0.003, longitude + 0.002, 1900, inventories),
    mart("b", "캠퍼스마켓", latitude - 0.001, longitude + 0.001, 1200, inventories.map((item) => ({ ...item, unitPrice: item.unitPrice + 25 }))),
    mart("c", "생활마트", latitude + 0.005, longitude - 0.002, 0, inventories.map((item) => ({ ...item, unitPrice: item.unitPrice + 45 })), 5000),
  ];
  return matchMarts({
    region: { id: regionId, displayName: regionId, latitude, longitude }, deliveryWindow,
    orders, products: LOCAL_PRODUCTS, marts, currentOrderId: "current", deliveryHubId: HUB_ID,
  });
}

function mart(id, name, latitude, longitude, deliveryFee, inventories, minimumOrder = 0) {
  return {
    id, name, latitude, longitude, deliveryRegions: ["yongin-kyunghee", "songpa-jamsil", "gangneung-center"],
    deliveryHubIds: [HUB_ID], deliveryWindows: ["05:00-08:00", "09:00-12:00", "13:00-18:00"],
    deliveryFee, freeDeliveryThreshold: 0, minimumOrder, inventories,
  };
}
