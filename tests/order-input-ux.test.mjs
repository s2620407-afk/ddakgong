import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("주문 입력은 빈 값으로 시작하고 예시 문장은 placeholder로만 표시한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const \[text, setText\] = useState\(""\)/);
  assert.match(page, /placeholder="예\) 양파 500g이랑 감자 2개 필요해요"/);
  assert.doesNotMatch(page, /useState\("양파 500g/);
});

test("선택 전 안내와 전국 3단계 지역 선택을 실제 주문 지역에 연결한다", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const \[region, setRegion\] = useState\(""\)/);
  assert.match(page, /지역을 선택해주세요/);
  assert.doesNotMatch(page, /현재 위치 사용/);
  assert.match(page, /시·도 선택/);
  assert.match(page, /시·군·구 선택/);
  assert.match(page, /읍·면·동 \/ 생활권 선택/);
  assert.match(page, /slice\(0, 8\)/);
  assert.match(page, /regionSearch/);
  assert.match(page, /regionId: region/);
});
