export type NationwideRegion = {
  id: string;
  province: string;
  district: string;
  name: string;
  latitude: number;
  longitude: number;
};

export const REGION_PROVINCES = ["서울", "경기", "인천", "강원", "충청", "전라", "경상", "부산", "대구", "광주", "대전", "울산", "세종", "제주"] as const;

export const NATIONWIDE_REGIONS: NationwideRegion[] = [
  region("seongsu-1ga", "서울", "성동구", "성동구 · 성수", 37.5446, 127.0559),
  region("seongsu-2ga", "서울", "성동구", "성동구 · 성수2가", 37.5397, 127.0562),
  region("jayang-dong", "서울", "광진구", "광진구 · 자양", 37.5344, 127.0716),
  region("songpa-jamsil", "서울", "송파구", "송파구 · 잠실", 37.5133, 127.1001),
  region("gangnam-yeoksam", "서울", "강남구", "강남구 · 역삼", 37.5007, 127.0365),
  region("mapo-hongdae", "서울", "마포구", "마포구 · 홍대", 37.5563, 126.9236),
  region("suwon-paldal", "경기", "수원시", "수원시 · 팔달", 37.285, 127.019),
  region("seongnam-bundang", "경기", "성남시", "성남시 · 분당", 37.3825, 127.119),
  region("goyang-ilsan", "경기", "고양시", "고양시 · 일산", 37.6584, 126.832),
  region("incheon-bupyeong", "인천", "부평구", "부평구 · 부평", 37.507, 126.7218),
  region("incheon-songdo", "인천", "연수구", "연수구 · 송도", 37.3827, 126.6569),
  region("gangneung-center", "강원", "강릉시", "강릉시 · 교동", 37.7519, 128.8761),
  region("sokcho-center", "강원", "속초시", "속초시 · 중앙동", 38.207, 128.5918),
  region("wonju-center", "강원", "원주시", "원주시 · 무실동", 37.3417, 127.9202),
  region("cheongju-center", "충청", "청주시", "청주시 · 성안길", 36.6359, 127.4913),
  region("cheonan-center", "충청", "천안시", "천안시 · 불당", 36.8151, 127.1139),
  region("jeonju-center", "전라", "전주시", "전주시 · 완산", 35.8242, 127.148),
  region("yeosu-center", "전라", "여수시", "여수시 · 학동", 34.7604, 127.6622),
  region("mokpo-center", "전라", "목포시", "목포시 · 하당", 34.8118, 126.3922),
  region("changwon-center", "경상", "창원시", "창원시 · 상남", 35.2279, 128.6811),
  region("pohang-center", "경상", "포항시", "포항시 · 죽도", 36.019, 129.3435),
  region("gyeongju-center", "경상", "경주시", "경주시 · 황남", 35.8359, 129.2129),
  region("busan-haeundae", "부산", "해운대구", "해운대구 · 해운대", 35.1631, 129.1635),
  region("busan-seomyeon", "부산", "부산진구", "부산진구 · 서면", 35.1578, 129.0592),
  region("daegu-suseong", "대구", "수성구", "수성구 · 범어", 35.8583, 128.6306),
  region("daegu-dalseo", "대구", "달서구", "달서구 · 상인", 35.8179, 128.536),
  region("gwangju-bukgu", "광주", "북구", "북구 · 전남대", 35.176, 126.911),
  region("gwangju-gwangsan", "광주", "광산구", "광산구 · 수완", 35.1904, 126.8247),
  region("daejeon-yuseong", "대전", "유성구", "유성구 · 봉명", 36.3622, 127.3561),
  region("daejeon-seogu", "대전", "서구", "서구 · 둔산", 36.351, 127.378),
  region("ulsan-namgu", "울산", "남구", "남구 · 삼산", 35.5384, 129.338),
  region("ulsan-donggu", "울산", "동구", "동구 · 일산", 35.5049, 129.4165),
  region("sejong-center", "세종", "세종시", "세종시 · 나성", 36.486, 127.262),
  region("jeju-center", "제주", "제주시", "제주시 · 연동", 33.489, 126.4983),
  region("seogwipo-center", "제주", "서귀포시", "서귀포시 · 중앙", 33.2541, 126.5601),
];

function region(id: string, province: string, district: string, name: string, latitude: number, longitude: number): NationwideRegion {
  return { id, province, district, name, latitude, longitude };
}
