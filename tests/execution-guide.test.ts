import { afterEach, describe, expect, it, vi } from "vitest";
import { buildExecutionGuide, enrichHomeGuide, executionUnitsForPlan, groundExecutionGuides, knownPrice, requiresExecutionGuide } from "@/src/lib/execution-guide";
import { createEmptyState } from "@/src/lib/storage";
import { SEED_PLANS } from "@/src/lib/seed-plans";
import type { DecisionInput, LeisurePlan, Place, RecommendationItem, RecommendationResult } from "@/src/lib/types";

const input: DecisionInput = { timePreset: "two-three-hours", mode: "direct", mood: "treat", city: "上海", region: "静安寺商圈", companion: "colleagues", budgetMax: 300, indoorOutdoor: "any", desiredActivity: "", freeText: "想吃点好的", parsed: { desiredTags: [], excludedTags: [], labels: [] }, locationScope: "area", locationLabel: "静安寺商圈", origin: { lng: 121.4458, lat: 31.2232 }, transportMode: "walk", maxTravelMinutes: 30 };

function seed(id: string) { return SEED_PLANS.find((item) => item.id === id)!; }
function item(plan: LeisurePlan): RecommendationItem { return { plan, score: 90, reasons: ["符合同行和时间条件"], sourceLabel: "待生成指引" }; }
function place(id: string, name: string, price: string | null, offset = 0): Place { return { provider: "amap", providerPlaceId: id, name, branchOrArea: "静安", category: "generic", address: `上海市静安区测试路${offset + 1}号`, location: { lng: 121.446 + offset * .001, lat: 31.223 + offset * .001 }, distanceM: null, travelTimeMin: null, priceText: price, openStatus: "18:00-02:00", rating: null, reviewCount: null, imageUrl: null, sourceUrl: `https://example.com/${id}`, actionUrl: `https://example.com/nav/${id}`, fetchedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString(), fieldConfidence: { name: "high", address: "high" }, stale: false }; }
function searchResponse(places: Place[]) { return { ok: true, json: async () => ({ provider: "amap", places, fetchedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString(), degradationReason: null }) }; }

afterEach(() => vi.restoreAllMocks());

describe("execution unit mapping", () => {
  it("maps a bar plan to 清吧 instead of cafe and merges chat into the same stop", () => {
    expect(executionUnitsForPlan(seed("afterwork_014"))).toEqual([{ kind: "place", label: "清吧", query: "清吧", category: "generic" }]);
  });

  it("maps community dinner to a restaurant search and keeps explicit candidates single-layer", () => {
    expect(executionUnitsForPlan(seed("afterwork_015"))[0]).toMatchObject({ kind: "place", query: "家常菜", category: "restaurant" });
    expect(requiresExecutionGuide(item({ ...seed("afterwork_015"), source: "personal" }), "direct")).toBe(false);
    expect(requiresExecutionGuide(item(seed("afterwork_015")), "compare")).toBe(false);
  });

  it("parses only known numeric place prices", () => {
    expect(knownPrice(place("a", "A", "参考人均 ¥102.00"))).toBe(102);
    expect(knownPrice(place("range", "区间价格", "¥80–220 / 人"))).toBe(220);
    expect(knownPrice(place("b", "B", null))).toBeNull();
  });

  it("maps distinct dining and route activities without inventing a home guide", () => {
    expect(executionUnitsForPlan(seed("weekend_005"))[0]).toMatchObject({ query: "早午餐" });
    expect(executionUnitsForPlan(seed("afterwork_016"))[0]).toMatchObject({ query: "骑行绿道" });
    expect(executionUnitsForPlan(seed("weekend_006"))[0]).toMatchObject({ query: "徒步路线" });
    expect(executionUnitsForPlan({ ...seed("afterwork_015"), source: "admin", name: "未知活动", components: ["未知活动"] })).toEqual([]);
  });
});

describe("execution guide preflight", () => {
  it("filters an over-budget place and uses the next valid restaurant", async () => {
    const expensive = place("expensive", "高价餐厅", "人均 ¥446");
    const valid = place("valid", "香椿故事", "人均 ¥102", 1);
    const request = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/places/search") {
        const body = JSON.parse(String(init?.body)); expect(body).toMatchObject({ query: "家常菜", category: "restaurant" });
        return searchResponse([expensive, valid]);
      }
      return { ok: true, json: async () => ({ distanceM: 800, durationMin: 12 }) };
    }) as unknown as typeof fetch;
    const built = await buildExecutionGuide(item(seed("afterwork_015")), input, createEmptyState(), {}, request);
    expect(built.item.guide?.status).toBe("ready");
    expect(built.item.guide?.steps[0].place?.providerPlaceId).toBe("valid");
  });

  it("builds two distinct stops and enforces the second-stop walking limit", async () => {
    const museum = place("museum", "静安艺术中心", "人均 ¥80");
    const farCafe = place("far-cafe", "远咖啡", "人均 ¥40", 1);
    const nearCafe = place("near-cafe", "近咖啡", "人均 ¥45", 2);
    const request = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/places/search") {
        const body = JSON.parse(String(init?.body));
        return searchResponse(body.query === "咖啡馆" ? [farCafe, nearCafe] : [museum]);
      }
      const body = JSON.parse(String(init?.body));
      if (body.destination.lng === farCafe.location?.lng) return { ok: true, json: async () => ({ distanceM: 1900, durationMin: 22 }) };
      return { ok: true, json: async () => ({ distanceM: 900, durationMin: body.destination.lng === nearCafe.location?.lng ? 12 : 10 }) };
    }) as unknown as typeof fetch;
    const built = await buildExecutionGuide(item(seed("weekend_001")), { ...input, timePreset: "weekend-half-day" }, createEmptyState(), {}, request);
    expect(built.item.guide?.kind).toBe("itinerary");
    expect(built.item.guide?.steps.map((step) => step.place?.providerPlaceId)).toEqual(["museum", "near-cafe"]);
  });

  it("enforces a multi-stop budget against the itinerary total", async () => {
    const museum = place("museum-budget", "预算展馆", "人均 ¥150");
    const expensiveCafe = place("cafe-over-total", "超总额咖啡", "人均 ¥100", 1);
    const validCafe = place("cafe-within-total", "总额内咖啡", "人均 ¥60", 2);
    const request = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/places/search") return searchResponse(JSON.parse(String(init?.body)).query === "咖啡馆" ? [expensiveCafe, validCafe] : [museum]);
      return { ok: true, json: async () => ({ distanceM: 700, durationMin: 10 }) };
    }) as unknown as typeof fetch;
    const built = await buildExecutionGuide(item(seed("weekend_001")), { ...input, budgetMax: 220 }, createEmptyState(), {}, request);
    expect(built.item.guide?.steps.map((step) => step.place?.providerPlaceId)).toEqual(["museum-budget", "cafe-within-total"]);
  });

  it("does not expose a direction when no required place is executable", async () => {
    const result: RecommendationResult = { main: item(seed("afterwork_014")), alternatives: [item(seed("afterwork_015"))], conflicts: [], relaxSuggestions: [] };
    const request = vi.fn(async (url: string) => url === "/api/places/search" ? searchResponse([]) : { ok: false, json: async () => ({}) }) as unknown as typeof fetch;
    const grounded = await groundExecutionGuides(result, input, createEmptyState(), request);
    expect(grounded.result.main).toBeNull();
    expect(grounded.result.alternatives).toHaveLength(0);
    expect(grounded.result.degradationReason).toContain("已省略不可执行方向");
  });

  it("keeps a home plan executable with a deterministic recipe placeholder", async () => {
    const built = await buildExecutionGuide(item(seed("afterwork_019")), input, createEmptyState());
    expect(built.item.guide).toMatchObject({ kind: "home", status: "ready", source: "rules" });
    expect(built.item.guide?.steps[0].actions).toHaveLength(3);
  });

  it("keeps a personal candidate single-layer inside a mixed result", async () => {
    const state = createEmptyState();
    const now = new Date().toISOString();
    state.candidates.push({ id: "saved-candidate", name: "我保存的小店", type: "restaurant", city: "上海", region: "静安", budgetMax: 120, durationMin: 60, durationMax: 90, intensity: "low", companions: ["colleagues"], mobilityCost: "low", repeatable: true, detailsConfirmedAt: now, status: "want", source: "manual", isCommon: false, placeRef: null, notes: "", moodTags: ["treat"], indoorOutdoor: "indoor", createdAt: now, updatedAt: now });
    const personal = item({ ...seed("afterwork_015"), id: "personal-plan", source: "personal", candidateId: "saved-candidate" });
    const request = vi.fn(async (url: string) => url === "/api/places/search" ? searchResponse([place("seed-place", "另一家餐厅", "人均 ¥90")]) : { ok: true, json: async () => ({ distanceM: 600, durationMin: 8 }) }) as unknown as typeof fetch;
    const grounded = await groundExecutionGuides({ main: personal, alternatives: [item(seed("afterwork_015"))], conflicts: [], relaxSuggestions: [] }, input, state, request);
    expect(grounded.result.main).toMatchObject({ plan: { source: "personal" }, place: { name: "我保存的小店" } });
    expect(grounded.result.main?.guide).toBeUndefined();
    expect(grounded.result.alternatives[0]?.guide?.status).not.toBe("unavailable");
  });

  it("marks a home direction unavailable when concrete recipe generation fails", async () => {
    const built = await buildExecutionGuide(item(seed("afterwork_019")), input, createEmptyState());
    const failed = await enrichHomeGuide(built.item, input, undefined, vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch);
    expect(failed.guide).toMatchObject({ status: "unavailable", replacementCount: 0 });
  });

  it("keeps a non-recipe home task as action steps without calling the recipe API", async () => {
    const built = await buildExecutionGuide(item(seed("afterwork_020")), input, createEmptyState());
    const request = vi.fn();
    const enriched = await enrichHomeGuide(built.item, input, undefined, request as unknown as typeof fetch);
    expect(request).not.toHaveBeenCalled();
    expect(enriched.guide?.steps[0]).toMatchObject({ title: "拉伸恢复 + 早睡准备", recipe: false });
    expect(enriched.guide?.steps[0].actions).toHaveLength(3);
  });

  it("keeps mixed place and home steps within the confirmed total duration", async () => {
    const request = vi.fn(async (url: string) => url === "/api/places/search"
      ? searchResponse([place("dinner", "便利晚餐", "人均 ¥50")])
      : { ok: true, json: async () => ({ distanceM: 600, durationMin: 8 }) }) as unknown as typeof fetch;
    const built = await buildExecutionGuide(item(seed("afterwork_005")), input, createEmptyState(), {}, request);
    const durations = built.item.guide?.steps.map((step) => step.durationMin) ?? [];
    expect(durations).toEqual([60, 40]);
    expect(durations.reduce((total, duration) => total + duration, 0)).toBeLessThanOrEqual(seed("afterwork_005").durationMax);
  });
});
