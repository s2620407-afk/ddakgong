import { apiErrorResponse, noStoreJson } from "../../../lib/api-response.ts";
import { listDatabaseGroups, listLiveDatabaseGroups } from "../../../lib/db-order-service.ts";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const area = searchParams.get("area") ?? "";
    const deliveryStart = searchParams.get("deliveryStart") ?? "";
    const deliveryEnd = searchParams.get("deliveryEnd") ?? "";
    const deliveryHubId = searchParams.get("deliveryHubId") ?? "";
    if (searchParams.get("scope") === "live") {
      const groups = await listLiveDatabaseGroups({
        area: area || undefined,
        deliveryHubId: deliveryHubId || undefined,
        deliveryOption: searchParams.get("deliveryOption") || undefined,
        limit: 8,
      });
      return noStoreJson({ groups });
    }
    const groups = await listDatabaseGroups(area, deliveryStart, deliveryEnd, deliveryHubId);
    return noStoreJson({ groups });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
