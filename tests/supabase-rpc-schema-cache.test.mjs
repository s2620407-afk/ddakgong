import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("ensure_demo_region_coverage RPC 호출과 SQL 시그니처가 일치하고 schema cache를 갱신한다", async () => {
  const [service, migration] = await Promise.all([
    readFile(new URL("../lib/db-order-service.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/202608050001_delivery_hubs.sql", import.meta.url), "utf8"),
  ]);

  assert.match(service, /client\.rpc\("ensure_demo_region_coverage",\s*\{[\s\S]*?p_region_code:[\s\S]*?p_region_name:[\s\S]*?p_latitude:[\s\S]*?p_longitude:/);
  assert.match(migration, /create or replace function public\.ensure_demo_region_coverage\(\s*p_region_code text,\s*p_region_name text,\s*p_latitude numeric,\s*p_longitude numeric\s*\)/i);
  assert.match(migration, /NOTIFY pgrst, 'reload schema';\s*$/i);
});

test("demo region RPC는 상품 재고를 음수로 만들지 않는다", async () => {
  const migration = await readFile(new URL("../supabase/migrations/202608050002_fix_demo_region_stock.sql", import.meta.url), "utf8");
  assert.match(migration, /greatest\(product\.portion, product\.stock - mart\.stock_delta\)/);
  assert.doesNotMatch(migration, /v_mart_b, 25, 10000|v_mart_c, 45, 20000/);
  assert.match(migration, /NOTIFY pgrst, 'reload schema';\s*$/i);
});
