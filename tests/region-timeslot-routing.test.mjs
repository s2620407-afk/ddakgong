import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { dijkstraShortestPath, estimateDeliveryRoute } from "../lib/dijkstra.ts";
import { deliveryOptionFromWindow } from "../lib/order.ts";

test("공동배송 세 시간대를 DB delivery_option 값으로 변환한다", () => {
  assert.equal(deliveryOptionFromWindow("내일 05:00 - 08:00"), "05:00-08:00");
  assert.equal(deliveryOptionFromWindow("내일 09:00 - 12:00"), "09:00-12:00");
  assert.equal(deliveryOptionFromWindow("내일 13:00 - 18:00"), "13:00-18:00");
});

test("다익스트라가 좌표 기반 간선의 최단경로를 계산한다", () => {
  const nodes = [
    { id: "mart", label: "마트", latitude: 0, longitude: 0 },
    { id: "bundle", label: "주문 묶음", latitude: 0, longitude: 0 },
    { id: "hub", label: "거점", latitude: 0, longitude: 0 },
  ];
  const route = dijkstraShortestPath(nodes, [
    { from: "mart", to: "hub", distanceKm: 5 },
    { from: "mart", to: "bundle", distanceKm: 1 },
    { from: "bundle", to: "hub", distanceKm: 1.5 },
  ], "mart", "hub");
  assert.equal(route.distanceKm, 2.5);
  assert.deepEqual(route.path, ["mart", "bundle", "hub"]);
  const estimate = estimateDeliveryRoute({ mart: { latitude: 37.5461, longitude: 127.0584 }, hub: { latitude: 37.5446, longitude: 127.0559 }, orderCount: 3 });
  assert.ok(estimate.distanceKm > 0);
  assert.match(estimate.path.join(" "), /선택 마트.*공동배송 주문 묶음.*지역 배송 거점/);
});

test("화면은 시간대·5초 실제 조회·예상 경로를 표시하고 마트 가격 선정은 유지한다", async () => {
  const [page, matching, seed] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/order.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/seed.region-timeslot-demo.sql", import.meta.url), "utf8"),
  ]);
  for (const text of ["새벽 배송", "05:00~08:00", "오전 배송", "09:00~12:00", "오후 배송", "13:00~18:00", "같은 지역과 같은 배송 시간대의 주문끼리 묶입니다"]) assert.match(page, new RegExp(text));
  assert.match(page, /다익스트라 기반 예상 최단거리/);
  assert.match(page, /실제 도로 내비게이션 경로가 아닙니다/);
  assert.match(page, /groups\.slice\(0, 8\)/);
  assert.match(page, /5_000/);
  assert.match(matching, /if \(a\.eligible !== b\.eligible\).*a\.groupTotal !== b\.groupTotal/s);
  for (const product of ["사과", "바나나", "딸기", "토마토", "감자", "양파", "계란"]) assert.match(seed, new RegExp(product));
});
