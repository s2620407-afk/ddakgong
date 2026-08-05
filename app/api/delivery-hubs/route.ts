import { apiErrorResponse, noStoreJson } from "../../../lib/api-response.ts";
import { listDeliveryHubs } from "../../../lib/db-order-service.ts";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const regionId = searchParams.get("regionId") ?? "";
    const deliveryOption = searchParams.get("deliveryOption") ?? "";
    const hubs = await listDeliveryHubs(regionId, deliveryOption);
    return noStoreJson({ hubs });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
