import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("딱공 서비스 화면을 서버 렌더링한다", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /<html lang="ko">/i);
  assert.match(html, /<title>딱공 \| 필요한 만큼만, 가격은 함께<\/title>/i);
  assert.match(html, /오늘 필요한 만큼만 담아보세요/);
  assert.match(html, /기숙사와 대학가 주문을 한곳으로 모아 배송비를 줄여요/);
  assert.match(html, /지금 모이는 공동배송/);
  assert.match(html, /예\) 양파 500g이랑 감자 2개 필요해요/);
  assert.match(html, /채소/);
  assert.match(html, /과일/);
  assert.match(html, /주문 정리하기/);
  assert.match(html, /지역을 선택해주세요/);
  assert.doesNotMatch(html, /DB 설정 필요|Supabase DB 모드|실시간 DB/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("클라이언트는 서버 API만 호출하고 Supabase·OpenAI 비밀키를 포함하지 않는다", async () => {
  const [page, map, serverConfig, supabaseClient, parser] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/components/leaflet-map.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/server-config.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/supabase-rest.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/openai-order-parser.ts", import.meta.url), "utf8"),
  ]);
  assert.match(page, /window\.localStorage/);
  assert.match(page, /fetch\(/);
  assert.match(page, /\/api\/orders/);
  assert.match(page, /const result = await fetchOrderResult\(order\.orderNumber\)/);
  assert.match(map, /반경 2km 공동배송 지도/);
  assert.match(page, /이 조건으로 주문 확정/);
  assert.doesNotMatch(page, /process\.env|Authorization|SUPABASE_(?:SECRET|SERVICE_ROLE)_KEY|supabase\.co\/rest|api\.openai\.com/);
  assert.match(serverConfig, /OPENAI_API_KEY/);
  assert.match(serverConfig, /SUPABASE_SECRET_KEY/);
  assert.match(supabaseClient, /\/rest\/v1\//);
  assert.match(parser, /https:\/\/api\.openai\.com\/v1\/responses/);
});
