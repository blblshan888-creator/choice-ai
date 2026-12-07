import { afterEach, describe, expect, it, vi } from "vitest";
import { anchorRecommendations, categoryForPlan, selectAreaAnchor } from "@/src/lib/place-client";
import { getRecommendations } from "@/src/lib/recommendation";
import { createEmptyState } from "@/src/lib/storage";
import type { DecisionInput, LeisurePlan, Place, PlaceCategory, RecommendationItem, RecommendationResult } from "@/src/lib/types";

function input(): DecisionInput {
  return {
    timePreset: "two-three-hours", mode: "narrow", mood: "relax", city: "上海", region: "虹口",
    companion: "partner", indoorOutdoor: "any", desiredActivity: "咖啡", freeText: "",
    parsed: { desiredTags: [], excludedTags: [], labels: [] }, locationScope: "city",
  };
}

function plan(id: string, category: PlaceCategory = "cafe"): LeisurePlan {
  const component = category === "park" ? "公园散步" : category === "museum" ? "展览" : category === "cinema" ? "电影" : category === "restaurant" ? "餐饮" : "咖啡";
  return {
    id, name: `${component}方案 ${id}`, source: "seed", durationMin: 60, durationMax: 120, budgetMin: 20, budgetMax: 100,
    intensity: "low", companions: ["partner"], indoorOutdoor: "indoor", moodTags: ["relax"], novelty: "novel",
    mobilityCost: "low", cityDependency: "strong", components: [component], constraints: [], description: "测试方案", category,
  };
}

function item(id: string, category: PlaceCategory = "cafe"): RecommendationItem {
  return { plan: plan(id, category), score: 80, reasons: ["符合条件"], sourceLabel: "待锚定", differenceLabel: id };
}

function result(categories: PlaceCategory[] = ["cafe", "cafe", "cafe"]): RecommendationResult {
  const items = categories.map((category, index) => item(String(index + 1), category));
  return { main: items[0], alternatives: items.slice(1), conflicts: [], relaxSuggestions: [], source: "generic" };
}

function place(id: string, name: string, address: string, index: number): Place {
  return {
    provider: "amap", providerPlaceId: id, name, branchOrArea: "虹口", category: "cafe", address,
    location: { lng: 121.49 + index * 0.001, lat: 31.26 + index * 0.001 }, distanceM: 500 + index * 100,
    travelTimeMin: 8 + index, priceText: "人均 ¥38", openStatus: "08:00–21:30", rating: null, reviewCount: null,
    imageUrl: null, sourceUrl: `https://example.com/${id}`, actionUrl: null, fetchedAt: "2026-08-04T05:00:00.000Z",
    expiresAt: "2026-08-05T05:00:00.000Z", fieldConfidence: { name: "high", address: "high" }, stale: false,
  };
}

function response(places: Place[]) {
  return { ok: true, json: async () => ({ provider: "amap", places, fetchedAt: "2026-08-04T05:00:00.000Z", expiresAt: "2026-08-05T05:00:00.000Z", degradationReason: null }) };
}

afterEach(() => vi.unstubAllGlobals());

describe("place anchoring deduplication", () => {
  it("selects the matching fuzzy landmark instead of accepting the provider's first result", () => {
    const unrelated = place("unrelated", "滨江咖啡店", "上海市浦东新区滨江大道", 0);
    const match = place("match", "徐汇滨江绿地", "上海市徐汇区龙腾大道", 1);
    expect(selectAreaAnchor("徐汇滨江绿地", [unrelated, match])?.providerPlaceId).toBe("match");
    expect(selectAreaAnchor("徐汇滨江绿地", [unrelated])).toBeNull();
  });

  it("shares one search pool and assigns a different POI to every recommendation", async () => {
    const places = [
      place("grid-1", "Grid Coffee(瑞虹太阳宫店)", "上海市虹口区瑞虹路181号", 0),
      place("grid-copy", "Grid Coffee（瑞虹太阳宫店）", "上海市虹口区瑞虹路181号", 0),
      place("coffee-2", "日常咖啡", "上海市虹口区临平路100号", 1),
      place("coffee-3", "河畔咖啡", "上海市虹口区天宝路88号", 2),
    ];
    const fetchMock = vi.fn().mockResolvedValue(response(places));
    vi.stubGlobal("fetch", fetchMock);

    const anchored = await anchorRecommendations(result(), input(), createEmptyState());
    const selected = [anchored.result.main, ...anchored.result.alternatives].map((entry) => entry?.place?.providerPlaceId);

    expect(selected).toEqual(["grid-1", "coffee-2", "coffee-3"]);
    expect(new Set(selected).size).toBe(3);
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/places/search")).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/assistant/explain")).toHaveLength(3);
    expect(anchored.cacheEntries).toHaveLength(1);
    expect(anchored.cacheEntries[0].places.map((entry) => entry.providerPlaceId)).toEqual(["grid-1", "coffee-2", "coffee-3"]);
  });

  it("never repeats a POI when the provider has no distinct alternative", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([
      place("only-one", "唯一可用咖啡馆", "上海市虹口区唯一地址1号", 0),
    ])));

    const anchored = await anchorRecommendations(result(), input(), createEmptyState());

    expect(anchored.result.main?.place?.providerPlaceId).toBe("only-one");
    expect(anchored.result.alternatives.every((entry) => entry.place === null)).toBe(true);
    expect(anchored.result.alternatives.every((entry) => entry.sourceLabel === "未找到不同地点 · 未重复展示")).toBe(true);
    expect(anchored.result.degradationReason).toContain("已省略重复商户");
  });

  it("resolves a manually entered landmark before searching nearby places", async () => {
    const areaInput = {
      ...input(),
      mood: "active" as const,
      desiredActivity: "",
      region: "徐汇滨江绿地",
      locationLabel: "徐汇滨江绿地",
      locationScope: "area" as const,
      maxTravelMinutes: 30,
      transportMode: "walk" as const,
    };
    const anchor = place("anchor", "徐汇滨江绿地", "上海市徐汇区龙腾大道", 0);
    anchor.category = "generic";
    anchor.location = { lng: 121.463, lat: 31.174 };
    const nearby = place("park-nearby", "徐汇滨江体育公园", "上海市徐汇区龙腾大道", 1);
    nearby.category = "park";

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/places/search") {
        const body = JSON.parse(String(init?.body));
        if (body.query === "徐汇滨江绿地") return response([anchor]);
        return response([nearby]);
      }
      if (url === "/api/routes/estimate") return { ok: true, json: async () => ({ distanceM: 850, durationMin: 12 }) };
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const anchored = await anchorRecommendations(result(["park"]), areaInput, createEmptyState());
    const searchBodies = fetchMock.mock.calls
      .filter(([url]) => url === "/api/places/search")
      .map(([, init]) => JSON.parse(String(init?.body)));

    expect(searchBodies[0]).toMatchObject({ city: "上海", query: "徐汇滨江绿地", category: "generic" });
    expect(searchBodies[1]).toMatchObject({ category: "park", origin: anchor.location });
    expect(anchored.result.main?.place?.providerPlaceId).toBe("park-nearby");
    expect(anchored.result.degradationReason ?? "").not.toContain("未提供精确坐标");
  });

  it("does not fall back to a city-wide POI search when a landmark cannot be resolved", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/places/search") return response([]);
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const anchored = await anchorRecommendations(
      result(["park"]),
      { ...input(), desiredActivity: "", region: "无法识别的地点", locationLabel: "无法识别的地点", locationScope: "area" },
      createEmptyState(),
    );
    const placeSearchCalls = fetchMock.mock.calls.filter(([url]) => url === "/api/places/search");

    expect(placeSearchCalls).toHaveLength(1);
    expect(anchored.result.main?.place).toBeNull();
    expect(anchored.result.main?.sourceLabel).toContain("地点未解析");
    expect(anchored.result.degradationReason).toContain("已停止全城随机搜索");
  });

  it("rejects a place beyond the confirmed travel-time limit", async () => {
    const places = [
      place("far", "远处公园", "上海市浦东新区远处路1号", 0),
      place("near", "附近公园", "上海市徐汇区近处路1号", 1),
    ];
    places.forEach((entry) => { entry.category = "park"; entry.travelTimeMin = null; });
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/places/search") return response(places);
      if (url === "/api/routes/estimate") {
        const body = JSON.parse(String(init?.body));
        return { ok: true, json: async () => body.destination.lng === places[0].location?.lng
          ? { distanceM: 9000, durationMin: 55 }
          : { distanceM: 1200, durationMin: 18 } };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const anchored = await anchorRecommendations(
      result(["park"]),
      { ...input(), origin: { lng: 121.46, lat: 31.17 }, locationScope: "current", maxTravelMinutes: 30 },
      createEmptyState(),
    );

    expect(anchored.result.main?.place?.providerPlaceId).toBe("near");
    expect(anchored.result.main?.place?.travelTimeMin).toBe(18);
  });
});

describe("active intent grounding", () => {
  it("does not let a saved cafe outrank active plans when the user wants to move", () => {
    const state = createEmptyState();
    state.candidates.push({
      id: "saved-cafe", name: "收藏咖啡馆", type: "咖啡馆", city: "上海", region: "徐汇",
      budgetMax: 80, durationMin: 60, durationMax: 120, intensity: "low", companions: ["partner"],
      mobilityCost: "low", repeatable: false, detailsConfirmedAt: "2026-09-01", status: "want",
      notes: "安静坐着", moodTags: ["relax"], indoorOutdoor: "indoor", createdAt: "", updatedAt: "",
    });

    const recommendation = getRecommendations({
      ...input(), mood: "active", timePreset: "weekend-half-day", companion: "partner", budgetMax: 300,
    }, state);

    expect(recommendation.main?.plan.moodTags).toContain("active");
    expect(recommendation.main?.plan.name).not.toContain("咖啡馆");
    recommendation.alternatives.forEach((item) => expect(item.plan.moodTags).toContain("active"));
  });

  it("grounds movement-first weekend plans as parks or activity searches, not cafes or restaurants", () => {
    const state = createEmptyState();
    const recommendation = getRecommendations({
      ...input(), mood: "active", timePreset: "weekend-half-day", companion: "partner", budgetMax: 300,
    }, state);
    const categories = [recommendation.main, ...recommendation.alternatives]
      .filter(Boolean)
      .map((item) => categoryForPlan(item!.plan));

    expect(categories).not.toContain("cafe");
    expect(categories).not.toContain("restaurant");
  });
});
