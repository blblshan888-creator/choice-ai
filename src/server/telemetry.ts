import "server-only";
import { createHmac } from "node:crypto";

export function anonymizeSession(sessionId: string) {
  const secret = process.env.TELEMETRY_HMAC_SECRET ?? "local-development-telemetry-secret";
  return createHmac("sha256", secret).update(sessionId).digest("hex").slice(0, 24);
}

export function structuredLog(type: "choice_telemetry" | "choice_feedback", payload: Record<string, unknown>) {
  console.info(JSON.stringify({ type, version: "1.0.1-pilot", recordedAt: new Date().toISOString(), ...payload }));
}
