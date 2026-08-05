import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("지역 선택은 제한 높이 3열 목록과 완료 요약을 제공한다", async () => {
  const [page, styles] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  assert.match(page, /배송받을 지역을 선택해주세요/);
  assert.match(page, /지역 다시 선택/);
  assert.match(page, /regionTrail/);
  assert.match(styles, /\.region-columns[^}]*repeat\(3/s);
  assert.match(styles, /\.region-column > div[^}]*max-height: 260px[^}]*overflow-y: auto/s);
  assert.match(styles, /@media \(max-width: 640px\)[\s\S]*\.region-columns \{ grid-template-columns: 1fr/);
});

test("선택 지역 미리보기와 매칭 결과가 같은 Leaflet 지도를 사용한다", async () => {
  const [page, map] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/components/leaflet-map.tsx", import.meta.url), "utf8"),
  ]);
  assert.ok((page.match(/<LeafletMap/g) ?? []).length >= 2);
  assert.match(map, /OpenStreetMap/);
  assert.match(map, /map\.setView\(centerLatLng/);
  assert.match(map, /map\.fitBounds/);
  assert.match(map, /선택 지역을 기준으로 반경 2km 내 공동배송 가능 마트를 찾습니다/);
  assert.match(map, /winner \? "winner" : candidate\.eligible/);
});
