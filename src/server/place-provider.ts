import "server-only";
import { mockPlaces } from "@/src/lib/mock-places";
import type { GeoPoint, LocationResolveRequest, LocationResolveResponse, Place, PlaceCategory, PlaceSearchRequest, PlaceSearchResponse, TransportMode } from "@/src/lib/types";
import { isPilotMode } from "./runtime-config";

const AMAP_TYPES: Record<PlaceCategory, string> = { restaurant: "050000", cafe: "050500", cinema: "080601", park: "110100", museum: "140000", generic: "" };
const cache = new Map<string, PlaceSearchResponse>();

function providerMode() { return process.env.CHOICE_PLACE_PROVIDER === "amap" && process.env.AMAP_WEB_SERVICE_KEY ? "amap" : "mock"; }
function toNumber(value: unknown) {
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function text(value: unknown) { return typeof value === "string" && value.trim() ? value.trim() : null; }
function point(value: unknown): GeoPoint | null {
  if (typeof value !== "string") return null;
  const [lng, lat] = value.split(",").map(Number);
  return Number.isFinite(lng) && Number.isFinite(lat) ? { lng, lat } : null;
}

class AmapServiceError extends Error {
  constructor(message: string, readonly code: string | null = null) { super(message); }
}

const AMAP_ERROR_LABELS: Record<string, string> = {
  "10001": "Key 无效或已过期",
  "10002": "Key 没有该服务权限",
  "10003": "当天调用配额已用完",
  "10004": "请求过于频繁",
  "10005": "服务器出口 IP 不在白名单",
  "10007": "数字签名校验失败",
  "10009": "Key 平台类型不是 Web 服务",
  "10010": "当前出口 IP 调用受限",
};

function amapFailure(body: { info?: string; infocode?: string }) {
  const code = text(body.infocode);
  return new AmapServiceError(code && AMAP_ERROR_LABELS[code] ? AMAP_ERROR_LABELS[code] : text(body.info) ?? "高德服务返回异常", code);
}

function publicAmapFailure(error: unknown) {
  if (error instanceof AmapServiceError) return `${error.message}${error.code ? `（${error.code}）` : ""}`;
  return "高德服务暂时不可用";
}

async function amapJson<T extends { status?: string; info?: string; infocode?: string }>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(7000), cache: "no-store" });
  if (!response.ok) throw new AmapServiceError(`高德服务 HTTP ${response.status}`);
  const body = await response.json() as T;
  if (body.status !== "1") throw amapFailure(body);
  return body;
}

function normalizeAmapPlace(raw: Record<string, unknown>, category: PlaceCategory, fetchedAt: string, expiresAt: string): Place {
  const biz = raw.biz_ext && typeof raw.biz_ext === "object" ? raw.biz_ext as Record<string, unknown> : {};
  const photos = Array.isArray(raw.photos) ? raw.photos as Array<Record<string, unknown>> : [];
  const location = point(raw.location);
  return {
    provider: "amap", providerPlaceId: String(raw.id ?? ""), name: String(raw.name ?? "未知地点"),
    branchOrArea: String(raw.business_area || raw.adname || ""), category,
    address: typeof raw.address === "string" ? raw.address : null, location,
    distanceM: toNumber(raw.distance), travelTimeMin: null,
    priceText: biz.cost ? `参考人均 ¥${biz.cost}` : null, openStatus: biz.open_time ? String(biz.open_time) : null,
    rating: toNumber(biz.rating), reviewCount: null,
    imageUrl: typeof photos[0]?.url === "string" ? photos[0].url : null,
    sourceUrl: location ? `https://uri.amap.com/marker?position=${location.lng},${location.lat}&name=${encodeURIComponent(String(raw.name ?? "地点"))}` : null,
    actionUrl: location ? `https://uri.amap.com/navigation?to=${location.lng},${location.lat},${encodeURIComponent(String(raw.name ?? "地点"))}` : null,
    fetchedAt, expiresAt, fieldConfidence: { name: "high", address: raw.address ? "high" : "low", price: biz.cost ? "medium" : "low", openStatus: biz.open_time ? "medium" : "low" }, stale: false,
  };
}

async function amapSearch(request: PlaceSearchRequest): Promise<PlaceSearchResponse> {
  const key = process.env.AMAP_WEB_SERVICE_KEY!;
  const category = request.category ?? "generic";
  const params = new URLSearchParams({ key, output: "JSON", extensions: "all", offset: String(Math.min(request.limit ?? 6, 20)), types: AMAP_TYPES[category] });
  let endpoint = "https://restapi.amap.com/v3/place/text";
  if (request.origin) {
    endpoint = "https://restapi.amap.com/v3/place/around";
    params.set("location", `${request.origin.lng},${request.origin.lat}`);
    params.set("radius", String(Math.min(request.radiusM ?? 5000, 50000)));
    params.set("sortrule", "distance");
  } else {
    params.set("city", request.adcode || request.city);
    params.set("citylimit", "true");
  }
  if (request.query?.trim()) params.set("keywords", request.query.trim());
  const body = await amapJson<{ status?: string; info?: string; infocode?: string; pois?: Array<Record<string, unknown>> }>(`${endpoint}?${params}`);
  const fetchedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
  return { places: (body.pois ?? []).map((item) => normalizeAmapPlace(item, category, fetchedAt, expiresAt)), provider: "amap", fetchedAt, expiresAt, stale: false, degradationReason: null };
}

export async function searchPlaces(request: PlaceSearchRequest): Promise<PlaceSearchResponse> {
  const key = JSON.stringify(request);
  const hit = cache.get(key);
  if (hit && Date.parse(hit.expiresAt) > Date.now()) return hit;
  if (providerMode() === "amap") {
    try {
      const result = await amapSearch(request);
      if (result.places.length) { cache.set(key, result); return result; }
      if (isPilotMode()) { const empty = emptyAmapResponse("高德没有返回满足条件的真实地点，未使用演示商户"); cache.set(key, empty); return empty; }
      const fallback = mockResponse(request, "高德没有返回可靠地点，已切换为演示数据"); cache.set(key, fallback); return fallback;
    } catch (error) {
      if (isPilotMode()) { const empty = emptyAmapResponse(`${publicAmapFailure(error)}，未使用演示商户`); cache.set(key, empty); return empty; }
      const fallback = mockResponse(request, `${publicAmapFailure(error)}，已切换为演示数据`); cache.set(key, fallback); return fallback;
    }
  }
  if (isPilotMode()) return emptyAmapResponse("高德服务未正确配置，未使用演示商户");
  const result = mockResponse(request, process.env.CHOICE_PLACE_PROVIDER === "amap" ? "未配置高德服务端密钥，当前使用演示数据" : "当前为 Mock 演示模式");
  cache.set(key, result); return result;
}

function emptyAmapResponse(degradationReason: string): PlaceSearchResponse {
  const fetchedAt = new Date().toISOString();
  return { places: [], provider: "amap", fetchedAt, expiresAt: new Date(Date.now() + 60_000).toISOString(), stale: false, degradationReason };
}

function mockResponse(request: PlaceSearchRequest, degradationReason: string): PlaceSearchResponse {
  const fetchedAt = new Date().toISOString();
  return { places: mockPlaces(request), provider: "mock", fetchedAt, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), stale: false, degradationReason };
}

export async function getPlace(provider: string, id: string, city = "上海") {
  if (provider !== "amap" || providerMode() !== "amap") return isPilotMode() ? null : mockPlaces({ city, query: id, limit: 1 })[0] ?? null;
  const params = new URLSearchParams({ key: process.env.AMAP_WEB_SERVICE_KEY!, id, extensions: "all" });
  const body = await amapJson<{ status?: string; info?: string; infocode?: string; pois?: Array<Record<string, unknown>> }>(`https://restapi.amap.com/v3/place/detail?${params}`);
  const fetchedAt = new Date().toISOString();
  return body.status === "1" && body.pois?.[0] ? normalizeAmapPlace(body.pois[0], "generic", fetchedAt, new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString()) : null;
}

export async function estimateRoute(origin: GeoPoint, destination: GeoPoint, mode: TransportMode, city: string) {
  if (providerMode() !== "amap") {
    const straightM = Math.round(Math.hypot(origin.lng - destination.lng, origin.lat - destination.lat) * 90000);
    return { distanceM: straightM, durationMin: Math.max(4, Math.round(straightM / (mode === "walk" ? 75 : mode === "bike" ? 220 : 420))), provider: "mock" as const };
  }
  const path = mode === "walk" ? "walking" : mode === "bike" ? "bicycling" : mode === "transit" ? "transit/integrated" : "driving";
  const params = new URLSearchParams({ key: process.env.AMAP_WEB_SERVICE_KEY!, origin: `${origin.lng},${origin.lat}`, destination: `${destination.lng},${destination.lat}`, output: "JSON" });
  if (mode === "transit") params.set("city", city);
  if (mode === "bike") {
    const response = await fetch(`https://restapi.amap.com/v4/direction/bicycling?${params}`, { signal: AbortSignal.timeout(7000), cache: "no-store" });
    if (!response.ok) throw new AmapServiceError(`高德服务 HTTP ${response.status}`);
    const body = await response.json() as { errcode?: number; errmsg?: string; data?: Record<string, unknown> };
    if (body.errcode !== 0) throw new AmapServiceError(text(body.errmsg) ?? "高德骑行路线返回异常");
    const paths = body.data && Array.isArray(body.data.paths) ? body.data.paths as Array<Record<string, unknown>> : [];
    const first = paths[0];
    return { distanceM: toNumber(first?.distance), durationMin: first?.duration ? Math.ceil(Number(first.duration) / 60) : null, provider: "amap" as const };
  }
  const body = await amapJson<Record<string, unknown> & { status?: string; info?: string; infocode?: string }>(`https://restapi.amap.com/v3/direction/${path}?${params}`);
  const route = body.route as Record<string, unknown> | undefined;
  const paths = route && Array.isArray(route.paths) ? route.paths as Array<Record<string, unknown>> : [];
  const transit = route && Array.isArray(route.transits) ? route.transits as Array<Record<string, unknown>> : [];
  const first = paths[0] ?? transit[0];
  return { distanceM: toNumber(first?.distance), durationMin: first?.duration ? Math.ceil(Number(first.duration) / 60) : null, provider: "amap" as const };
}

export async function resolveLocation(request: LocationResolveRequest): Promise<LocationResolveResponse> {
  const accuracyM = Number.isFinite(request.accuracyM) && Number(request.accuracyM) >= 0 ? Math.round(Number(request.accuracyM)) : null;
  if (providerMode() !== "amap") {
    const missingKey = process.env.CHOICE_PLACE_PROVIDER === "amap";
    return {
      point: request.origin,
      label: "本次定位点",
      formattedAddress: null,
      city: request.city || null,
      district: null,
      adcode: null,
      accuracyM,
      provider: "mock",
      coordinateSystem: "wgs84",
      degraded: missingKey,
      degradationReason: missingKey ? "未配置高德 Web 服务 Key，坐标尚未校准且地址未解析" : "当前为 Mock 演示模式，坐标未发送给高德",
    };
  }

  const key = process.env.AMAP_WEB_SERVICE_KEY!;
  const convertParams = new URLSearchParams({
    key,
    locations: `${request.origin.lng.toFixed(6)},${request.origin.lat.toFixed(6)}`,
    coordsys: "gps",
    output: "JSON",
  });
  const converted = await amapJson<{ status?: string; info?: string; infocode?: string; locations?: string }>(`https://restapi.amap.com/v3/assistant/coordinate/convert?${convertParams}`);
  const convertedPoint = point(converted.locations);
  if (!convertedPoint) throw new AmapServiceError("高德没有返回有效的校准坐标");

  const regeoParams = new URLSearchParams({ key, location: `${convertedPoint.lng},${convertedPoint.lat}`, extensions: "base", radius: "500", output: "JSON" });
  const regeo = await amapJson<{ status?: string; info?: string; infocode?: string; regeocode?: Record<string, unknown> }>(`https://restapi.amap.com/v3/geocode/regeo?${regeoParams}`);
  const address = regeo.regeocode ?? {};
  const component = address.addressComponent && typeof address.addressComponent === "object" ? address.addressComponent as Record<string, unknown> : {};
  const formattedAddress = text(address.formatted_address);
  const district = text(component.district);
  const city = text(component.city) ?? text(component.province) ?? (request.city || null);
  const adcode = text(component.adcode);
  const label = formattedAddress ?? ([city, district].filter(Boolean).join("") || "本次定位点");
  return {
    point: convertedPoint,
    label,
    formattedAddress,
    city,
    district,
    adcode,
    accuracyM,
    provider: "amap",
    coordinateSystem: "gcj02",
    degraded: false,
    degradationReason: null,
  };
}

export function providerErrorMessage(error: unknown) { return publicAmapFailure(error); }

export function health() {
  const provider = providerMode();
  return {
    ok: true,
    provider,
    configured: Boolean(process.env.AMAP_WEB_SERVICE_KEY),
    requestedProvider: process.env.CHOICE_PLACE_PROVIDER === "amap" ? "amap" : "mock",
    capabilities: { poiSearch: provider === "amap", routeEstimate: provider === "amap", staticMap: provider === "amap", coordinateConversion: provider === "amap", reverseGeocoding: provider === "amap" },
    cacheEntries: cache.size,
  };
}
