import assert from "node:assert/strict";
import test from "node:test";

import { LOCAL_MARTS, LOCAL_PRODUCTS, LOCAL_REGIONS } from "../lib/local-data.ts";
import {
  cancelLocalOrder,
  clearLocalData,
  groupsFor,
  isOrderActive,
  LOCAL_ANONYMOUS_ID_KEY,
  LOCAL_ORDERS_KEY,
  readLatestResult,
  readLocalOrders,
  recalculateGroupResults,
  saveLocalOrder,
} from "../lib/local-order-store.ts";
import {
  aggregateDemand,
  calculateMartMatchingCost,
  fallbackParse,
  haversineDistanceMeters,
  matchMarts,
  normalizeOrderItems,
  resolveDeliveryWindow,
} from "../lib/order.ts";

test("같은 상품·지역·배송시간 주문을 합산하고 진행률을 계산한다", () => {
  const first = normalizeOrderItems([{ id: "onion-1", name: "양파", quantity: 500, unit: "g" }], LOCAL_PRODUCTS);
  const second = normalizeOrderItems([{ id: "onion-2", name: "양파", quantity: 1, unit: "kg" }], LOCAL_PRODUCTS);
  const groups = aggregateDemand([{ id: "one", items: first }, { id: "two", items: second }], LOCAL_PRODUCTS);
  const onion = groups.find((group) => group.productId === "onion");

  assert.equal(onion?.currentQuantity, 1500);
  assert.equal(onion?.targetQuantity, 5000);
  assert.equal(onion?.progressPercent, 30);
  assert.equal(onion?.orderCount, 2);
});

test("딸기 10개는 10팩이 아니라 1팩 가격으로 계산한다", () => {
  const items = normalizeOrderItems([{ id: "strawberry", name: "딸기", quantity: 10, unit: "개" }], LOCAL_PRODUCTS);
  assert.equal(items[0].quantityBase, 1);
  assert.equal(items[0].baseUnit, "팩");
  const region = LOCAL_REGIONS[0];
  const result = matchMarts({
    region,
    deliveryWindow: "13:00-18:00",
    orders: [{ id: "current", items }],
    products: LOCAL_PRODUCTS,
    marts: [{
      id: "strawberry-mart",
      name: "딸기 마트",
      latitude: region.latitude,
      longitude: region.longitude,
      deliveryRegions: [region.id],
      deliveryWindows: ["13:00-18:00"],
      deliveryFee: 0,
      freeDeliveryThreshold: 0,
      minimumOrder: 0,
      inventories: [{ productId: "strawberry", productName: "딸기", stockQuantity: 30, unit: "팩", splitUnit: 1, priceQuantity: 1, unitPrice: 5900 }],
    }],
    currentOrderId: "current",
  });
  assert.equal(result.personalItems[0].quantity, 10);
  assert.equal(result.personalItems[0].unit, "개");
  assert.equal(result.personalProductTotal, 5900);
  assert.equal(result.personalTotal, 5900);
});

test("전체 지원 상품의 자연스러운 입력 단위를 판매 단위로 변환한다", () => {
  const cases = [
    ["양파", 1, "kg", 1000, "g"],
    ["감자", 2, "개", 400, "g"],
    ["토마토", 3, "개", 600, "g"],
    ["계란", 1, "팩", 10, "개"],
    ["우유", 1, "개", 1, "팩"],
    ["딸기", 10, "개", 1, "팩"],
    ["요거트", 2, "개", 2, "팩"],
    ["두부", 2, "개", 2, "팩"],
    ["대파", 1, "개", 1, "봉"],
    ["쌀", 5, "kg", 1, "봉"],
    ["라면", 5, "개", 5, "봉"],
    ["사과", 4, "개", 4, "개"],
    ["바나나", 2, "개", 2, "개"],
    ["닭가슴살", 500, "g", 500, "g"],
    ["돼지고기", 1, "kg", 1000, "g"],
  ];
  for (const [name, quantity, unit, expectedQuantity, expectedUnit] of cases) {
    const [item] = normalizeOrderItems([{ id: String(name), name: String(name), quantity: Number(quantity), unit }], LOCAL_PRODUCTS);
    assert.equal(item.quantityBase, expectedQuantity, `${name} 수량`);
    assert.equal(item.baseUnit, expectedUnit, `${name} 단위`);
  }
});

test("2km·재고·소분·배송조건을 적용해 최저가 마트를 선정한다", () => {
  const items = normalizeOrderItems([
    { id: "onion", name: "양파", quantity: 500, unit: "g" },
    { id: "potato", name: "감자", quantity: 2, unit: "개" },
  ], LOCAL_PRODUCTS);
  const result = matchMarts({
    region: LOCAL_REGIONS[0],
    deliveryWindow: "오늘 20:00 - 22:00",
    orders: [{ id: "current", items }],
    products: LOCAL_PRODUCTS,
    marts: LOCAL_MARTS,
    currentOrderId: "current",
  });

  assert.equal(result.selectedMart?.name, "로컬 성수마켓");
  assert.equal(result.candidates.find((candidate) => candidate.martName === "로컬 서울숲마트")?.splitOk, false);
  assert.equal(result.candidates.find((candidate) => candidate.martName === "로컬 자양식자재")?.deliveryRegionOk, false);
  assert.match(result.selectionReason, /상품가격·배달비·거리 환산비용/);
  assert.ok((result.personalTotal ?? 0) > 0);
});

test("비용 함수는 가격·배달비·거리를 원화 기준으로 합치고 재고 부족을 매칭 불가로 처리한다", () => {
  assert.deepEqual(calculateMartMatchingCost({
    distanceMeters: 1200,
    productAmount: 5000,
    deliveryFee: 1500,
    inventoryAvailable: true,
  }), {
    productCost: 5000,
    deliveryCost: 1500,
    distanceCost: 600,
    totalCost: 7100,
  });
  assert.equal(calculateMartMatchingCost({
    distanceMeters: 100,
    productAmount: 1000,
    deliveryFee: 0,
    inventoryAvailable: false,
  }), null);
});

test("원상품 합계가 조금 저렴해도 거리 환산비용이 크면 더 가까운 마트를 선정한다", () => {
  const items = normalizeOrderItems([{ id: "onion", name: "양파", quantity: 500, unit: "g" }], LOCAL_PRODUCTS);
  const base = {
    deliveryRegions: [LOCAL_REGIONS[0].id], deliveryWindows: ["20:00-22:00"],
    freeDeliveryThreshold: 0, minimumOrder: 0,
    inventories: [{ productId: "onion", productName: "국산 양파", stockQuantity: 10000, unit: "g", splitUnit: 100, priceQuantity: 100, unitPrice: 200 }],
  };
  const result = matchMarts({
    region: LOCAL_REGIONS[0], deliveryWindow: "20:00-22:00", orders: [{ id: "current", items }],
    products: LOCAL_PRODUCTS, currentOrderId: "current",
    marts: [
      { ...base, id: "near", name: "가까운 마트", latitude: LOCAL_REGIONS[0].latitude, longitude: LOCAL_REGIONS[0].longitude, deliveryFee: 500 },
      { ...base, id: "far", name: "먼 마트", latitude: LOCAL_REGIONS[0].latitude + 0.017, longitude: LOCAL_REGIONS[0].longitude, deliveryFee: 0 },
    ],
  });
  assert.equal(result.selectedMart?.id, "near");
  assert.ok((result.candidates[0].matchingCost ?? 0) < (result.candidates[1].matchingCost ?? 0));
});

test("2km 밖 또는 재고가 부족한 마트는 제외 이유를 반환한다", () => {
  const items = normalizeOrderItems([{ id: "onion", name: "양파", quantity: 50, unit: "kg" }], LOCAL_PRODUCTS);
  assert.ok(haversineDistanceMeters(LOCAL_REGIONS[0], { latitude: 37.60, longitude: 127.20 }) > 2000);
  const result = matchMarts({
    region: LOCAL_REGIONS[0],
    deliveryWindow: "오늘 20:00 - 22:00",
    orders: [{ id: "large", items }],
    products: LOCAL_PRODUCTS,
    marts: LOCAL_MARTS,
    currentOrderId: "large",
  });

  assert.equal(result.selectedMart, null);
  assert.ok(result.candidates.some((candidate) => candidate.exclusionReasons.includes("공동수요 공급 재고 부족")));
  assert.ok(result.candidates.some((candidate) => candidate.exclusionReasons.includes("반경 2km 초과")));
});

test("재고 부족·소분 불일치·배송시간 불일치 원인을 각각 계산한다", () => {
  const items = normalizeOrderItems([{ id: "onion", name: "양파", quantity: 500, unit: "g" }], LOCAL_PRODUCTS);
  const base = {
    id: "base",
    name: "기준 마트",
    latitude: 37.545,
    longitude: 127.056,
    deliveryRegions: ["seongsu-1ga"],
    deliveryWindows: ["20:00-22:00"],
    deliveryFee: 1000,
    freeDeliveryThreshold: 0,
    minimumOrder: 0,
    inventories: [{ productId: "onion", productName: "국산 양파", stockQuantity: 10000, unit: "g", splitUnit: 100, priceQuantity: 100, unitPrice: 200 }],
  };
  const result = matchMarts({
    region: LOCAL_REGIONS[0],
    deliveryWindow: "20:00-22:00",
    orders: [{ id: "current", items }],
    products: LOCAL_PRODUCTS,
    marts: [
      { ...base, id: "stock", name: "재고 부족", inventories: [{ ...base.inventories[0], stockQuantity: 100 }] },
      { ...base, id: "portion", name: "소분 불가", inventories: [{ ...base.inventories[0], splitUnit: 600 }] },
      { ...base, id: "time", name: "시간 불가", deliveryWindows: ["18:00-20:00"] },
    ],
    currentOrderId: "current",
  });
  assert.equal(result.candidates.find((candidate) => candidate.martId === "stock")?.inventoryOk, false);
  assert.equal(result.candidates.find((candidate) => candidate.martId === "portion")?.splitOk, false);
  assert.equal(result.candidates.find((candidate) => candidate.martId === "time")?.deliveryTimeOk, false);
});

test("상품 수량에 따른 가격과 배송비 합계가 달라지면 최저가 마트도 변경된다", () => {
  const marts = [
    pricingMart("low-price", "상품 저가 마트", 100, 3000),
    pricingMart("low-delivery", "배송 저가 마트", 500, 0),
  ];
  const match = (quantity) => matchMarts({
    region: LOCAL_REGIONS[0],
    deliveryWindow: "20:00-22:00",
    orders: [{ id: "current", items: normalizeOrderItems([{ id: "onion", name: "양파", quantity, unit: "g" }], LOCAL_PRODUCTS) }],
    products: LOCAL_PRODUCTS,
    marts,
    currentOrderId: "current",
  });
  assert.equal(match(100).selectedMart?.id, "low-delivery");
  assert.equal(match(1000).selectedMart?.id, "low-price");
});

test("주문과 매칭 결과가 localStorage에서 복원된다", () => {
  const storage = memoryStorage();
  const now = new Date("2099-08-04T00:00:00.000Z");
  const range = resolveDeliveryWindow("오늘 20:00 - 22:00", now);
  const order = {
    id: "DG-LOCAL-1",
    userId: "user-1",
    regionId: "seongsu-1ga",
    deliveryWindow: "오늘 20:00 - 22:00",
    deliveryStart: range.start,
    deliveryEnd: range.end,
    createdAt: now.toISOString(),
    status: "confirmed",
    cancelledAt: null,
    items: normalizeOrderItems([{ id: "egg", name: "계란", quantity: 6, unit: "개" }], LOCAL_PRODUCTS),
  };
  const orders = saveLocalOrder(storage, order);
  const results = recalculateGroupResults(storage, orders, order, now);

  assert.equal(readLocalOrders(storage).length, 1);
  assert.equal(results[order.id].groups[0].currentQuantity, 6);
  assert.equal(readLatestResult(storage, "user-1")?.orderId, order.id);
});

test("상대 배송시간을 실제 날짜 범위로 바꾸고 지난 주문은 공동수요에서 제외한다", () => {
  const now = new Date(2099, 7, 4, 10, 0, 0);
  const today = resolveDeliveryWindow("오늘 20:00 - 22:00", now);
  const tomorrow = resolveDeliveryWindow("내일 18:00 - 20:00", now);
  assert.equal(new Date(today.start).getDate(), 4);
  assert.equal(new Date(today.start).getHours(), 20);
  assert.equal(new Date(tomorrow.start).getDate(), 5);
  assert.equal(new Date(tomorrow.end).getHours(), 20);

  const activeOrder = localOrder("active", "user-1", tomorrow, now);
  const expiredRange = {
    start: new Date(now.getTime() - 3_600_000).toISOString(),
    end: new Date(now.getTime() - 1_800_000).toISOString(),
  };
  const expiredOrder = localOrder("expired", "user-2", expiredRange, now);
  const groups = groupsFor([activeOrder, expiredOrder], activeOrder.regionId, tomorrow.start, tomorrow.end, now);
  const expiredGroups = groupsFor([expiredOrder], expiredOrder.regionId, expiredRange.start, expiredRange.end, now);

  assert.equal(isOrderActive(activeOrder, now), true);
  assert.equal(isOrderActive(expiredOrder, now), false);
  assert.equal(groups[0].orderCount, 1);
  assert.equal(groups[0].currentQuantity, 500);
  assert.equal(expiredGroups.length, 0);
});

test("주문 취소 즉시 공동수요에서 제외하고 내역 상태는 보존한다", () => {
  const storage = memoryStorage();
  const now = new Date(2099, 7, 4, 10, 0, 0);
  const range = resolveDeliveryWindow("오늘 20:00 - 22:00", now);
  const first = localOrder("first", "user-1", range, now);
  const second = localOrder("second", "user-2", range, now);
  saveLocalOrder(storage, first);
  saveLocalOrder(storage, second);

  const updated = cancelLocalOrder(storage, first.id, first.userId, now);
  const cancelled = updated.find((order) => order.id === first.id);
  const groups = groupsFor(updated, first.regionId, range.start, range.end, now);

  assert.equal(cancelled?.status, "cancelled");
  assert.equal(cancelled?.cancelledAt, now.toISOString());
  assert.equal(groups[0].orderCount, 1);
  assert.equal(groups[0].currentQuantity, 500);
});

test("v1 주문을 절대 배송시간이 있는 v2 주문으로 자동 변환한다", () => {
  const storage = memoryStorage();
  const legacy = {
    id: "legacy",
    userId: "user-1",
    regionId: "seongsu-1ga",
    deliveryWindow: "내일 18:00 - 20:00",
    createdAt: new Date(2099, 7, 4, 10, 0, 0).toISOString(),
    items: normalizeOrderItems([{ id: "onion", name: "양파", quantity: 500, unit: "g" }], LOCAL_PRODUCTS),
  };
  storage.setItem("ddakgong-orders-v1", JSON.stringify([legacy]));

  const [migrated] = readLocalOrders(storage);
  assert.equal(migrated.status, "confirmed");
  assert.equal(new Date(migrated.deliveryStart).getDate(), 5);
  assert.ok(storage.getItem(LOCAL_ORDERS_KEY));
});

test("지원 수사와 단위를 구조화하고 앱 로컬 데이터를 선택적으로 초기화한다", () => {
  const parsed = fallbackParse("대파 한 단, 계란 두 개");
  assert.deepEqual(parsed.map(({ name, quantity, unit }) => ({ name, quantity, unit })), [
    { name: "국산 대파", quantity: 1, unit: "봉" },
    { name: "무항생제 계란", quantity: 2, unit: "개" },
  ]);

  const storage = memoryStorage();
  storage.setItem(LOCAL_ANONYMOUS_ID_KEY, "user-1");
  storage.setItem(LOCAL_ORDERS_KEY, "[]");
  storage.setItem("unrelated", "keep");
  clearLocalData(storage);
  assert.equal(storage.getItem(LOCAL_ANONYMOUS_ID_KEY), null);
  assert.equal(storage.getItem(LOCAL_ORDERS_KEY), null);
  assert.equal(storage.getItem("unrelated"), "keep");
});

function localOrder(id, userId, range, now) {
  return {
    id,
    userId,
    regionId: "seongsu-1ga",
    deliveryWindow: "오늘 20:00 - 22:00",
    deliveryStart: range.start,
    deliveryEnd: range.end,
    createdAt: now.toISOString(),
    status: "confirmed",
    cancelledAt: null,
    items: normalizeOrderItems([{ id: `${id}-onion`, name: "양파", quantity: 500, unit: "g" }], LOCAL_PRODUCTS),
  };
}

function pricingMart(id, name, unitPrice, deliveryFee) {
  return {
    id,
    name,
    latitude: 37.545,
    longitude: 127.056,
    deliveryRegions: ["seongsu-1ga"],
    deliveryWindows: ["20:00-22:00"],
    deliveryFee,
    freeDeliveryThreshold: 0,
    minimumOrder: 0,
    inventories: [{
      productId: "onion",
      productName: "국산 양파",
      stockQuantity: 50000,
      unit: "g",
      splitUnit: 100,
      priceQuantity: 100,
      unitPrice,
    }],
  };
}

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}
