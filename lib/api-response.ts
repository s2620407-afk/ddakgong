import { ServerConfigurationError } from "./server-config.ts";
import { SupabaseRequestError } from "./supabase-rest.ts";

export function noStoreJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "no-store");
  return Response.json(body, { ...init, headers });
}

export function apiErrorResponse(error: unknown) {
  if (error instanceof ServerConfigurationError) {
    return noStoreJson({ error: error.message, code: error.code }, { status: 503 });
  }
  if (error instanceof SupabaseRequestError) {
    return noStoreJson({ error: error.message, code: "DATABASE_REQUEST_FAILED" }, { status: 502 });
  }
  const message = error instanceof Error ? error.message : "요청을 처리하지 못했습니다.";
  const status = /찾지 못|올바르지|입력|필요|지원하지|이미 시작/.test(message) ? 400 : 500;
  return noStoreJson({ error: message, code: status === 400 ? "INVALID_REQUEST" : "SERVER_ERROR" }, { status });
}
