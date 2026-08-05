import { apiErrorResponse, noStoreJson } from "../../../lib/api-response.ts";
import { parseOrderWithOpenAI } from "../../../lib/openai-order-parser.ts";

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { text?: unknown };
    if (typeof payload.text !== "string") throw new Error("주문 문장을 입력해 주세요.");
    const items = await parseOrderWithOpenAI(payload.text);
    return noStoreJson({ items, parseMode: "openai" });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
