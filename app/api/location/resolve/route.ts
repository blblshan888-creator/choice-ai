import { NextResponse } from "next/server";
import { providerErrorMessage, resolveLocation } from "@/src/server/place-provider";
import type { LocationResolveRequest } from "@/src/lib/types";
import { requireDecisionAccess } from "@/src/server/route-auth";

function validPoint(point: LocationResolveRequest["origin"] | undefined) {
  return Boolean(point && Number.isFinite(point.lat) && Number.isFinite(point.lng) && point.lat >= -90 && point.lat <= 90 && point.lng >= -180 && point.lng <= 180);
}

export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response) return auth.response;
  try {
    const body = await request.json() as LocationResolveRequest;
    if (!body.city?.trim() || !validPoint(body.origin)) return NextResponse.json({ error: "city and a valid origin are required" }, { status: 400 });
    return NextResponse.json(await resolveLocation({ ...body, city: body.city.trim() }));
  } catch (error) {
    return NextResponse.json({ error: `定位坐标校准失败：${providerErrorMessage(error)}` }, { status: 502 });
  }
}
