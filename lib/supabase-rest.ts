import { getServerConfig, type ServerConfig } from "./server-config.ts";

export class SupabaseRequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "SupabaseRequestError";
    this.status = status;
  }
}

export type SupabaseRestClient = {
  select<T>(table: string, query?: Record<string, string>): Promise<T>;
  rpc<T>(functionName: string, body: Record<string, unknown>): Promise<T>;
};

export function createSupabaseRestClient(options?: {
  config?: ServerConfig;
  fetchImpl?: typeof fetch;
}): SupabaseRestClient {
  const config = options?.config ?? getServerConfig();
  const fetchImpl = options?.fetchImpl ?? fetch;

  async function request<T>(path: string, init?: RequestInit) {
    const authorizationHeaders = config.supabaseServerKey.startsWith("sb_secret_")
      ? {}
      : { Authorization: `Bearer ${config.supabaseServerKey}` };
    const response = await fetchImpl(`${config.supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: config.supabaseServerKey,
        ...authorizationHeaders,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { message?: string } | null;
      throw new SupabaseRequestError(
        response.status,
        `Supabase 요청에 실패했습니다 (${response.status})${payload?.message ? `: ${payload.message}` : ""}`,
      );
    }
    if (response.status === 204) return null as T;
    return response.json() as Promise<T>;
  }

  return {
    select<T>(table: string, query: Record<string, string> = {}) {
      const params = new URLSearchParams(query);
      const suffix = params.size ? `?${params.toString()}` : "";
      return request<T>(`${table}${suffix}`, { method: "GET", cache: "no-store" });
    },
    rpc<T>(functionName: string, body: Record<string, unknown>) {
      return request<T>(`rpc/${functionName}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { Prefer: "return=representation" },
      });
    },
  };
}

export async function hashAnonymousId(anonymousId: string, secret: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(anonymousId)) {
    throw new Error("익명 사용자 식별값 형식이 올바르지 않습니다.");
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(anonymousId));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
