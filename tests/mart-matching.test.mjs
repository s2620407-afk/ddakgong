import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { LOCAL_PRODUCTS, LOCAL_REGIONS } from "../lib/local-data.ts";
import { matchMarts, normalizeOrderItems } from "../lib/order.ts";

const inventory = {
  productId: "onion",
  productName: "국산 양파",
  stockQuantity: 10_000,
  unit: "g",
  splitUnit: 100,
  priceQuantity: 100,
  unitPrice: 180,
};

const marts = [
  mart("seongsu", "성수 마트", LOCAL_REGIONS[0], "seongsu-1ga", "20:00-22:00", 1800),
  mart("jayang", "자양 마트", LOCAL_REGIONS[2], "jayang-dong", "18:00-20:00", 900),
];

test("지역과 배송시간이 바뀌면 조건을 통과하는 최저가 마트도 바뀐다", () => {
  const order = {
    id: "current",
    items: normalizeOrderItems([{ id: "onion", name: "양파", quantity: 500, unit: "g" }], LOCAL_PRODUCTS),
  };
  const match = (region, deliveryWindow) => matchMarts({
    region,
    deliveryWindow,
    orders: [order],
    products: LOCAL_PRODUCTS,
    marts,
    currentOrderId: order.id,
  });

  const seongsu = match(LOCAL_REGIONS[0], "20:00-22:00");
  const jayang = match(LOCAL_REGIONS[2], "18:00-20:00");

  assert.equal(seongsu.selectedMart?.id, "seongsu");
  assert.equal(jayang.selectedMart?.id, "jayang");
  assert.ok((seongsu.groupTotal ?? 0) > 0);
  assert.ok(seongsu.candidates.find((candidate) => candidate.martId === "jayang")?.exclusionReasons.length);
});

test("결과 화면은 거리·금액·통과 여부·제외 이유를 표시한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /formatDistance\(candidate\.distanceMeters\)/);
  assert.match(page, /formatMoney\(candidate\.groupTotal\)/);
  assert.match(page, /candidate\.eligible/);
  assert.match(page, /candidate\.exclusionReasons\.join/);
});

function mart(id, name, region, deliveryRegion, deliveryWindow, deliveryFee) {
  return {
    id,
    name,
    latitude: region.latitude,
    longitude: region.longitude,
    deliveryRegions: [deliveryRegion],
    deliveryWindows: [deliveryWindow],
    deliveryFee,
    freeDeliveryThreshold: 0,
    minimumOrder: 0,
    inventories: [inventory],
  };
}
