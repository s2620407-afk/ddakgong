export type DataMode = "local" | "demo" | "live";
export type ParseMode = "openai" | "demo" | "direct";
export type OrderUnit = "g" | "kg" | "개" | "봉" | "팩";
export type BaseUnit = Exclude<OrderUnit, "kg">;

export type OrderItem = {
  id: string;
  name: string;
  quantity: number;
  unit: OrderUnit;
};

export type ProductRecord = {
  id: string;
  canonicalName: string;
  baseUnit: BaseUnit;
  targetQuantity: number;
  gramsPerPiece?: number | null;
  piecesPerPackage?: number | null;
  gramsPerPackage?: number | null;
};

export type NormalizedOrderItem = OrderItem & {
  productId: string | null;
  productName: string;
  quantityBase: number;
  baseUnit: BaseUnit;
};

export type StoredOrder = {
  id: string;
  items: NormalizedOrderItem[];
};

export type RegionRecord = {
  id: string;
  displayName: string;
  latitude: number;
  longitude: number;
};

export type DeliveryHub = {
  id: string;
  regionCode: string;
  name: string;
  hubType: "campus" | "dormitory" | "apartment" | "neighborhood";
  organizationName: string | null;
  addressLabel: string;
  latitude: number;
  longitude: number;
  deliverySlots: string[];
  currentOrderCount: number;
};

export type MartInventoryRecord = {
  productId: string | null;
  productName: string;
  stockQuantity: number;
  unit: BaseUnit;
  splitUnit: number;
  priceQuantity: number;
  unitPrice: number;
};

export type MartRecord = {
  id: string | number;
  name: string;
  latitude: number | null;
  longitude: number | null;
  deliveryRegions: string[];
  deliveryHubIds?: string[];
  deliveryWindows: string[];
  deliveryFee: number;
  freeDeliveryThreshold: number;
  minimumOrder: number;
  inventories: MartInventoryRecord[];
};

export type GroupDemand = {
  productId: string | null;
  productName: string;
  baseUnit: BaseUnit;
  currentQuantity: number;
  targetQuantity: number | null;
  progressPercent: number | null;
  orderCount: number;
  deliveryHubId?: string | null;
  deadline?: string | null;
  closesAt?: string | null;
  estimatedSavings?: number | null;
  area?: string;
  regionName?: string;
  hubName?: string | null;
  deliveryOption?: string;
  deliverySlot?: string;
  targetParticipants?: number | null;
};

export type MatchCandidate = {
  martId: string | number;
  martName: string;
  latitude: number | null;
  longitude: number | null;
  distanceMeters: number | null;
  withinRadius: boolean;
  inventoryOk: boolean;
  splitOk: boolean;
  deliveryRegionOk: boolean;
  deliveryHubOk: boolean;
  deliveryTimeOk: boolean;
  minimumOrderOk: boolean;
  eligible: boolean;
  exclusionReasons: string[];
  groupProductTotal: number | null;
  deliveryFee: number | null;
  groupTotal: number | null;
  distanceCost: number | null;
  matchingCost: number | null;
};

export type MatchComputation = {
  selectedMart: { id: string | number; name: string; distanceMeters: number } | null;
  selectionReason: string;
  candidates: MatchCandidate[];
  groups: GroupDemand[];
  participantCount: number;
  personalItems: Array<{ name: string; quantity: number; unit: OrderUnit; estimatedPrice: number | null }>;
  personalProductTotal: number | null;
  personalDeliveryFee: number | null;
  personalTotal: number | null;
  groupProductTotal: number | null;
  deliveryFee: number | null;
  groupTotal: number | null;
};

export type OrderResult = MatchComputation & {
  orderId: string;
  regionId: string;
  regionName: string;
  deliveryLabel: string;
  deliveryHub?: DeliveryHub;
  deliveryDestination?: string | null;
  dataMode: DataMode;
  persisted: boolean;
  userLocation?: { latitude: number; longitude: number };
  status?: "pending" | "confirmed" | "cancelled";
};

export type DeliveryRange = {
  start: string;
  end: string;
};

const aliases: Record<string, string> = {
  토마토: "완숙 토마토",
  양파: "국산 양파",
  닭가슴살: "냉장 닭가슴살",
  감자: "햇감자",
  대파: "국산 대파",
  계란: "무항생제 계란",
  달걀: "무항생제 계란",
  우유: "신선 우유",
  사과: "부사 사과",
  바나나: "바나나",
  딸기: "딸기",
  쌀: "쌀",
  라면: "라면",
  돼지고기: "돼지고기",
  요거트: "요거트",
  두부: "두부",
};

const wordNumbers: Record<string, number> = {
  한: 1,
  하나: 1,
  두: 2,
  둘: 2,
  세: 3,
  셋: 3,
  네: 4,
  넷: 4,
};

export function resolveDeliveryWindow(deliveryWindow: string, now = new Date()): DeliveryRange {
  const match = deliveryWindow.match(/^(오늘|내일)\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if (!match) throw new Error("배송시간 형식을 확인해 주세요.");

  const dayOffset = match[1] === "내일" ? 1 : 0;
  const start = new Date(now);
  start.setDate(start.getDate() + dayOffset);
  start.setHours(Number(match[2]), Number(match[3]), 0, 0);

  const end = new Date(start);
  end.setHours(Number(match[4]), Number(match[5]), 0, 0);
  if (end <= start) end.setDate(end.getDate() + 1);

  return { start: start.toISOString(), end: end.toISOString() };
}

export function formatDeliveryRange(startIso: string, endIso: string) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "배송시간 확인 필요";
  const date = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(start);
  const time = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${date} ${time.format(start)}~${time.format(end)}`;
}

export function deliveryOptionFromWindow(deliveryWindow: string) {
  const match = deliveryWindow.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/);
  if (!match) throw new Error("배송시간 형식을 확인해 주세요.");
  return `${match[1]}-${match[2]}`;
}

export function fallbackParse(text: string): OrderItem[] {
  const chunks = text.split(/,|그리고|이랑|하고|와 |과 /).map((chunk) => chunk.trim()).filter(Boolean);
  const parsed = chunks.map((chunk, index) => {
    const product = Object.keys(aliases).find((key) => chunk.includes(key));
    if (!product) return null;
    const numeric = chunk.match(/(\d+(?:\.\d+)?)\s*(kg|g|개|봉|팩|단)/i);
    const word = Object.keys(wordNumbers).find((key) => new RegExp(`${key}\\s*(개|봉|팩|단)`).test(chunk));
    const quantity = numeric ? Number(numeric[1]) : word ? wordNumbers[word] : 1;
    let unit = (numeric?.[2]?.toLowerCase() ?? (chunk.includes("단") ? "봉" : "개")) as OrderUnit | "단";
    if (unit === "단") unit = "봉";
    return { id: `item-${Date.now()}-${index}`, name: aliases[product], quantity, unit } as OrderItem;
  }).filter((item): item is OrderItem => Boolean(item));

  return parsed.length
    ? parsed
    : [{ id: `item-${Date.now()}`, name: text.replace(/주세요|필요해요|필요/g, "").trim(), quantity: 1, unit: "개" }];
}

function canonicalizeName(name: string) {
  const trimmed = name.trim();
  if (Object.values(aliases).includes(trimmed)) return trimmed;
  const alias = Object.keys(aliases).find((key) => trimmed.includes(key));
  return alias ? aliases[alias] : trimmed;
}

export function normalizeOrderItems(items: OrderItem[], products: ProductRecord[]): NormalizedOrderItem[] {
  return items.map((item) => {
    const productName = canonicalizeName(item.name);
    const product = products.find((candidate) => candidate.canonicalName === productName) ?? null;
    const convertsPiecesToWeight = item.unit === "개" && product?.baseUnit === "g" && product.gramsPerPiece;
    const hasPackageBase = product?.baseUnit === "팩" || product?.baseUnit === "봉";
    const convertsPiecesToPackage = item.unit === "개" && hasPackageBase;
    const convertsWeightToPackage = (item.unit === "g" || item.unit === "kg") && hasPackageBase && product.gramsPerPackage;
    const convertsPackageToPieces = item.unit === "팩" && product?.baseUnit === "개" && product.piecesPerPackage;
    const baseUnit = convertsPiecesToWeight
      ? "g"
      : convertsPiecesToPackage || convertsWeightToPackage
        ? product.baseUnit
        : convertsPackageToPieces
          ? "개"
          : item.unit === "kg"
            ? "g"
            : item.unit;
    const weightInGrams = item.unit === "kg" ? item.quantity * 1000 : item.quantity;
    const quantityBase = item.unit === "kg"
      ? convertsWeightToPackage
        ? Math.ceil(weightInGrams / (product.gramsPerPackage as number))
        : weightInGrams
      : convertsPiecesToWeight
        ? item.quantity * (product.gramsPerPiece as number)
        : convertsPiecesToPackage
          ? Math.ceil(item.quantity / (product.piecesPerPackage ?? 1))
          : convertsWeightToPackage
            ? Math.ceil(weightInGrams / (product.gramsPerPackage as number))
            : convertsPackageToPieces
              ? item.quantity * (product.piecesPerPackage as number)
              : item.quantity;
    return {
      ...item,
      name: productName,
      productId: product?.id ?? null,
      productName,
      quantityBase: roundQuantity(quantityBase),
      baseUnit,
    };
  });
}

export function aggregateDemand(orders: StoredOrder[], products: ProductRecord[]): GroupDemand[] {
  const grouped = new Map<string, { productId: string | null; productName: string; baseUnit: BaseUnit; quantity: number; orderIds: Set<string> }>();

  for (const order of orders) {
    for (const item of order.items) {
      const key = `${item.productId ?? item.productName}::${item.baseUnit}`;
      const current = grouped.get(key) ?? {
        productId: item.productId,
        productName: item.productName,
        baseUnit: item.baseUnit,
        quantity: 0,
        orderIds: new Set<string>(),
      };
      current.quantity += item.quantityBase;
      current.orderIds.add(order.id);
      grouped.set(key, current);
    }
  }

  return Array.from(grouped.values()).map((group) => {
    const product = products.find((candidate) => candidate.id === group.productId && candidate.baseUnit === group.baseUnit);
    const currentQuantity = roundQuantity(group.quantity);
    const targetQuantity = product?.targetQuantity ?? null;
    return {
      productId: group.productId,
      productName: group.productName,
      baseUnit: group.baseUnit,
      currentQuantity,
      targetQuantity,
      progressPercent: targetQuantity ? Math.min(100, Math.round((currentQuantity / targetQuantity) * 1000) / 10) : null,
      orderCount: group.orderIds.size,
    };
  }).sort((a, b) => (b.progressPercent ?? -1) - (a.progressPercent ?? -1));
}

export function haversineDistanceMeters(
  from: Pick<RegionRecord, "latitude" | "longitude">,
  to: { latitude: number; longitude: number },
) {
  const earthRadiusMeters = 6_371_000;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const DISTANCE_COST_PER_KM = 500;

export function calculateMartMatchingCost(input: {
  distanceMeters: number | null;
  productAmount: number | null;
  deliveryFee: number | null;
  inventoryAvailable: boolean;
}) {
  if (
    !input.inventoryAvailable
    || input.distanceMeters === null
    || input.productAmount === null
    || input.deliveryFee === null
  ) return null;
  const distanceCost = Math.round((input.distanceMeters / 1000) * DISTANCE_COST_PER_KM);
  return {
    productCost: Math.round(input.productAmount),
    deliveryCost: Math.round(input.deliveryFee),
    distanceCost,
    totalCost: Math.round(input.productAmount + input.deliveryFee + distanceCost),
  };
}

export function matchMarts(input: {
  region: RegionRecord;
  deliveryWindow: string;
  orders: StoredOrder[];
  products: ProductRecord[];
  marts: MartRecord[];
  currentOrderId: string;
  deliveryHubId?: string;
}): MatchComputation {
  const groups = aggregateDemand(input.orders, input.products);
  const orderQuantities = new Map<string, number[]>();

  for (const order of input.orders) {
    for (const item of order.items) {
      const key = `${item.productId ?? item.productName}::${item.baseUnit}`;
      const quantities = orderQuantities.get(key) ?? [];
      quantities.push(item.quantityBase);
      orderQuantities.set(key, quantities);
    }
  }

  const candidates = input.marts.map((mart): MatchCandidate => {
    const distance = mart.latitude === null || mart.longitude === null
      ? null
      : haversineDistanceMeters(input.region, { latitude: mart.latitude, longitude: mart.longitude });
    const withinRadius = distance !== null && distance <= 2000;
    const deliveryRegionOk = mart.deliveryRegions.includes(input.region.id);
    const deliveryHubOk = !input.deliveryHubId || (mart.deliveryHubIds ?? []).includes(input.deliveryHubId);
    const deliveryTimeOk = mart.deliveryWindows.includes(input.deliveryWindow);
    let inventoryOk = true;
    let splitOk = true;
    let groupProductTotal: number | null = 0;

    for (const group of groups) {
      const inventory = mart.inventories.find((item) =>
        item.productId === group.productId
        && item.unit === group.baseUnit,
      );
      if (!inventory) {
        inventoryOk = false;
        splitOk = false;
        groupProductTotal = null;
        continue;
      }
      if (inventory.stockQuantity < group.currentQuantity) inventoryOk = false;
      const key = `${group.productId ?? group.productName}::${group.baseUnit}`;
      const quantities = orderQuantities.get(key) ?? [];
      if (!quantities.every((quantity) => isMultipleOf(quantity, inventory.splitUnit))) splitOk = false;
      if (groupProductTotal !== null) {
        groupProductTotal += Math.round((group.currentQuantity / inventory.priceQuantity) * inventory.unitPrice);
      }
    }

    const minimumOrderOk = groupProductTotal !== null && groupProductTotal >= mart.minimumOrder;
    const deliveryFee = groupProductTotal === null
      ? null
      : mart.freeDeliveryThreshold > 0 && groupProductTotal >= mart.freeDeliveryThreshold
        ? 0
        : mart.deliveryFee;
    const groupTotal = groupProductTotal === null || deliveryFee === null ? null : groupProductTotal + deliveryFee;
    const exclusionReasons: string[] = [];
    if (!withinRadius) exclusionReasons.push(distance === null ? "마트 좌표 없음" : "반경 2km 초과");
    if (!inventoryOk) exclusionReasons.push("공동수요 공급 재고 부족");
    if (!splitOk) exclusionReasons.push("사용자별 주문량 소분 불가");
    if (!deliveryRegionOk) exclusionReasons.push("선택 지역 배송 불가");
    if (!deliveryHubOk) exclusionReasons.push("선택 공동수령지 배송 불가");
    if (!deliveryTimeOk) exclusionReasons.push("선택 시간 배송 불가");
    if (!minimumOrderOk) exclusionReasons.push("마트 최소 주문금액 미달");
    const eligible = withinRadius && inventoryOk && splitOk && deliveryRegionOk && deliveryHubOk && deliveryTimeOk && minimumOrderOk;
    const cost = eligible ? calculateMartMatchingCost({
      distanceMeters: distance,
      productAmount: groupProductTotal,
      deliveryFee,
      inventoryAvailable: inventoryOk,
    }) : null;

    return {
      martId: mart.id,
      martName: mart.name,
      latitude: mart.latitude,
      longitude: mart.longitude,
      distanceMeters: distance === null ? null : Math.round(distance),
      withinRadius,
      inventoryOk,
      splitOk,
      deliveryRegionOk,
      deliveryHubOk,
      deliveryTimeOk,
      minimumOrderOk,
      eligible,
      exclusionReasons,
      groupProductTotal: groupProductTotal === null ? null : Math.round(groupProductTotal),
      deliveryFee,
      groupTotal,
      distanceCost: cost?.distanceCost ?? null,
      matchingCost: cost?.totalCost ?? null,
    };
  }).sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (a.matchingCost !== b.matchingCost) return (a.matchingCost ?? Number.MAX_SAFE_INTEGER) - (b.matchingCost ?? Number.MAX_SAFE_INTEGER);
    if (a.groupTotal !== b.groupTotal) return (a.groupTotal ?? Number.MAX_SAFE_INTEGER) - (b.groupTotal ?? Number.MAX_SAFE_INTEGER);
    return (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) - (b.distanceMeters ?? Number.MAX_SAFE_INTEGER);
  });

  const winner = candidates.find((candidate) => candidate.eligible) ?? null;
  const selectedMartRecord = winner ? input.marts.find((mart) => mart.id === winner.martId) ?? null : null;
  const currentOrder = input.orders.find((order) => order.id === input.currentOrderId) ?? null;
  const participantCount = new Set(input.orders.map((order) => order.id)).size;
  const personalItems = (currentOrder?.items ?? []).map((item) => {
    const inventory = selectedMartRecord?.inventories.find((candidate) => candidate.productId === item.productId && candidate.unit === item.baseUnit);
    return {
      name: item.productName,
      quantity: item.quantity,
      unit: item.unit,
      estimatedPrice: inventory ? Math.round((item.quantityBase / inventory.priceQuantity) * inventory.unitPrice) : null,
    };
  });
  const hasPersonalPrices = personalItems.length > 0 && personalItems.every((item) => item.estimatedPrice !== null);
  const personalProductTotal = hasPersonalPrices
    ? personalItems.reduce((sum, item) => sum + (item.estimatedPrice ?? 0), 0)
    : null;
  const personalDeliveryFee = winner?.deliveryFee === null || !winner
    ? null
    : Math.ceil(winner.deliveryFee / Math.max(1, participantCount));
  const personalTotal = personalProductTotal === null || personalDeliveryFee === null
    ? null
    : personalProductTotal + personalDeliveryFee;
  const eligibleCount = candidates.filter((candidate) => candidate.eligible).length;

  return {
    selectedMart: winner && winner.distanceMeters !== null
      ? { id: winner.martId, name: winner.martName, distanceMeters: winner.distanceMeters }
      : null,
    selectionReason: winner
      ? `반경 2km, 재고, 소분, 배송조건을 통과한 ${eligibleCount}곳 중 상품가격·배달비·거리 환산비용을 합친 매칭 비용 ${winner.matchingCost?.toLocaleString("ko-KR")}원이 가장 낮습니다.`
      : "반경 2km, 재고, 소분, 배송조건을 모두 충족하는 마트가 없습니다.",
    candidates,
    groups,
    participantCount,
    personalItems,
    personalProductTotal,
    personalDeliveryFee,
    personalTotal,
    groupProductTotal: winner?.groupProductTotal ?? null,
    deliveryFee: winner?.deliveryFee ?? null,
    groupTotal: winner?.groupTotal ?? null,
  };
}

function isMultipleOf(quantity: number, splitUnit: number) {
  if (splitUnit <= 0) return false;
  const quotient = quantity / splitUnit;
  return Math.abs(quotient - Math.round(quotient)) < 1e-8;
}

function roundQuantity(value: number) {
  return Math.round(value * 1000) / 1000;
}
