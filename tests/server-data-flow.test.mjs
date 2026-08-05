import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  aggregateRowsForSlot,
  confirmPendingOrder,
  listDatabaseOrders,
  prepareDatabaseItems,
} from "../lib/db-order-service.ts";
import { parseOrderWithOpenAI } from "../lib/openai-order-parser.ts";

test("OpenAI 구조화 출력 응답을 자연어 주문 품목으로 변환한다", async () => {
  let requestBody;
  const items = await parseOrderWithOpenAI("양파 500g이랑 감자 2개, 계란 6개 필요해", {
    apiKey: "server-test-key",
    model: "gpt-test",
    fetchImpl: async (_url, init) => {
      requestBody = JSON.parse(String(init?.body));
      return Response.json({
        status: "completed",
        output: [{
          type: "message",
          content: [{
            type: "output_text",
            text: JSON.stringify({
              items: [
                { productName: "양파", quantity: 500, unit: "g" },
                { productName: "감자", quantity: 2, unit: "개" },
                { productName: "계란", quantity: 6, unit: "개" },
              ],
            }),
          }],
        }],
      });
    },
  });

  assert.deepEqual(items.map(({ name, quantity, unit }) => ({ name, quantity, unit })), [
    { name: "양파", quantity: 500, unit: "g" },
    { name: "감자", quantity: 2, unit: "개" },
    { name: "계란", quantity: 6, unit: "개" },
  ]);
  assert.equal(requestBody.model, "gpt-test");
  assert.equal(requestBody.text.format.type, "json_schema");
  assert.equal(requestBody.store, false);
});

test("사용자가 검토 화면에서 수정한 상품명·수량·단위를 DB 저장값에 반영한다", () => {
  const prepared = prepareDatabaseItems([
    { id: "edited", name: "양파", quantity: 1.5, unit: "kg" },
    { id: "added", name: "계란", quantity: 12, unit: "개" },
  ]);
  assert.deepEqual(prepared, [
    {
      productName: "국산 양파",
      quantity: 1500,
      unit: "g",
      originalQuantity: 1.5,
      originalUnit: "kg",
      targetQuantity: 5000,
    },
    {
      productName: "무항생제 계란",
      quantity: 12,
      unit: "개",
      originalQuantity: 12,
      originalUnit: "개",
      targetQuantity: 30,
    },
  ]);
});

test("같은 조건 주문은 합산하고 배송시간 또는 지역이 다르면 합산하지 않는다", () => {
  const rows = [
    dbOrder("one", "slot-a", "seongsu-1ga", 500),
    dbOrder("two", "slot-a", "seongsu-1ga", 1000),
    dbOrder("other-slot", "slot-b", "seongsu-1ga", 2000),
    dbOrder("other-area", "slot-a", "jayang-dong", 3000),
  ];
  const groups = aggregateRowsForSlot(rows, "seongsu-1ga", "slot-a");
  assert.equal(groups[0].currentQuantity, 1500);
  assert.equal(groups[0].orderCount, 2);
  assert.equal(groups[0].progressPercent, 30);
});

test("최종 확정은 최신 규칙 기반 매칭을 다시 계산하고 DB RPC에 confirmed 상태를 저장한다", async () => {
  const fixture = databaseFixture();
  const calls = [];
  const client = {
    async select(table, query) {
      if (table === "users") return [fixture.user];
      if (table === "orders" && query.order_number) return [fixture.order];
      if (table === "orders") return [fixture.order];
      if (table === "group_orders") return [fixture.group];
      if (table === "marts") return [fixture.mart];
      if (table === "delivery_hubs") return [fixture.hub];
      throw new Error(`unexpected select ${table}`);
    },
    async rpc(name, body) {
      calls.push({ name, body });
      return { orderNumber: fixture.order.order_number, status: "confirmed" };
    },
  };

  const result = await confirmPendingOrder(fixture.order.order_number, "ignored", {
    client,
    anonymousHash: fixture.user.anonymous_id,
  });
  assert.equal(result.status, "confirmed");
  assert.equal(result.selectedMart?.name, fixture.mart.name);
  assert.equal(calls[0].name, "confirm_order_match");
  assert.equal(calls[0].body.p_mart_id, fixture.mart.id);
  assert.equal(calls[0].body.p_order_details.status, "confirmed");
});

test("DB 주문 내역은 재조회해도 저장된 상태와 결과를 유지한다", async () => {
  const fixture = databaseFixture();
  const storedResult = { orderId: fixture.order.order_number, selectedMart: { id: fixture.mart.id, name: fixture.mart.name, distanceMeters: 280 } };
  const client = {
    async select(table) {
      if (table === "users") return [fixture.user];
      if (table === "orders") return [{ ...fixture.order, status: "confirmed" }];
      if (table === "matches") return [{
        order_number: fixture.order.order_number,
        user_id: fixture.user.id,
        status: "confirmed",
        order_details: storedResult,
        marts: { name: fixture.mart.name },
      }];
      throw new Error(`unexpected select ${table}`);
    },
    async rpc() { throw new Error("unexpected rpc"); },
  };
  const options = { client, anonymousHash: fixture.user.anonymous_id };
  const first = await listDatabaseOrders("ignored", options);
  const refreshed = await listDatabaseOrders("ignored", options);
  assert.deepEqual(refreshed, first);
  assert.equal(refreshed[0].status, "confirmed");
  assert.equal(refreshed[0].martName, fixture.mart.name);
});

test("Supabase 마이그레이션은 필수 테이블·트리거·확정 RPC와 RLS를 정의한다", async () => {
  const sql = await readFile(new URL("../supabase/migrations/202608040001_actual_mvp.sql", import.meta.url), "utf8");
  for (const table of ["users", "orders", "group_orders", "marts", "mart_products", "matches"]) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}\\b`, "i"));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
  }
  assert.match(sql, /create trigger orders_sync_group_order/i);
  assert.match(sql, /create or replace function public\.confirm_order_match/i);
  assert.match(sql, /set status = 'confirmed'/i);
  assert.match(sql, /set status = 'cancelled'/i);
});

function dbOrder(orderNumber, deliverySlot, area, quantity) {
  return {
    id: `${orderNumber}-id`,
    order_number: orderNumber,
    user_id: `${orderNumber}-user`,
    product_name: "국산 양파",
    quantity,
    unit: "g",
    original_quantity: quantity,
    original_unit: "g",
    area,
    delivery_slot: deliverySlot,
    status: "confirmed",
  };
}

function databaseFixture() {
  const deliverySlot = "2099-08-04T11:00:00.000Z/2099-08-04T13:00:00.000Z";
  const user = {
    id: "20000000-0000-4000-8000-000000000001",
    anonymous_id: "hashed-user",
    area: "seongsu-1ga",
    latitude: 37.5446,
    longitude: 127.0559,
  };
  const order = {
    id: "30000000-0000-4000-8000-000000000001",
    order_number: "DG-990804-ABCDEFGH",
    user_id: user.id,
    product_name: "국산 양파",
    quantity: 500,
    unit: "g",
    original_quantity: 500,
    original_unit: "g",
    target_quantity: 5000,
    area: "seongsu-1ga",
    delivery_slot: deliverySlot,
    delivery_option: "20:00-22:00",
    delivery_hub_id: "60000000-0000-4000-8000-000000000001",
    delivery_destination: null,
    status: "pending",
    created_at: "2099-08-04T00:00:00.000Z",
  };
  const group = {
    id: "40000000-0000-4000-8000-000000000001",
    product_name: "국산 양파",
    unit: "g",
    area: order.area,
    delivery_slot: deliverySlot,
    delivery_option: order.delivery_option,
    delivery_hub_id: order.delivery_hub_id,
    target_quantity: 5000,
    current_quantity: 500,
    participant_count: 1,
    status: "collecting",
    updated_at: order.created_at,
  };
  const mart = {
    id: "10000000-0000-4000-8000-000000000001",
    name: "테스트 성수마켓",
    latitude: 37.5461,
    longitude: 127.0584,
    delivery_fee: 2500,
    minimum_order: 0,
    delivery_areas: [order.area],
    delivery_hub_ids: [order.delivery_hub_id],
    delivery_slots: [order.delivery_option],
    mart_products: [{
      product_name: order.product_name,
      price_per_unit: 190,
      price_unit: 100,
      stock_quantity: 30000,
      portion_unit: 100,
      unit: "g",
    }],
  };
  const hub = {
    id: order.delivery_hub_id,
    region_code: order.area,
    name: "성수 기숙사 택배보관함",
    hub_type: "dormitory",
    university_name: "테스트대학교",
    residential_name: null,
    address_label: "생활관 1층",
    latitude: user.latitude,
    longitude: user.longitude,
    delivery_slots: [order.delivery_option],
    active: true,
  };
  return { user, order, group, mart, hub };
}
