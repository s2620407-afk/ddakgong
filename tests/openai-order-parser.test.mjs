import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { parseOrderWithOpenAI } from "../lib/openai-order-parser.ts";
import { getOpenAIConfig } from "../lib/server-config.ts";

test("OPENAI_API_KEY가 없으면 설정 오류를 반환한다", () => {
  assert.throws(
    () => getOpenAIConfig({}),
    (error) => error?.code === "OPENAI_NOT_CONFIGURED",
  );
});

test("OpenAI 호출 실패 메시지에 API 키를 노출하지 않는다", async () => {
  const apiKey = "server-only-test-key";
  await assert.rejects(
    () => parseOrderWithOpenAI("양파 500g", {
      apiKey,
      fetchImpl: async (_url, init) => {
        assert.equal(init?.headers?.Authorization, `Bearer ${apiKey}`);
        return Response.json({ error: { message: "failed" } }, { status: 500 });
      },
    }),
    (error) => error instanceof Error && !error.message.includes(apiKey),
  );
});

test("실패 시 직접 입력으로 전환하고 품목 수정·추가·삭제를 제공한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /setItems\(fallbackParse\(text\)\)/);
  assert.match(page, /setParseMode\("direct"\)/);
  assert.match(page, /updateItem\(item\.id/);
  assert.match(page, /className="add-item"/);
  assert.match(page, /className="delete-button"/);
  assert.doesNotMatch(page, /process\.env|OPENAI_API_KEY\s*=|Authorization:\s*`Bearer/);
});
