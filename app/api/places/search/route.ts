import { NextResponse } from "next/server";
import { searchPlaces } from "@/src/server/place-provider";
import type { PlaceSearchRequest } from "@/src/lib/types";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { isPilotMode } from "@/src/server/runtime-config";
import { takeRateLimit } from "@/src/server/rate-limit";

export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response || !auth.session) return auth.response!;
  if (!takeRateLimit(`places:${auth.session.inviteId}`, 300, 60 * 60 * 1000)) return NextResponse.json({ error: "地点查询过于频繁，请稍后再试" }, { status: 429 });
  try {
    const body = await request.json() as PlaceSearchRequest;
    if (!body.city?.trim()) return NextResponse.json({ error: "city is required" }, { status: 400 });
    return NextResponse.json({ ...await searchPlaces(body), realOnly: isPilotMode() });
  } catch { return NextResponse.json({ error: "invalid place search request" }, { status: 400 }); }
}
