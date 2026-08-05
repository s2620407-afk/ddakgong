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
