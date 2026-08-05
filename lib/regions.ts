export type RegionLevel = "시도" | "시군구" | "생활권";

export type NationwideRegion = {
  id: string;
  province: string;
  district: string;
  name: string;
  level: RegionLevel;
  aliases: string[];
  latitude: number;
  longitude: number;
};

type ProvinceDefinition = {
  name: string;
  shortName: string;
  center: [number, number];
  districts: string[];
};

const PROVINCES: ProvinceDefinition[] = [
  province("서울특별시", "서울", 37.5665, 126.9780, "종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구"),
  province("부산광역시", "부산", 35.1796, 129.0756, "중구 서구 동구 영도구 부산진구 동래구 남구 북구 해운대구 사하구 금정구 강서구 연제구 수영구 사상구 기장군"),
  province("대구광역시", "대구", 35.8714, 128.6014, "중구 동구 서구 남구 북구 수성구 달서구 달성군 군위군"),
  province("인천광역시", "인천", 37.4563, 126.7052, "중구 동구 미추홀구 연수구 남동구 부평구 계양구 서구 강화군 옹진군"),
  province("광주광역시", "광주", 35.1595, 126.8526, "동구 서구 남구 북구 광산구"),
  province("대전광역시", "대전", 36.3504, 127.3845, "동구 중구 서구 유성구 대덕구"),
  province("울산광역시", "울산", 35.5384, 129.3114, "중구 남구 동구 북구 울주군"),
  province("세종특별자치시", "세종", 36.4800, 127.2890, "세종시"),
  province("경기도", "경기", 37.4138, 127.5183, "수원시 용인시 고양시 화성시 성남시 부천시 남양주시 안산시 평택시 안양시 시흥시 파주시 김포시 의정부시 광주시 하남시 광명시 군포시 양주시 오산시 이천시 안성시 구리시 포천시 의왕시 양평군 여주시 동두천시 과천시 가평군 연천군"),
  province("강원특별자치도", "강원", 37.8228, 128.1555, "춘천시 원주시 강릉시 동해시 태백시 속초시 삼척시 홍천군 횡성군 영월군 평창군 정선군 철원군 화천군 양구군 인제군 고성군 양양군"),
  province("충청북도", "충북", 36.6357, 127.4917, "청주시 충주시 제천시 보은군 옥천군 영동군 증평군 진천군 괴산군 음성군 단양군"),
  province("충청남도", "충남", 36.6588, 126.6728, "천안시 공주시 보령시 아산시 서산시 논산시 계룡시 당진시 금산군 부여군 서천군 청양군 홍성군 예산군 태안군"),
  province("전북특별자치도", "전북", 35.8203, 127.1088, "전주시 군산시 익산시 정읍시 남원시 김제시 완주군 진안군 무주군 장수군 임실군 순창군 고창군 부안군"),
  province("전라남도", "전남", 34.8161, 126.4630, "목포시 여수시 순천시 나주시 광양시 담양군 곡성군 구례군 고흥군 보성군 화순군 장흥군 강진군 해남군 영암군 무안군 함평군 영광군 장성군 완도군 진도군 신안군"),
  province("경상북도", "경북", 36.4919, 128.8889, "포항시 경주시 김천시 안동시 구미시 영주시 영천시 상주시 문경시 경산시 의성군 청송군 영양군 영덕군 청도군 고령군 성주군 칠곡군 예천군 봉화군 울진군 울릉군"),
  province("경상남도", "경남", 35.4606, 128.2132, "창원시 진주시 통영시 사천시 김해시 밀양시 거제시 양산시 의령군 함안군 창녕군 고성군 남해군 하동군 산청군 함양군 거창군 합천군"),
  province("제주특별자치도", "제주", 33.3768, 126.5548, "제주시 서귀포시"),
];

export const REGION_PROVINCES = PROVINCES.map(({ name }) => name);

// 자주 찾는 생활권은 실제 중심 좌표와 별칭을 별도로 관리한다.
const LIVING_AREAS: NationwideRegion[] = [
  living("seongsu-1ga", "서울특별시", "성동구", "성수", 37.5446, 127.0559, ["성수동", "성수1가", "서울성수"]),
  living("seongsu-2ga", "서울특별시", "성동구", "성수2가", 37.5397, 127.0562, ["성수동2가", "성수이동"]),
  living("jayang-dong", "서울특별시", "광진구", "자양", 37.5344, 127.0716, ["자양동"]),
  living("songpa-jamsil", "서울특별시", "송파구", "잠실", 37.5133, 127.1001, ["잠실동", "롯데월드"]),
  living("gangnam-yeoksam", "서울특별시", "강남구", "역삼", 37.5007, 127.0365, ["역삼동", "강남역"]),
  living("mapo-hongdae", "서울특별시", "마포구", "홍대", 37.5563, 126.9236, ["홍익대", "서교동"]),
  living("suwon-paldal", "경기도", "수원시", "팔달", 37.2850, 127.0190, ["팔달구"]),
  living("seongnam-bundang", "경기도", "성남시", "분당", 37.3825, 127.1190, ["분당구"]),
  living("goyang-ilsan", "경기도", "고양시", "일산", 37.6584, 126.8320, ["일산동구", "일산서구"]),
  living("incheon-songdo", "인천광역시", "연수구", "송도", 37.3827, 126.6569, ["송도동"]),
  living("gangneung-center", "강원특별자치도", "강릉시", "교동", 37.7519, 128.8761, ["강릉", "강릉중앙"]),
  living("sokcho-center", "강원특별자치도", "속초시", "중앙동", 38.2070, 128.5918, ["속초", "속초중앙"]),
  living("busan-haeundae", "부산광역시", "해운대구", "해운대", 35.1631, 129.1635, ["해운대동", "해운대해수욕장"]),
  living("busan-seomyeon", "부산광역시", "부산진구", "서면", 35.1578, 129.0592, ["부산서면"]),
  living("daegu-suseong", "대구광역시", "수성구", "범어", 35.8583, 128.6306, ["범어동"]),
  living("daejeon-yuseong", "대전광역시", "유성구", "봉명", 36.3622, 127.3561, ["봉명동"]),
  living("jeju-center", "제주특별자치도", "제주시", "연동", 33.4890, 126.4983, ["제주공항"]),
  living("yongin-kyunghee", "경기도", "용인시", "경희대학교 국제캠퍼스", 37.2410, 127.0805, ["경희대국제", "경희대학교국제캠퍼스"]),
  living("dongdaemun-kyunghee", "서울특별시", "동대문구", "경희대학교 서울캠퍼스", 37.5963, 127.0522, ["경희대서울", "경희대학교서울캠퍼스"]),
  living("seongdong-hanyang", "서울특별시", "성동구", "한양대학교", 37.5572, 127.0453, ["한양대", "한양대학교서울캠퍼스"]),
  living("seongbuk-korea", "서울특별시", "성북구", "고려대학교", 37.5895, 127.0324, ["고려대", "고대"]),
  living("seodaemun-yonsei", "서울특별시", "서대문구", "연세대학교", 37.5658, 126.9386, ["연세대", "신촌"]),
  living("gwanak-snu", "서울특별시", "관악구", "서울대학교", 37.4599, 126.9519, ["서울대", "관악캠퍼스"]),
  living("busan-pnu", "부산광역시", "금정구", "부산대학교", 35.2339, 129.0798, ["부산대", "부대앞"]),
];

const DISTRICT_COORDINATE_OVERRIDES: Record<string, [number, number]> = {
  "서울특별시/성동구": [37.5633, 127.0371], "서울특별시/송파구": [37.5145, 127.1059],
  "강원특별자치도/강릉시": [37.7519, 128.8761], "강원특별자치도/속초시": [38.2070, 128.5918],
  "부산광역시/해운대구": [35.1631, 129.1635], "경기도/수원시": [37.2636, 127.0286],
  "경기도/성남시": [37.4200, 127.1265], "제주특별자치도/제주시": [33.4996, 126.5312],
};

const MUNICIPALITIES = PROVINCES.flatMap((item) => item.districts.map((district, index) => {
  const override = DISTRICT_COORDINATE_OVERRIDES[`${item.name}/${district}`];
  const ring = 0.035 * (1 + Math.floor(index / 8));
  const angle = (index % 8) * Math.PI / 4;
  const latitude = override?.[0] ?? item.center[0] + Math.sin(angle) * ring;
  const longitude = override?.[1] ?? item.center[1] + Math.cos(angle) * ring;
  return region(`${slug(item.shortName)}-${slug(district)}`, item.name, district, `${item.name} ${district}`, "시군구", [item.shortName, district], latitude, longitude);
}));

const PROVINCE_REGIONS = PROVINCES.map((item) => region(
  `province-${slug(item.shortName)}`, item.name, "", item.name, "시도", [item.shortName], item.center[0], item.center[1],
));

export const NATIONWIDE_REGIONS: NationwideRegion[] = [...LIVING_AREAS, ...MUNICIPALITIES, ...PROVINCE_REGIONS];

export function normalizeRegionQuery(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "").replace(/특별자치도|특별자치시|특별시|광역시|시|군|구|동/g, "");
}

export function searchNationwideRegions(query: string, selectedProvince = "") {
  const normalized = normalizeRegionQuery(query);
  return NATIONWIDE_REGIONS.filter((candidate) => {
    if (!normalized) return !selectedProvince || candidate.province === selectedProvince;
    const searchable = [candidate.province, candidate.district, candidate.name, ...candidate.aliases]
      .map(normalizeRegionQuery).join(" ");
    return searchable.includes(normalized);
  }).sort((left, right) => {
    if (left.level !== right.level) return ({ 생활권: 0, 시군구: 1, 시도: 2 }[left.level] - { 생활권: 0, 시군구: 1, 시도: 2 }[right.level]);
    return left.name.localeCompare(right.name, "ko");
  });
}

function province(name: string, shortName: string, latitude: number, longitude: number, districts: string): ProvinceDefinition {
  return { name, shortName, center: [latitude, longitude], districts: districts.split(" ") };
}

function living(id: string, provinceName: string, district: string, area: string, latitude: number, longitude: number, aliases: string[]) {
  return region(id, provinceName, district, `${provinceName} ${district} · ${area}`, "생활권", aliases, latitude, longitude);
}

function region(id: string, provinceName: string, district: string, name: string, level: RegionLevel, aliases: string[], latitude: number, longitude: number): NationwideRegion {
  return { id, province: provinceName, district, name, level, aliases, latitude, longitude };
}

function slug(value: string) {
  return Array.from(value).map((character) => character.codePointAt(0)?.toString(36)).join("-");
}
