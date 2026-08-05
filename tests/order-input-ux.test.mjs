import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("주문 입력은 빈 값으로 시작하고 예시 문장은 placeholder로만 표시한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const \[text, setText\] = useState\(""\)/);
  assert.match(page, /placeholder="예\) 양파 500g이랑 감자 2개 필요해요"/);
  assert.doesNotMatch(page, /useState\("양파 500g/);
});

test("선택 전 안내와 현재 위치·직접 지역 선택을 실제 주문 지역에 연결한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const \[region, setRegion\] = useState\(""\)/);
  assert.match(page, /지역을 선택해주세요/);
  assert.match(page, /현재 위치 사용/);
  assert.match(page, /직접 지역 선택/);
  assert.match(page, /서울 주요 지역/);
  assert.match(page, /setRegion\(nearest\.id\)/);
  assert.match(page, /regionId: region/);
});
