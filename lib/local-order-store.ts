import { LOCAL_MARTS, LOCAL_PRODUCTS, LOCAL_REGIONS } from "./local-data.ts";
import {
  aggregateDemand,
  formatDeliveryRange,
  matchMarts,
  resolveDeliveryWindow,
  type GroupDemand,
  type NormalizedOrderItem,
  type OrderResult,
  type StoredOrder,
} from "./order.ts";

export const LOCAL_ANONYMOUS_ID_KEY = "ddakgong-anonymous-id";
export const LOCAL_ORDERS_KEY = "ddakgong-orders-v2";
export const LOCAL_RESULTS_KEY = "ddakgong-results-v2";
export const LOCAL_LATEST_ORDER_KEY = "ddakgong-latest-order-v2";
const LEGACY_ORDERS_KEY = "ddakgong-orders-v1";
const LEGACY_RESULTS_KEY = "ddakgong-results-v1";
const LEGACY_LATEST_ORDER_KEY = "ddakgong-latest-order-v1";

export type LocalOrderStatus = "confirmed" | "cancelled";

export type LocalOrder = StoredOrder & {
  userId: string;
  regionId: string;
  deliveryWindow: string;
  deliveryStart: string;
  deliveryEnd: string;
  createdAt: string;
  status: LocalOrderStatus;
  cancelledAt: string | null;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;
type MutableStorageLike = StorageLike & Pick<Storage, "removeItem">;

export function readLocalOrders(storage: StorageLike): LocalOrder[] {
  const current = readJson<unknown>(storage, LOCAL_ORDERS_KEY, null);
  if (Array.isArray(current)) return current.flatMap((value) => isLocalOrder(value) ? [value] : []);

  const migrated = readJson<unknown[]>(storage, LEGACY_ORDERS_KEY, [])
    .flatMap((value) => migrateLegacyOrder(value));
  if (migrated.length) storage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(migrated));
  return migrated;
}

export function saveLocalOrder(storage: StorageLike, order: LocalOrder) {
  const orders = [...readLocalOrders(storage), order];
  storage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders));
  storage.setItem(LOCAL_LATEST_ORDER_KEY, order.id);
  return orders;
}

export function groupsFor(
  orders: LocalOrder[],
  regionId: string,
  deliveryStart: string,
  deliveryEnd: string,
  now = new Date(),
): GroupDemand[] {
  return aggregateDemand(groupOrders(orders, regionId, deliveryStart, deliveryEnd, now), LOCAL_PRODUCTS);
}

export function recalculateGroupResults(
  storage: StorageLike,
  orders: LocalOrder[],
  referenceOrder: LocalOrder,
  now = new Date(),
) {
  const relevantOrders = groupOrders(
    orders,
    referenceOrder.regionId,
    referenceOrder.deliveryStart,
    referenceOrder.deliveryEnd,
    now,
  );
  const deliveryWindow = [...relevantOrders]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]?.deliveryWindow
    ?? referenceOrder.deliveryWindow;
  const region = LOCAL_REGIONS.find((candidate) => candidate.id === referenceOrder.regionId);
  if (!region) throw new Error("선택한 지역 정보를 찾지 못했습니다.");
  const existing = readJson<Record<string, OrderResult>>(storage, LOCAL_RESULTS_KEY, {});

  for (const order of orders) {
    if (isSameGroup(order, referenceOrder)) delete existing[order.id];
  }

  for (const order of relevantOrders) {
    existing[order.id] = {
      orderId: order.id,
      regionId: order.regionId,
      regionName: region.displayName,
      deliveryLabel: `${formatDeliveryRange(order.deliveryStart, order.deliveryEnd)} · 공동배송`,
      dataMode: "local",
      persisted: true,
      ...matchMarts({
        region,
        deliveryWindow,
        orders: relevantOrders,
        products: LOCAL_PRODUCTS,
        marts: LOCAL_MARTS,
        currentOrderId: order.id,
      }),
    };
  }

  storage.setItem(LOCAL_RESULTS_KEY, JSON.stringify(existing));
  return existing;
}

export function readLatestResult(storage: StorageLike, userId: string) {
  const orders = readLocalOrders(storage);
  const latestId = storage.getItem(LOCAL_LATEST_ORDER_KEY);
  const activeOrders = orders.filter((order) => order.userId === userId && isOrderActive(order));
  const latest = activeOrders.find((order) => order.id === latestId)
    ?? activeOrders.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!latest) return null;
  const results = recalculateGroupResults(storage, orders, latest);
  return results[latest.id] ?? null;
}

export function listUserOrders(storage: StorageLike, userId: string) {
  return readLocalOrders(storage)
    .filter((order) => order.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function cancelLocalOrder(storage: StorageLike, orderId: string, userId: string, now = new Date()) {
  const orders = readLocalOrders(storage);
  const target = orders.find((order) => order.id === orderId && order.userId === userId);
  if (!target) throw new Error("취소할 주문을 찾지 못했습니다.");
  if (target.status === "cancelled") return orders;
  if (!isOrderActive(target, now)) throw new Error("배송시간이 지난 주문은 취소할 수 없습니다.");

  const updated = orders.map((order) => order.id === orderId
    ? { ...order, status: "cancelled" as const, cancelledAt: now.toISOString() }
    : order);
  storage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(updated));
  recalculateGroupResults(storage, updated, { ...target, status: "cancelled", cancelledAt: now.toISOString() }, now);
  const nextLatest = updated
    .filter((order) => order.userId === userId && isOrderActive(order, now))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (nextLatest) storage.setItem(LOCAL_LATEST_ORDER_KEY, nextLatest.id);
  return updated;
}

export function clearLocalData(storage: MutableStorageLike) {
  [
    LOCAL_ANONYMOUS_ID_KEY,
    LOCAL_ORDERS_KEY,
    LOCAL_RESULTS_KEY,
    LOCAL_LATEST_ORDER_KEY,
    LEGACY_ORDERS_KEY,
    LEGACY_RESULTS_KEY,
    LEGACY_LATEST_ORDER_KEY,
  ].forEach((key) => storage.removeItem(key));
}

export function isOrderActive(order: LocalOrder, now = new Date()) {
  return order.status === "confirmed"
    && Number.isFinite(Date.parse(order.deliveryEnd))
    && Date.parse(order.deliveryEnd) > now.getTime();
}

function groupOrders(
  orders: LocalOrder[],
  regionId: string,
  deliveryStart: string,
  deliveryEnd: string,
  now: Date,
): LocalOrder[] {
  return orders
    .filter((order) => order.regionId === regionId
      && order.deliveryStart === deliveryStart
      && order.deliveryEnd === deliveryEnd
      && isOrderActive(order, now));
}

function isSameGroup(order: LocalOrder, reference: LocalOrder) {
  return order.regionId === reference.regionId
    && order.deliveryStart === reference.deliveryStart
    && order.deliveryEnd === reference.deliveryEnd;
}

function isLocalOrder(value: unknown): value is LocalOrder {
  if (!value || typeof value !== "object") return false;
  const order = value as Record<string, unknown>;
  return typeof order.id === "string"
    && typeof order.userId === "string"
    && typeof order.regionId === "string"
    && typeof order.deliveryWindow === "string"
    && typeof order.deliveryStart === "string"
    && typeof order.deliveryEnd === "string"
    && typeof order.createdAt === "string"
    && (order.status === "confirmed" || order.status === "cancelled")
    && (order.cancelledAt === null || typeof order.cancelledAt === "string")
    && Array.isArray(order.items)
    && order.items.every(isNormalizedItem);
}

function migrateLegacyOrder(value: unknown): LocalOrder[] {
  if (!isLegacyLocalOrder(value)) return [];
  try {
    const range = resolveDeliveryWindow(value.deliveryWindow, new Date(value.createdAt));
    return [{ ...value, deliveryStart: range.start, deliveryEnd: range.end, status: "confirmed", cancelledAt: null }];
  } catch {
    return [];
  }
}

function isLegacyLocalOrder(value: unknown): value is Omit<LocalOrder, "deliveryStart" | "deliveryEnd" | "status" | "cancelledAt"> {
  if (!value || typeof value !== "object") return false;
  const order = value as Record<string, unknown>;
  return typeof order.id === "string"
    && typeof order.userId === "string"
    && typeof order.regionId === "string"
    && typeof order.deliveryWindow === "string"
    && typeof order.createdAt === "string"
    && Array.isArray(order.items)
    && order.items.every(isNormalizedItem);
}

function isNormalizedItem(value: unknown): value is NormalizedOrderItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string"
    && typeof item.productName === "string"
    && typeof item.quantity === "number"
    && typeof item.quantityBase === "number"
    && typeof item.unit === "string"
    && typeof item.baseUnit === "string";
}

function readJson<T>(storage: StorageLike, key: string, fallback: T): T {
  const raw = storage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
