import { NextResponse } from "next/server";
import { estimateRoute, providerErrorMessage } from "@/src/server/place-provider";
import type { GeoPoint, TransportMode } from "@/src/lib/types";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { takeRateLimit } from "@/src/server/rate-limit";
export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response || !auth.session) return auth.response!;
  if (!takeRateLimit(`routes:${auth.session.inviteId}`, 300, 60 * 60 * 1000)) return NextResponse.json({ error: "路线查询过于频繁，请稍后再试" }, { status: 429 });
  try {
    const body = await request.json() as { origin: GeoPoint; destination: GeoPoint; mode: TransportMode; city: string };
    if (!body.origin || !body.destination) return NextResponse.json({ error: "origin and destination are required" }, { status: 400 });
    return NextResponse.json(await estimateRoute(body.origin, body.destination, body.mode ?? "walk", body.city ?? ""));
  } catch (error) { return NextResponse.json({ error: providerErrorMessage(error) }, { status: 502 }); }
}
