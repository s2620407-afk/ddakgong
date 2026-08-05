import type { MartRecord, ProductRecord, RegionRecord } from "./order.ts";
import { NATIONWIDE_REGIONS } from "./regions.ts";

export const LOCAL_REGIONS: RegionRecord[] = NATIONWIDE_REGIONS.map(({ id, name, latitude, longitude }) => ({ id, displayName: name, latitude, longitude }));

export const LOCAL_PRODUCTS: ProductRecord[] = [
  { id: "onion", canonicalName: "국산 양파", baseUnit: "g", targetQuantity: 5000, gramsPerPiece: 200 },
  { id: "potato", canonicalName: "햇감자", baseUnit: "g", targetQuantity: 5000, gramsPerPiece: 200 },
  { id: "egg", canonicalName: "무항생제 계란", baseUnit: "개", targetQuantity: 30, piecesPerPackage: 10 },
  { id: "green-onion", canonicalName: "국산 대파", baseUnit: "봉", targetQuantity: 10 },
  { id: "milk", canonicalName: "신선 우유", baseUnit: "팩", targetQuantity: 10 },
  { id: "apple", canonicalName: "부사 사과", baseUnit: "개", targetQuantity: 20 },
  { id: "tomato", canonicalName: "완숙 토마토", baseUnit: "g", targetQuantity: 5000, gramsPerPiece: 200 },
  { id: "chicken-breast", canonicalName: "냉장 닭가슴살", baseUnit: "g", targetQuantity: 5000 },
  { id: "banana", canonicalName: "바나나", baseUnit: "개", targetQuantity: 20 },
  { id: "strawberry", canonicalName: "딸기", baseUnit: "팩", targetQuantity: 10, piecesPerPackage: 10 },
  { id: "rice", canonicalName: "쌀", baseUnit: "봉", targetQuantity: 10, gramsPerPackage: 5000 },
  { id: "ramen", canonicalName: "라면", baseUnit: "봉", targetQuantity: 20 },
  { id: "pork", canonicalName: "돼지고기", baseUnit: "g", targetQuantity: 5000 },
  { id: "yogurt", canonicalName: "요거트", baseUnit: "팩", targetQuantity: 20 },
  { id: "tofu", canonicalName: "두부", baseUnit: "팩", targetQuantity: 20 },
];

export const LOCAL_MARTS: MartRecord[] = [
  {
    id: 1,
    name: "로컬 성수마켓",
    latitude: 37.5461,
    longitude: 127.0584,
    deliveryRegions: ["seongsu-1ga", "seongsu-2ga"],
    deliveryWindows: ["오늘 20:00 - 22:00", "내일 18:00 - 20:00"],
    deliveryFee: 2500,
    freeDeliveryThreshold: 30000,
    minimumOrder: 0,
    inventories: [
      inventory("onion", "국산 양파", 30000, "g", 100, 100, 190),
      inventory("potato", "햇감자", 25000, "g", 100, 100, 165),
      inventory("egg", "무항생제 계란", 120, "개", 1, 1, 430),
      inventory("green-onion", "국산 대파", 30, "봉", 1, 1, 1750),
      inventory("milk", "신선 우유", 40, "팩", 1, 1, 2450),
      inventory("apple", "부사 사과", 80, "개", 1, 1, 1250),
    ],
  },
  {
    id: 2,
    name: "로컬 서울숲마트",
    latitude: 37.5489,
    longitude: 127.0449,
    deliveryRegions: ["seongsu-1ga", "seongsu-2ga"],
    deliveryWindows: ["오늘 20:00 - 22:00", "내일 20:00 - 22:00"],
    deliveryFee: 1800,
    freeDeliveryThreshold: 25000,
    minimumOrder: 0,
    inventories: [
      inventory("onion", "국산 양파", 18000, "g", 500, 100, 175),
      inventory("potato", "햇감자", 20000, "g", 500, 100, 150),
      inventory("egg", "무항생제 계란", 90, "개", 6, 1, 400),
      inventory("green-onion", "국산 대파", 20, "봉", 1, 1, 1650),
      inventory("milk", "신선 우유", 30, "팩", 1, 1, 2380),
      inventory("apple", "부사 사과", 60, "개", 1, 1, 1180),
    ],
  },
  {
    id: 3,
    name: "로컬 자양식자재",
    latitude: 37.533,
    longitude: 127.0746,
    deliveryRegions: ["jayang-dong"],
    deliveryWindows: ["오늘 20:00 - 22:00", "내일 18:00 - 20:00", "내일 20:00 - 22:00"],
    deliveryFee: 2200,
    freeDeliveryThreshold: 28000,
    minimumOrder: 0,
    inventories: [
      inventory("onion", "국산 양파", 24000, "g", 100, 100, 180),
      inventory("potato", "햇감자", 22000, "g", 100, 100, 155),
      inventory("egg", "무항생제 계란", 100, "개", 1, 1, 410),
      inventory("green-onion", "국산 대파", 25, "봉", 1, 1, 1700),
      inventory("milk", "신선 우유", 35, "팩", 1, 1, 2400),
      inventory("apple", "부사 사과", 70, "개", 1, 1, 1200),
    ],
  },
];

function inventory(
  productId: string,
  productName: string,
  stockQuantity: number,
  unit: "g" | "개" | "봉" | "팩",
  splitUnit: number,
  priceQuantity: number,
  unitPrice: number,
) {
  return { productId, productName, stockQuantity, unit, splitUnit, priceQuantity, unitPrice };
}
