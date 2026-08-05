import { noStoreJson } from "../../../lib/api-response.ts";
import { getPublicServerStatus } from "../../../lib/server-config.ts";

export async function GET() {
  return noStoreJson(getPublicServerStatus());
}
