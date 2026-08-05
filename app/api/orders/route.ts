import { apiErrorResponse, noStoreJson } from "../../../lib/api-response.ts";
import {
  cancelDatabaseOrder,
  computeOrderResult,
  confirmPendingOrder,
  createPendingOrder,
  listDatabaseOrders,
} from "../../../lib/db-order-service.ts";
import type { OrderItem } from "../../../lib/order.ts";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const anonymousId = searchParams.get("anonymousId") ?? "";
    const orderNumber = searchParams.get("orderNumber");
    if (!anonymousId) throw new Error("익명 사용자 식별값이 필요합니다.");
    if (orderNumber) {
      const result = await computeOrderResult(orderNumber, anonymousId);
      return noStoreJson({ result });
    }
    const orders = await listDatabaseOrders(anonymousId);
    return noStoreJson({ orders });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const payload = await request.json() as {
      anonymousId?: unknown;
      regionId?: unknown;
      deliveryWindow?: unknown;
      deliveryStart?: unknown;
      deliveryEnd?: unknown;
      latitude?: unknown;
      longitude?: unknown;
      deliveryHubId?: unknown;
      deliveryDestination?: unknown;
      items?: unknown;
    };
    if (
      typeof payload.anonymousId !== "string"
      || typeof payload.regionId !== "string"
      || typeof payload.deliveryWindow !== "string"
      || typeof payload.deliveryStart !== "string"
      || typeof payload.deliveryEnd !== "string"
      || typeof payload.deliveryHubId !== "string"
      || (payload.deliveryDestination !== undefined && typeof payload.deliveryDestination !== "string")
      || (payload.latitude !== undefined && typeof payload.latitude !== "number")
      || (payload.longitude !== undefined && typeof payload.longitude !== "number")
      || !Array.isArray(payload.items)
    ) throw new Error("주문 요청 형식이 올바르지 않습니다.");

    const result = await createPendingOrder({
      anonymousId: payload.anonymousId,
      regionId: payload.regionId,
      deliveryWindow: payload.deliveryWindow,
      deliveryStart: payload.deliveryStart,
      deliveryEnd: payload.deliveryEnd,
      latitude: payload.latitude as number | undefined,
      longitude: payload.longitude as number | undefined,
      deliveryHubId: payload.deliveryHubId,
      deliveryDestination: payload.deliveryDestination as string | undefined,
      items: payload.items as OrderItem[],
    });
    return noStoreJson({ result }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const payload = await request.json() as {
      action?: unknown;
      anonymousId?: unknown;
      orderNumber?: unknown;
    };
    if (typeof payload.anonymousId !== "string" || typeof payload.orderNumber !== "string") {
      throw new Error("주문 변경 요청 형식이 올바르지 않습니다.");
    }
    if (payload.action === "confirm") {
      const result = await confirmPendingOrder(payload.orderNumber, payload.anonymousId);
      return noStoreJson({ result });
    }
    if (payload.action === "cancel") {
      const result = await cancelDatabaseOrder(payload.orderNumber, payload.anonymousId);
      return noStoreJson({ result });
    }
    throw new Error("지원하지 않는 주문 작업입니다.");
  } catch (error) {
    return apiErrorResponse(error);
  }
}
