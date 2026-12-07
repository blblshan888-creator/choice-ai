import { NextResponse } from "next/server";
import { health } from "@/src/server/place-provider";
import type { ServiceHealth } from "@/src/lib/types";
import { isMaintenanceMode, isPilotMode, pilotConfigurationErrors } from "@/src/server/runtime-config";

export function GET() {
  const place = health(), errors = pilotConfigurationErrors();
  const body: ServiceHealth = {
    ok: errors.length === 0,
    version: "1.0.1-pilot",
    environment: isPilotMode() ? "pilot" : process.env.NODE_ENV === "production" ? "production" : "development",
    maintenance: isMaintenanceMode(),
    services: {
      amap: place.provider === "amap" && place.configured,
      qwen: Boolean(process.env.DASHSCOPE_API_KEY),
      telemetry: Boolean(process.env.TELEMETRY_HMAC_SECRET) || !isPilotMode(),
      inviteAccess: !isPilotMode() || errors.every((item) => !item.includes("PILOT_INVITE_CODES") && !item.includes("PILOT_SESSION_SECRET")),
    },
  };
  return NextResponse.json(body, { status: body.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
