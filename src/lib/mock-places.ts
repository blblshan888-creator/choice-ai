import type { GeoPoint, Place, PlaceCategory, PlaceSearchRequest } from "./types";

const CITY_CENTERS: Record<string, GeoPoint> = {
  上海: { lng: 121.4737, lat: 31.2304 }, 北京: { lng: 116.4074, lat: 39.9042 },
  广州: { lng: 113.2644, lat: 23.1291 }, 深圳: { lng: 114.0579, lat: 22.5431 },
  杭州: { lng: 120.1551, lat: 30.2741 }, 成都: { lng: 104.0665, lat: 30.5723 },
};

const TEMPLATES: Record<PlaceCategory, string[]> = {
  restaurant: ["演示·邻里小馆", "演示·轻食厨房", "演示·城市餐桌"],
  cafe: ["演示·转角咖啡", "演示·安静茶室", "演示·河畔咖啡"],
  cinema: ["演示·城市影厅", "演示·社区影院", "演示·艺术影厅"],
  park: ["演示·滨水公园", "演示·城市绿地", "演示·慢行花园"],
  museum: ["演示·当代展馆", "演示·城市博物馆", "演示·小型画廊"],
  generic: ["演示·社区活动空间", "演示·城市会客厅", "演示·周末空间"],
};

export function mockPlaces(request: PlaceSearchRequest): Place[] {
  const center = request.origin ?? CITY_CENTERS[request.city] ?? null;
  const category = request.category ?? "generic";
  const fetchedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  return TEMPLATES[category].slice(0, request.limit ?? 3).map((name, index) => ({
    provider: "mock", providerPlaceId: `${request.city}-${category}-${index + 1}`,
    name: request.query?.trim() ? `演示·${request.query.trim()} ${index + 1}` : name,
    branchOrArea: request.city ? `${request.city}演示区域` : "演示区域", category,
    address: `${request.city || "当前城市"} · 仅用于功能演示，非真实商户`,
    location: center ? { lng: center.lng + index * 0.003, lat: center.lat + index * 0.002 } : null,
    distanceM: request.origin ? 650 + index * 720 : null,
    travelTimeMin: request.origin ? 9 + index * 8 : null,
    priceText: category === "park" ? "免费信息待核实" : index === 0 ? "人均信息待核实" : null,
    openStatus: null, rating: null, reviewCount: null, imageUrl: null, sourceUrl: null, actionUrl: null,
    fetchedAt, expiresAt, fieldConfidence: { name: "high", address: "low", distance: request.origin ? "medium" : "low" }, stale: false,
  }));
}

