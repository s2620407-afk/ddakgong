export type ServerConfig = {
  supabaseUrl: string;
  supabaseServerKey: string;
  userIdHashSecret: string;
  openAiApiKey: string | null;
  openAiModel: string;
};

export class ServerConfigurationError extends Error {
  code: string;

  constructor(message: string, code = "SERVER_NOT_CONFIGURED") {
    super(message);
    this.name = "ServerConfigurationError";
    this.code = code;
  }
}

export function getServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const supabaseUrl = env.SUPABASE_URL?.trim() ?? "";
  const supabaseServerKey = env.SUPABASE_SECRET_KEY?.trim()
    || env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    || "";
  const userIdHashSecret = env.USER_ID_HASH_SECRET?.trim() ?? "";

  if (!supabaseUrl || !supabaseServerKey || !userIdHashSecret) {
    throw new ServerConfigurationError(
      "Supabase 서버 설정이 필요합니다. SUPABASE_URL, SUPABASE_SECRET_KEY(또는 SUPABASE_SERVICE_ROLE_KEY), USER_ID_HASH_SECRET을 확인해 주세요.",
      "DATABASE_NOT_CONFIGURED",
    );
  }
  if (!/^https:\/\//.test(supabaseUrl)) {
    throw new ServerConfigurationError("SUPABASE_URL은 https 주소여야 합니다.", "DATABASE_NOT_CONFIGURED");
  }
  if (userIdHashSecret.length < 32) {
    throw new ServerConfigurationError("USER_ID_HASH_SECRET은 32자 이상이어야 합니다.", "DATABASE_NOT_CONFIGURED");
  }

  return {
    supabaseUrl: supabaseUrl.replace(/\/$/, ""),
    supabaseServerKey,
    userIdHashSecret,
    openAiApiKey: env.OPENAI_API_KEY?.trim() || null,
    openAiModel: env.OPENAI_MODEL?.trim() || "gpt-5.6-luna",
  };
}

export function getOpenAIConfig(env: NodeJS.ProcessEnv = process.env) {
  const apiKey = env.OPENAI_API_KEY?.trim() || null;
  if (!apiKey) {
    throw new ServerConfigurationError(
      "OPENAI_API_KEY가 설정되지 않아 AI 주문 정리를 사용할 수 없습니다.",
      "OPENAI_NOT_CONFIGURED",
    );
  }
  return { apiKey, model: env.OPENAI_MODEL?.trim() || "gpt-5.6-luna" };
}

export function getPublicServerStatus(env: NodeJS.ProcessEnv = process.env) {
  const databaseConfigured = Boolean(
    env.SUPABASE_URL?.trim()
    && (env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim())
    && (env.USER_ID_HASH_SECRET?.trim()?.length ?? 0) >= 32,
  );
  return {
    databaseConfigured,
    aiConfigured: Boolean(env.OPENAI_API_KEY?.trim()),
    dataMode: databaseConfigured ? "database" as const : "unconfigured" as const,
    mapMode: "coordinate" as const,
  };
}
