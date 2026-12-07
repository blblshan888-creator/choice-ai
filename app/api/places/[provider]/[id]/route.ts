import { NextResponse } from "next/server";
import { getPlace } from "@/src/server/place-provider";
import { requireDecisionAccess } from "@/src/server/route-auth";
export async function GET(request: Request, context: { params: Promise<{ provider: string; id: string }> }) {
  const auth = requireDecisionAccess(request); if (auth.response) return auth.response;
  const { provider, id } = await context.params;
  const city = new URL(request.url).searchParams.get("city") ?? "上海";
  const place = await getPlace(provider, id, city);
  return place ? NextResponse.json(place) : NextResponse.json({ error: "place not found" }, { status: 404 });
}
