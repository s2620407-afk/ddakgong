import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { resolveOrderLocation } from "../lib/db-order-service.ts";
import { LOCAL_REGIONS } from "../lib/local-data.ts";

test("현재 위치를 사용하고 위치 오류 시 지역 데모 좌표로 대체한다", () => {
  const region = LOCAL_REGIONS[0];
  assert.deepEqual(resolveOrderLocation(region), {
    latitude: region.latitude,
    longitude: region.longitude,
  });
  assert.deepEqual(resolveOrderLocation(region, 37.55, 127.04), {
    latitude: 37.55,
    longitude: 127.04,
  });
  assert.throws(() => resolveOrderLocation(region, 91, 127), /좌표/);
});

test("선택 지역과 실제 매칭 후보를 키 없는 지도 마커에 연결한다", async () => {
  const [page, map, styles] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/components/leaflet-map.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(page, /navigator\.geolocation/);
  assert.match(page, /const orderLocation = regions\.find/);
  assert.match(page, /latitude: orderLocation\.latitude/);
  assert.match(map, /for \(const candidate of candidates\)/);
  assert.match(page, /setFocusedMartId/);
  assert.match(page, /focusedMart\.exclusionReasons\.join/);
  assert.match(map, /openstreetmap\.org/);
  assert.match(map, /zoomControl: true/);
  assert.match(map, /dragging: true/);
  assert.match(map, /radius: 2000/);
  assert.match(styles, /\.tile-marker\.winner/);
  assert.doesNotMatch(`${page}${map}`, /GOOGLE_MAPS|KAKAO_MAP|MAPBOX|NAVER_MAP|map.*api.*key/i);
});
