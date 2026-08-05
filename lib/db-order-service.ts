import { LOCAL_PRODUCTS, LOCAL_REGIONS } from "./local-data.ts";
import {
  aggregateDemand,
  deliveryOptionFromWindow,
  formatDeliveryRange,
  matchMarts,
  normalizeOrderItems,
  type BaseUnit,
  type GroupDemand,
  type MartRecord,
  type NormalizedOrderItem,
  type OrderItem,
  type OrderResult,
  type OrderUnit,
  type RegionRecord,
  type StoredOrder,
} from "./order.ts";
import { getServerConfig } from "./server-config.ts";
import { createSupabaseRestClient, hashAnonymousId, type SupabaseRestClient } from "./supabase-rest.ts";
import { NATIONWIDE_REGIONS } from "./regions.ts";

type DbUserRow = {
  id: string;
  anonymous_id: string;
  area: string;
  latitude: number | string;
  longitude: number | string;
};

type DbOrderRow = {
  id: string;
  order_number: string;
  user_id: string;
  product_name: string;
  quantity: number | string;
  unit: BaseUnit;
  original_quantity: number | string;
  original_unit: OrderUnit;
  target_quantity: number | string;
  area: string;
  delivery_slot: string;
  delivery_option: string;
  delivery_hub_id: string | null;
  delivery_destination: string;
  status: "pending" | "confirmed" | "cancelled";
  created_at: string;
};

type DbGroupRow = {
  id: string;
  product_name: string;
  unit: BaseUnit;
  area: string;
  delivery_slot: string;
  delivery_option: string;
  delivery_hub_id: string | null;
  delivery_destination: string;
  target_quantity: number | string;
  current_quantity: number | string;
  participant_count: number;
  status: "collecting" | "ready" | "cancelled";
  created_at: string;
  updated_at: string;
};

type DbMartProductRow = {
  product_name: string;
  price_per_unit: number;
  price_unit: number | string;
  stock_quantity: number | string;
  portion_unit: number | string;
  unit: BaseUnit;
};

type DbMartRow = {
  id: string;
  name: string;
  latitude: number | string;
  longitude: number | string;
  delivery_fee: number;
  delivery_areas: string[];
  delivery_hub_ids: string[];
  delivery_slots: string[];
  minimum_order: number;
  mart_products: DbMartProductRow[];
};

type DbMatchRow = {
  order_number: string;
  user_id: string;
  status: "confirmed" | "cancelled";
  order_details: OrderResult;
  marts?: { name?: string } | null;
};

type DbDeliveryHubRow = {
  id: string;
  region_code: string;
  name: string;
  hub_type: "campus" | "dormitory" | "apartment" | "neighborhood";
  university_name: string | null;
  residential_name: string | null;
  address_label: string;
  latitude: number | string;
  longitude: number | string;
  delivery_slots: string[];
  active: boolean;
};

type DbHubOrderRow = { order_number: string; delivery_hub_id: string | null };

export type OrderHistoryEntry = {
  orderNumber: string;
  status: "pending" | "confirmed" | "cancelled";
  area: string;
  deliverySlot: string;
  deliveryLabel: string;
  createdAt: string;
  items: Array<{ productName: string; quantity: number; unit: OrderUnit }>;
  martName: string | null;
  result: OrderResult | null;
};

export type CreatePendingOrderInput = {
  anonymousId: string;
  regionId: string;
  deliveryWindow: string;
  deliveryStart: string;
  deliveryEnd: string;
  latitude?: number;
  longitude?: number;
  deliveryHubId: string;
  deliveryDestination?: string;
  items: OrderItem[];
};

type ServiceOptions = {
  client?: SupabaseRestClient;
  anonymousHash?: string;
};

export function prepareDatabaseItems(items: OrderItem[]) {
  if (!items.length || items.length > 20) throw new Error("주문 품목은 1~20개로 입력해 주세요.");
  if (items.some((item) => !item.name.trim() || !Number.isFinite(item.quantity) || item.quantity <= 0)) {
    throw new Error("상품명과 수량을 확인해 주세요.");
  }
  const normalized = normalizeOrderItems(items, LOCAL_PRODUCTS);
  const seen = new Set<string>();
  return normalized.map((item) => {
    const product = LOCAL_PRODUCTS.find((candidate) => candidate.id === item.productId);
    if (!product) throw new Error(`${item.name}은(는) 현재 공동구매 지원 상품이 아닙니다.`);
    if (item.baseUnit !== product.baseUnit) {
      throw new Error(`${item.productName}의 수량 단위를 확인해 주세요.`);
    }
    const key = `${item.productName}::${item.baseUnit}`;
    if (seen.has(key)) throw new Error(`${item.productName} 품목이 중복되었습니다. 수량을 한 줄로 합쳐 주세요.`);
    seen.add(key);
    return {
      productName: item.productName,
      quantity: item.quantityBase,
      unit: item.baseUnit,
      originalQuantity: item.quantity,
      originalUnit: item.unit,
      targetQuantity: product.targetQuantity,
    };
  });
}

export function resolveOrderLocation(region: RegionRecord, latitude?: number, longitude?: number) {
  if (latitude === undefined && longitude === undefined) {
    return { latitude: region.latitude, longitude: region.longitude };
  }
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || (latitude as number) < -90
    || (latitude as number) > 90
    || (longitude as number) < -180
    || (longitude as number) > 180
  ) throw new Error("사용자 위치 좌표가 올바르지 않습니다.");
  return { latitude: latitude as number, longitude: longitude as number };
}

export async function createPendingOrder(input: CreatePendingOrderInput, options: ServiceOptions = {}) {
  const { client, anonymousHash } = await serviceDependencies(input.anonymousId, options);
  const region = requireRegion(input.regionId);
  const { slot, start } = validateDeliverySlot(input.deliveryStart, input.deliveryEnd);
  if (start.getTime() <= Date.now()) throw new Error("이미 시작된 배송시간입니다. 다른 시간을 선택해 주세요.");
  const deliveryOption = deliveryOptionFromWindow(input.deliveryWindow);
  const hub = await requireDeliveryHub(client, input.deliveryHubId, region.id, deliveryOption);
  const preparedItems = prepareDatabaseItems(input.items);
  const usesCustomDestination = hub.name === "직접 입력한 배송지";
  if (usesCustomDestination && !input.deliveryDestination?.trim()) throw new Error("상세 공동수령 위치를 입력해 주세요.");
  const userLocation = { latitude: toNumber(hub.latitude), longitude: toNumber(hub.longitude) };
  const orderNumber = createOrderNumber();

  await client.rpc("create_pending_order", {
    p_order_number: orderNumber,
    p_anonymous_id: anonymousHash,
    p_area: region.id,
    p_latitude: userLocation.latitude,
    p_longitude: userLocation.longitude,
    p_delivery_slot: slot,
    p_delivery_option: deliveryOption,
    p_delivery_hub_id: hub.id,
    p_delivery_destination: input.deliveryDestination?.trim() ?? "",
    p_items: preparedItems,
  });

  return computeOrderResult(orderNumber, input.anonymousId, { client, anonymousHash });
}

export async function confirmPendingOrder(orderNumber: string, anonymousId: string, options: ServiceOptions = {}) {
  const dependencies = await serviceDependencies(anonymousId, options);
  const context = await computeOrderContext(orderNumber, dependencies.anonymousHash, dependencies.client);
  const { result, primaryGroupId } = context;
  if (!result.selectedMart || result.personalProductTotal === null || result.personalDeliveryFee === null || result.personalTotal === null) {
    throw new Error("확정할 수 있는 자동 매칭 마트가 없습니다.");
  }
  const confirmedResult: OrderResult = { ...result, status: "confirmed", persisted: true };

  await dependencies.client.rpc("confirm_order_match", {
    p_order_number: orderNumber,
    p_anonymous_id: dependencies.anonymousHash,
    p_group_order_id: primaryGroupId,
    p_mart_id: result.selectedMart.id,
    p_distance_km: result.selectedMart.distanceMeters / 1000,
    p_product_amount: result.personalProductTotal,
    p_delivery_fee: result.personalDeliveryFee,
    p_final_estimated_amount: result.personalTotal,
    p_selection_reason: result.selectionReason,
    p_candidate_results: result.candidates,
    p_order_details: confirmedResult,
  });

  return confirmedResult;
}

export async function cancelDatabaseOrder(orderNumber: string, anonymousId: string, options: ServiceOptions = {}) {
  const { client, anonymousHash } = await serviceDependencies(anonymousId, options);
  await client.rpc("cancel_order", {
    p_order_number: orderNumber,
    p_anonymous_id: anonymousHash,
  });
  return { orderNumber, status: "cancelled" as const };
}

export async function computeOrderResult(orderNumber: string, anonymousId: string, options: ServiceOptions = {}) {
  const { client, anonymousHash } = await serviceDependencies(anonymousId, options);
  return (await computeOrderContext(orderNumber, anonymousHash, client)).result;
}

export async function listDatabaseGroups(area: string, deliveryStart: string, deliveryEnd: string, deliveryHubIdOrClient: string | SupabaseRestClient = "", suppliedClient?: SupabaseRestClient) {
  const deliveryHubId = typeof deliveryHubIdOrClient === "string" ? deliveryHubIdOrClient : "";
  const client = typeof deliveryHubIdOrClient === "string" ? suppliedClient ?? createSupabaseRestClient() : deliveryHubIdOrClient;
  requireRegion(area);
  const { slot } = validateDeliverySlot(deliveryStart, deliveryEnd);
  const groupQuery: Record<string, string> = {
    select: "id,product_name,unit,area,delivery_slot,delivery_option,delivery_hub_id,delivery_destination,target_quantity,current_quantity,participant_count,status,created_at,updated_at",
    area: `eq.${area}`,
    delivery_slot: `eq.${slot}`,
    status: "in.(collecting,ready)",
    order: "updated_at.desc",
  };
  if (deliveryHubId) groupQuery.delivery_hub_id = `eq.${deliveryHubId}`;
  const [rows, prices] = await Promise.all([
    client.select<DbGroupRow[]>("group_orders", {
      ...groupQuery,
    }),
    client.select<DbMartProductRow[]>("mart_products", {
      select: "product_name,price_per_unit,price_unit,stock_quantity,portion_unit,unit",
    }),
  ]);
  return rows.map((row) => {
    const demand = groupRowToDemand(row);
    const unitPrices = prices
      .filter((price) => price.product_name === row.product_name && price.unit === row.unit)
      .map((price) => toNumber(price.price_per_unit) / toNumber(price.price_unit));
    const estimatedSavings = unitPrices.length > 1
      ? Math.max(0, Math.round((Math.max(...unitPrices) - Math.min(...unitPrices)) * demand.currentQuantity))
      : null;
    const closesAt = stableGroupClosesAt(row.created_at);
    return { ...demand, deadline: closesAt, closesAt, estimatedSavings };
  });
}

export async function listLiveDatabaseGroups(input: {
  area?: string;
  deliveryHubId?: string;
  deliveryOption?: string;
  limit?: number;
} = {}, client = createSupabaseRestClient()) {
  if (input.area) requireRegion(input.area);
  const groupQuery: Record<string, string> = {
    select: "id,product_name,unit,area,delivery_slot,delivery_option,delivery_hub_id,delivery_destination,target_quantity,current_quantity,participant_count,status,created_at,updated_at",
    status: "in.(collecting,ready)",
    order: "updated_at.desc",
    limit: "100",
  };
  const [rows, prices, hubs] = await Promise.all([
    client.select<DbGroupRow[]>("group_orders", groupQuery),
    client.select<DbMartProductRow[]>("mart_products", {
      select: "product_name,price_per_unit,price_unit,stock_quantity,portion_unit,unit",
    }),
    client.select<DbDeliveryHubRow[]>("delivery_hubs", {
      select: "id,region_code,name,hub_type,university_name,residential_name,address_label,latitude,longitude,delivery_slots,active",
      active: "eq.true",
    }),
  ]);
  const now = Date.now();
  const selectedRegion = NATIONWIDE_REGIONS.find((region) => region.id === input.area);
  const hubById = new Map(hubs.map((hub) => [hub.id, hub]));
  const ranked = rows
    .map((row) => ({ row, closesAt: stableGroupClosesAt(row.created_at) }))
    .filter(({ row, closesAt }) => {
      const timestamp = new Date(closesAt).getTime();
      return Number.isFinite(timestamp)
        && timestamp > now
        && (!input.deliveryOption || row.delivery_option === input.deliveryOption);
    })
    .sort((left, right) => {
      const rank = (row: DbGroupRow) => {
        if (input.deliveryHubId && row.delivery_hub_id === input.deliveryHubId) return 0;
        if (input.area && row.area === input.area) return 1;
        const region = NATIONWIDE_REGIONS.find((candidate) => candidate.id === row.area);
        if (selectedRegion && region?.province === selectedRegion.province && region.district === selectedRegion.district) return 2;
        if (selectedRegion && region?.province === selectedRegion.province) return 3;
        return 4;
      };
      return rank(left.row) - rank(right.row)
        || new Date(left.closesAt).getTime() - new Date(right.closesAt).getTime()
        || right.row.updated_at.localeCompare(left.row.updated_at);
    });
  const uniqueProducts = new Set<string>();
  const result: GroupDemand[] = [];
  for (const { row, closesAt } of ranked) {
    const key = `${row.product_name}::${row.unit}`;
    if (uniqueProducts.has(key)) continue;
    uniqueProducts.add(key);
    const demand = groupRowToDemand(row);
    const unitPrices = prices
      .filter((price) => price.product_name === row.product_name && price.unit === row.unit)
      .map((price) => toNumber(price.price_per_unit) / toNumber(price.price_unit));
    const estimatedSavings = unitPrices.length > 1
      ? Math.max(0, Math.round((Math.max(...unitPrices) - Math.min(...unitPrices)) * demand.currentQuantity))
      : null;
    const averageQuantity = demand.orderCount > 0 ? demand.currentQuantity / demand.orderCount : 1;
    const region = NATIONWIDE_REGIONS.find((candidate) => candidate.id === row.area);
    result.push({
      ...demand,
      area: row.area,
      regionName: region?.name ?? LOCAL_REGIONS.find((candidate) => candidate.id === row.area)?.displayName ?? row.area,
      hubName: row.delivery_hub_id ? hubById.get(row.delivery_hub_id)?.name ?? null : null,
      deliveryOption: row.delivery_option,
      deliverySlot: row.delivery_slot,
      deadline: closesAt,
      closesAt,
      estimatedSavings,
      targetParticipants: demand.targetQuantity === null
        ? null
        : Math.max(demand.orderCount, Math.ceil(demand.targetQuantity / Math.max(averageQuantity, 1))),
    });
    if (result.length >= Math.min(8, Math.max(1, input.limit ?? 8))) break;
  }
  return result;
}

export async function listDeliveryHubs(regionId: string, deliveryOption: string, client = createSupabaseRestClient()) {
  const region = requireRegion(regionId);
  if (!['05:00-08:00', '09:00-12:00', '13:00-18:00'].includes(deliveryOption)) throw new Error("지원하지 않는 공동배송 시간대입니다.");
  await client.rpc("ensure_demo_region_coverage", {
    p_region_code: region.id,
    p_region_name: region.displayName,
    p_latitude: region.latitude,
    p_longitude: region.longitude,
  });
  const [hubs, orders] = await Promise.all([
    client.select<DbDeliveryHubRow[]>("delivery_hubs", {
      select: "id,region_code,name,hub_type,university_name,residential_name,address_label,latitude,longitude,delivery_slots,active",
      region_code: `eq.${region.id}`,
      active: "eq.true",
      order: "hub_type.asc,name.asc",
    }),
    client.select<DbHubOrderRow[]>("orders", {
      select: "order_number,delivery_hub_id",
      area: `eq.${region.id}`,
      delivery_option: `eq.${deliveryOption}`,
      status: "in.(pending,confirmed)",
    }),
  ]);
  const counts = new Map<string, Set<string>>();
  for (const order of orders) {
    if (!order.delivery_hub_id) continue;
    const orderNumbers = counts.get(order.delivery_hub_id) ?? new Set<string>();
    orderNumbers.add(order.order_number);
    counts.set(order.delivery_hub_id, orderNumbers);
  }
  return hubs.filter((hub) => hub.delivery_slots.includes(deliveryOption)).map((hub) => hubRowToDomain(hub, counts.get(hub.id)?.size ?? 0));
}

export async function listDatabaseOrders(anonymousId: string, options: ServiceOptions = {}): Promise<OrderHistoryEntry[]> {
  const { client, anonymousHash } = await serviceDependencies(anonymousId, options);
  const users = await client.select<DbUserRow[]>("users", {
    select: "id,anonymous_id,area,latitude,longitude",
    anonymous_id: `eq.${anonymousHash}`,
    limit: "1",
  });
  const user = users[0];
  if (!user) return [];
  const [orders, matches] = await Promise.all([
    client.select<DbOrderRow[]>("orders", {
      select: "id,order_number,user_id,product_name,quantity,unit,original_quantity,original_unit,target_quantity,area,delivery_slot,delivery_option,delivery_hub_id,delivery_destination,status,created_at",
      user_id: `eq.${user.id}`,
      order: "created_at.desc",
    }),
    client.select<DbMatchRow[]>("matches", {
      select: "order_number,user_id,status,order_details,marts(name)",
      user_id: `eq.${user.id}`,
      order: "created_at.desc",
    }),
  ]);
  const matchByOrder = new Map(matches.map((match) => [match.order_number, match]));
  const grouped = groupDbOrders(orders);
  return grouped.map((batch) => {
    const first = batch.rows[0];
    const match = matchByOrder.get(batch.id);
    const [start, end] = first.delivery_slot.split("/");
    return {
      orderNumber: batch.id,
      status: batchStatus(batch.rows),
      area: first.area,
      deliverySlot: first.delivery_slot,
      deliveryLabel: formatDeliveryRange(start, end),
      createdAt: first.created_at,
      items: batch.rows.map((row) => ({
        productName: row.product_name,
        quantity: toNumber(row.original_quantity),
        unit: row.original_unit,
      })),
      martName: match?.marts?.name ?? match?.order_details?.selectedMart?.name ?? null,
      result: match?.order_details ?? null,
    };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function computeOrderContext(orderNumber: string, anonymousHash: string, client: SupabaseRestClient) {
  if (!/^DG-[0-9]{6}-[A-Z0-9]{8}$/.test(orderNumber)) throw new Error("주문번호 형식이 올바르지 않습니다.");
  const users = await client.select<DbUserRow[]>("users", {
    select: "id,anonymous_id,area,latitude,longitude",
    anonymous_id: `eq.${anonymousHash}`,
    limit: "1",
  });
  const user = users[0];
  if (!user) throw new Error("주문 사용자를 찾지 못했습니다.");
  const ownRows = await client.select<DbOrderRow[]>("orders", {
    select: "id,order_number,user_id,product_name,quantity,unit,original_quantity,original_unit,target_quantity,area,delivery_slot,delivery_option,delivery_hub_id,delivery_destination,status,created_at",
    order_number: `eq.${orderNumber}`,
    user_id: `eq.${user.id}`,
  });
  const ownFirst = ownRows[0];
  if (!ownFirst) throw new Error("주문을 찾지 못했습니다.");
  if (ownFirst.status === "cancelled") throw new Error("취소된 주문입니다.");
  if (!ownFirst.delivery_hub_id) throw new Error("주문의 공동배송 수령지를 찾지 못했습니다.");

  const hub = await requireDeliveryHub(client, ownFirst.delivery_hub_id, ownFirst.area, ownFirst.delivery_option);
  const deliveryDestination = ownFirst.delivery_destination?.trim() ?? "";
  const orderQuery: Record<string, string> = {
    select: "id,order_number,user_id,product_name,quantity,unit,original_quantity,original_unit,target_quantity,area,delivery_slot,delivery_option,delivery_hub_id,delivery_destination,status,created_at",
    area: `eq.${ownFirst.area}`,
    delivery_slot: `eq.${ownFirst.delivery_slot}`,
    delivery_hub_id: `eq.${ownFirst.delivery_hub_id}`,
    status: "in.(pending,confirmed)",
    order: "created_at.asc",
  };
  const groupQuery: Record<string, string> = {
    select: "id,product_name,unit,area,delivery_slot,delivery_option,delivery_hub_id,delivery_destination,target_quantity,current_quantity,participant_count,status,created_at,updated_at",
    area: `eq.${ownFirst.area}`,
    delivery_slot: `eq.${ownFirst.delivery_slot}`,
    delivery_hub_id: `eq.${ownFirst.delivery_hub_id}`,
    status: "in.(collecting,ready)",
  };
  if (deliveryDestination) {
    orderQuery.delivery_destination = `eq.${deliveryDestination}`;
    groupQuery.delivery_destination = `eq.${deliveryDestination}`;
  }

  const [allRows, groupRows, martRows] = await Promise.all([
    client.select<DbOrderRow[]>("orders", orderQuery),
    client.select<DbGroupRow[]>("group_orders", groupQuery),
    client.select<DbMartRow[]>("marts", {
      select: "id,name,latitude,longitude,delivery_fee,minimum_order,delivery_areas,delivery_hub_ids,delivery_slots,mart_products(product_name,price_per_unit,price_unit,stock_quantity,portion_unit,unit)",
      delivery_hub_ids: `cs.{${ownFirst.delivery_hub_id}}`,
      order: "name.asc",
    }),
  ]);
  if (!martRows.length) throw new Error("마트 데이터가 없습니다. Supabase seed SQL을 먼저 실행해 주세요.");

  const regionRecord = {
    id: ownFirst.area,
    displayName: LOCAL_REGIONS.find((region) => region.id === ownFirst.area)?.displayName ?? ownFirst.area,
    latitude: toNumber(hub.latitude),
    longitude: toNumber(hub.longitude),
  };
  const storedOrders = dbRowsToStoredOrders(allRows);
  const marts = martRows.map(dbMartToDomain);
  const computation = matchMarts({
    region: regionRecord,
    deliveryWindow: ownFirst.delivery_option,
    orders: storedOrders,
    products: LOCAL_PRODUCTS,
    marts,
    currentOrderId: orderNumber,
    deliveryHubId: ownFirst.delivery_hub_id,
  });
  const groups = groupRows.map(groupRowToDemand);
  const [start, end] = ownFirst.delivery_slot.split("/");
  const result: OrderResult = {
    orderId: orderNumber,
    regionId: ownFirst.area,
    regionName: regionRecord.displayName,
    deliveryLabel: `${formatDeliveryRange(start, end)} · 공동배송`,
    deliveryHub: hubRowToDomain(hub, new Set(allRows.map((row) => row.order_number)).size),
    deliveryDestination: ownFirst.delivery_destination,
    dataMode: "live",
    persisted: true,
    status: ownFirst.status,
    userLocation: { latitude: regionRecord.latitude, longitude: regionRecord.longitude },
    ...computation,
    groups,
  };
  const primaryGroup = groupRows.find((group) =>
    group.product_name === ownFirst.product_name && group.unit === ownFirst.unit,
  );
  if (!primaryGroup) throw new Error("공동수요 레코드를 찾지 못했습니다.");
  return { result, primaryGroupId: primaryGroup.id };
}

function dbRowsToStoredOrders(rows: DbOrderRow[]): StoredOrder[] {
  return groupDbOrders(rows).map((batch) => ({
    id: batch.id,
    items: batch.rows.map(dbOrderRowToItem),
  }));
}

function groupDbOrders(rows: DbOrderRow[]) {
  const grouped = new Map<string, DbOrderRow[]>();
  for (const row of rows) grouped.set(row.order_number, [...(grouped.get(row.order_number) ?? []), row]);
  return Array.from(grouped, ([id, batchRows]) => ({ id, rows: batchRows }));
}

function dbOrderRowToItem(row: DbOrderRow): NormalizedOrderItem {
  const product = LOCAL_PRODUCTS.find((candidate) => candidate.canonicalName === row.product_name) ?? null;
  if (product) {
    const [normalized] = normalizeOrderItems([{
      id: row.id,
      name: row.product_name,
      quantity: toNumber(row.original_quantity),
      unit: row.original_unit,
    }], LOCAL_PRODUCTS);
    return normalized;
  }
  return {
    id: row.id,
    name: row.product_name,
    productId: null,
    productName: row.product_name,
    quantity: toNumber(row.original_quantity),
    unit: row.original_unit,
    quantityBase: toNumber(row.quantity),
    baseUnit: row.unit,
  };
}

function dbMartToDomain(row: DbMartRow): MartRecord {
  return {
    id: row.id,
    name: row.name,
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    deliveryRegions: row.delivery_areas,
    deliveryHubIds: row.delivery_hub_ids ?? [],
    deliveryWindows: row.delivery_slots,
    deliveryFee: row.delivery_fee,
    freeDeliveryThreshold: 0,
    minimumOrder: row.minimum_order ?? 0,
    inventories: row.mart_products.map((product) => ({
      productId: LOCAL_PRODUCTS.find((candidate) => candidate.canonicalName === product.product_name)?.id ?? null,
      productName: product.product_name,
      stockQuantity: toNumber(product.stock_quantity),
      unit: product.unit,
      splitUnit: toNumber(product.portion_unit),
      priceQuantity: toNumber(product.price_unit),
      unitPrice: product.price_per_unit,
    })),
  };
}

function groupRowToDemand(row: DbGroupRow): GroupDemand {
  const product = LOCAL_PRODUCTS.find((candidate) => candidate.canonicalName === row.product_name);
  const currentQuantity = toNumber(row.current_quantity);
  const targetQuantity = toNumber(row.target_quantity);
  return {
    productId: product?.id ?? null,
    productName: row.product_name,
    baseUnit: row.unit,
    currentQuantity,
    targetQuantity,
    progressPercent: Math.min(100, Math.round((currentQuantity / targetQuantity) * 1000) / 10),
    orderCount: row.participant_count,
    deliveryHubId: row.delivery_hub_id,
  };
}

async function requireDeliveryHub(client: SupabaseRestClient, hubId: string, regionId: string, deliveryOption: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(hubId)) throw new Error("공동배송 수령지를 선택해 주세요.");
  const hubs = await client.select<DbDeliveryHubRow[]>("delivery_hubs", {
    select: "id,region_code,name,hub_type,university_name,residential_name,address_label,latitude,longitude,delivery_slots,active",
    id: `eq.${hubId}`,
    region_code: `eq.${regionId}`,
    active: "eq.true",
    limit: "1",
  });
  const hub = hubs[0];
  if (!hub) throw new Error("선택한 공동배송 수령지를 찾지 못했습니다.");
  if (!hub.delivery_slots.includes(deliveryOption)) throw new Error("이 수령지에서는 현재 선택할 수 없는 시간대입니다.");
  return hub;
}

function hubRowToDomain(row: DbDeliveryHubRow, currentOrderCount: number) {
  return {
    id: row.id,
    regionCode: row.region_code,
    name: row.name,
    hubType: row.hub_type,
    organizationName: row.university_name ?? row.residential_name,
    addressLabel: row.address_label,
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    deliverySlots: row.delivery_slots,
    currentOrderCount,
  };
}

async function serviceDependencies(anonymousId: string, options: ServiceOptions) {
  const config = options.client && options.anonymousHash ? null : getServerConfig();
  return {
    client: options.client ?? createSupabaseRestClient({ config: config ?? undefined }),
    anonymousHash: options.anonymousHash ?? await hashAnonymousId(anonymousId, config!.userIdHashSecret),
  };
}

function validateDeliverySlot(startIso: string, endIso: string) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
    throw new Error("배송시간 범위가 올바르지 않습니다.");
  }
  if (end.getTime() - start.getTime() > 24 * 60 * 60 * 1000) throw new Error("배송시간 범위가 너무 깁니다.");
  return { start, end, slot: `${start.toISOString()}/${end.toISOString()}` };
}

function requireRegion(regionId: string) {
  const region = LOCAL_REGIONS.find((candidate) => candidate.id === regionId);
  if (!region) throw new Error("지원하지 않는 지역입니다.");
  return region;
}

function batchStatus(rows: DbOrderRow[]) {
  if (rows.every((row) => row.status === "cancelled")) return "cancelled" as const;
  if (rows.every((row) => row.status === "confirmed")) return "confirmed" as const;
  return "pending" as const;
}

function toNumber(value: number | string) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) throw new Error("DB 숫자 데이터 형식이 올바르지 않습니다.");
  return number;
}

function stableGroupClosesAt(createdAt: string) {
  const created = new Date(createdAt);
  if (!Number.isFinite(created.getTime())) return "";
  return new Date(created.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

function createOrderNumber() {
  const date = new Date().toISOString().slice(2, 10).replaceAll("-", "");
  return `DG-${date}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

// Kept exported for focused grouping tests without a database connection.
export function aggregateRowsForSlot(rows: Array<Pick<DbOrderRow, "id" | "order_number" | "product_name" | "quantity" | "unit" | "original_quantity" | "original_unit" | "area" | "delivery_slot" | "delivery_hub_id" | "status">>, area: string, deliverySlot: string, deliveryHubId?: string) {
  const active = rows.filter((row) => row.area === area && row.delivery_slot === deliverySlot && (!deliveryHubId || row.delivery_hub_id === deliveryHubId) && row.status !== "cancelled");
  const orders: StoredOrder[] = groupDbOrders(active as DbOrderRow[]).map((batch) => ({
    id: batch.id,
    items: batch.rows.map((row) => ({
      id: row.id,
      name: row.product_name,
      productId: LOCAL_PRODUCTS.find((product) => product.canonicalName === row.product_name)?.id ?? null,
      productName: row.product_name,
      quantity: toNumber(row.original_quantity),
      unit: row.original_unit,
      quantityBase: toNumber(row.quantity),
      baseUnit: row.unit,
    })),
  }));
  return aggregateDemand(orders, LOCAL_PRODUCTS);
}
