import { NextResponse } from "next/server";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { isPilotMode } from "@/src/server/runtime-config";

function fallbackSvg(label: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="100%" height="100%" fill="#e7f3f0"/><path d="M0 70L640 300M0 260L640 40M130 0V360M480 0V360" stroke="#c5ddd8" stroke-width="18"/><circle cx="320" cy="180" r="18" fill="#ff7a66"/><circle cx="320" cy="180" r="7" fill="white"/><text x="320" y="330" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#52666a">${label.replace(/[<>&]/g, "")}</text></svg>`;
}

export async function GET(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response) return auth.response;
  const url = new URL(request.url);
  const center = url.searchParams.get("center") ?? "121.4737,31.2304";
  const zoom = url.searchParams.get("zoom") ?? "13";
  const key = process.env.AMAP_WEB_SERVICE_KEY;
  if (process.env.CHOICE_PLACE_PROVIDER === "amap" && key) {
    const params = new URLSearchParams({ key, location: center, zoom, size: "640*360", scale: "2", markers: `mid,,A:${center}` });
    try {
      const response = await fetch(`https://restapi.amap.com/v3/staticmap?${params}`, { signal: AbortSignal.timeout(7000), cache: "no-store" });
      const contentType = response.headers.get("content-type") ?? "";
      if (response.ok && contentType.startsWith("image/")) return new NextResponse(await response.arrayBuffer(), { headers: { "content-type": contentType, "cache-control": "private, max-age=300" } });
    } catch { /* fall through to honest mock map */ }
  }
  return new NextResponse(fallbackSvg(isPilotMode() ? "地图服务暂不可用 · 请直接输入商圈" : "演示地图 · 点击可更新选点"), { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "no-store" } });
}
