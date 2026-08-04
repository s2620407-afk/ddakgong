import type { OrderItem, OrderUnit } from "./order.ts";
import { ServerConfigurationError, getOpenAIConfig } from "./server-config.ts";

type OpenAiResponse = {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string; refusal?: string }>;
  }>;
};

const allowedUnits = new Set<OrderUnit>(["g", "kg", "개", "봉", "팩"]);

export async function parseOrderWithOpenAI(
  text: string,
  options?: { apiKey?: string; model?: string; fetchImpl?: typeof fetch },
): Promise<OrderItem[]> {
  const config = options?.apiKey ? null : getOpenAIConfig();
  const apiKey = options?.apiKey ?? config?.apiKey;
  const model = options?.model ?? config?.model ?? "gpt-5.6-luna";
  if (!apiKey) {
    throw new ServerConfigurationError(
      "OPENAI_API_KEY가 설정되지 않아 AI 주문 정리를 사용할 수 없습니다.",
      "OPENAI_NOT_CONFIGURED",
    );
  }
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 500) throw new Error("주문 문장은 1~500자로 입력해 주세요.");

  const response = await (options?.fetchImpl ?? fetch)("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      store: false,
      reasoning: { effort: "none" },
      max_output_tokens: 1000,
      input: [
        {
          role: "system",
          content: "한국어 장보기 문장에서 식재료명, 양수 수량, 단위를 추출하세요. 단위는 g, kg, 개, 봉, 팩 중 하나만 사용하세요. 주문으로 해석할 품목이 없으면 items를 빈 배열로 반환하세요. 가격, 거리, 재고, 마트는 판단하지 마세요.",
        },
        { role: "user", content: trimmed },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "grocery_order_items",
          strict: true,
          schema: {
            type: "object",
            properties: {
              items: {
                type: "array",
                maxItems: 20,
                items: {
                  type: "object",
                  properties: {
                    productName: { type: "string", minLength: 1, maxLength: 60 },
                    quantity: { type: "number", exclusiveMinimum: 0 },
                    unit: { type: "string", enum: ["g", "kg", "개", "봉", "팩"] },
                  },
                  required: ["productName", "quantity", "unit"],
                  additionalProperties: false,
                },
              },
            },
            required: ["items"],
            additionalProperties: false,
          },
        },
      },
    }),
  });

  if (!response.ok) throw new Error(`OpenAI 주문 변환 요청에 실패했습니다 (${response.status}).`);
  const payload = await response.json() as OpenAiResponse;
  if (payload.status === "incomplete") {
    throw new Error(`OpenAI 응답이 완료되지 않았습니다${payload.incomplete_details?.reason ? `: ${payload.incomplete_details.reason}` : ""}.`);
  }
  const content = payload.output
    ?.find((item) => item.type === "message")
    ?.content
    ?.find((item) => item.type === "output_text" || item.type === "refusal");
  if (content?.type === "refusal") throw new Error("OpenAI가 주문 문장을 변환하지 못했습니다.");
  if (!content?.text) throw new Error("OpenAI 응답에서 구조화 결과를 찾지 못했습니다.");

  const parsed = JSON.parse(content.text) as { items?: Array<{ productName?: unknown; quantity?: unknown; unit?: unknown }> };
  if (!Array.isArray(parsed.items)) throw new Error("OpenAI 구조화 결과 형식이 올바르지 않습니다.");
  return parsed.items.map((item, index) => {
    const productName = typeof item.productName === "string" ? item.productName.trim() : "";
    const quantity = typeof item.quantity === "number" ? item.quantity : Number.NaN;
    const unit = item.unit as OrderUnit;
    if (!productName || !Number.isFinite(quantity) || quantity <= 0 || !allowedUnits.has(unit)) {
      throw new Error("OpenAI 구조화 결과에 유효하지 않은 품목이 있습니다.");
    }
    return { id: `ai-${crypto.randomUUID()}-${index}`, name: productName, quantity, unit };
  });
}
