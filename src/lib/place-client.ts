import type { AppState, AssistantExplainResponse, DecisionInput, LeisurePlan, Place, PlaceCategory, PlaceSearchResponse, RecommendationItem, RecommendationResult } from "./types";

export function categoryForPlan(plan: LeisurePlan): PlaceCategory {
  // 旧数据里的 seed 分类由早期“餐饮/咖啡优先”规则生成，必须按当前主行动重新计算。
  if (plan.category && plan.source !== "seed") return plan.category;
  const text = [plan.name, plan.description, ...plan.components].join(" ");
  // 组合方案以主要行动为搜索对象，不能因为中途咖啡或午餐被降成静态消费场所。
  if (/公园|散步|漫游|滨水|滨江|徒步|骑行|街区/.test(text)) return "park";
  if (/运动|训练|游泳|攀岩|羽毛球|保龄球|唱歌|KTV/i.test(text)) return "generic";
  if (/餐|吃|料理|火锅|晚饭|早午餐/.test(text)) return "restaurant";
  if (/咖啡|茶|清吧|小酌/.test(text)) return "cafe";
  if (/电影|影院/.test(text)) return "cinema";
  if (/展|馆|博物/.test(text)) return "museum";
  return "generic";
}

function activityQueryForPlan(plan: LeisurePlan, input: DecisionInput, category: PlaceCategory) {
  if (input.desiredActivity.trim()) return input.desiredActivity.trim();
  if (category !== "generic") return undefined;
  const text = [plan.name, ...plan.components].join(" ");
  if (/游泳/.test(text)) return "游泳馆";
  if (/攀岩/.test(text)) return "攀岩馆";
  if (/羽毛球/.test(text)) return "羽毛球馆";
  if (/保龄球/.test(text)) return "保龄球馆";
  if (/唱歌|KTV/i.test(text)) return "KTV";
  if (/运动|训练/.test(text)) return "运动场馆";
  return undefined;
}

function personalPlace(item: RecommendationItem, state: AppState): Place | null {
  if (item.plan.source !== "personal") return null;
  const candidate = state.candidates.find((entry) => entry.id === item.plan.candidateId);
  if (!candidate) return null;
  const now = new Date().toISOString();
  return { provider: "personal", providerPlaceId: candidate.id, name: candidate.name, branchOrArea: candidate.region, category: categoryForPlan(item.plan), address: [candidate.city, candidate.region].filter(Boolean).join(" · ") || null, location: null, distanceM: null, travelTimeMin: null, priceText: candidate.budgetMax ? `预算上限 ¥${candidate.budgetMax}` : null, openStatus: null, rating: null, reviewCount: null, imageUrl: null, sourceUrl: null, actionUrl: null, fetchedAt: now, expiresAt: now, fieldConfidence: { name: "high", address: candidate.region ? "medium" : "low" }, stale: false };
}

export function placeCacheKey(input: DecisionInput, category: PlaceCategory, query = input.desiredActivity) {
  const originBucket = input.origin
    ? { lng: Number(input.origin.lng.toFixed(2)), lat: Number(input.origin.lat.toFixed(2)) }
    : undefined;
  return JSON.stringify({
    city: input.city,
    category,
    locationScope: input.locationScope,
    area: input.locationScope === "area" ? input.locationLabel || input.region : undefined,
    originBucket,
    radiusM: input.radiusM,
    query,
  });
}

export function locationPrecisionNotice(input: DecisionInput) {
  if (input.origin) return null;
  if (input.locationScope === "area") return `按${input.locationLabel || input.region || "所选区域"}搜索；未提供精确坐标，暂时无法计算准确路程`;
  return `仅按${input.city}搜索；未提供出发位置，暂时无法计算准确路程`;
}

export async function enrichPlaceRoute(place: Place, input: DecisionInput, request: typeof fetch = fetch): Promise<Place> {
  if (!input.origin || !place.location || (place.distanceM !== null && place.travelTimeMin !== null)) return place;
  try {
    const response = await request("/api/routes/estimate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ origin: input.origin, destination: place.location, mode: input.transportMode ?? "walk", city: input.city }) });
    if (!response.ok) return place;
    const route = await response.json() as { distanceM?: number | null; durationMin?: number | null };
    return { ...place, distanceM: route.distanceM ?? place.distanceM, travelTimeMin: route.durationMin ?? place.travelTimeMin, fieldConfidence: { ...place.fieldConfidence, distance: route.distanceM || route.durationMin ? "medium" : place.fieldConfidence.distance } };
  } catch { return place; }
}

function normalizePlaceText(value: string | null | undefined) {
  return (value ?? "").normalize("NFKC").toLowerCase().replace(/[\s·•,，.。()（）\-_—]/g, "");
}

export function selectAreaAnchor(area: string, places: Place[]) {
  const target = normalizePlaceText(area);
  if (!target) return null;
  const targetPairs = target.length > 1 ? Array.from({ length: target.length - 1 }, (_, index) => target.slice(index, index + 2)) : [target];
  const ranked = places.filter((place) => place.location).map((place) => {
    const name = normalizePlaceText(place.name), address = normalizePlaceText(place.address);
    const exact = name.includes(target) || target.includes(name) || address.includes(target);
    const overlap = targetPairs.filter((pair) => name.includes(pair) || address.includes(pair)).length / targetPairs.length;
    return { place, score: exact ? 1 : overlap };
  }).sort((left, right) => right.score - left.score);
  return ranked[0]?.score >= .45 ? ranked[0].place : null;
}

function placeIdentityKeys(place: Place) {
  const name = normalizePlaceText(place.name);
  const address = normalizePlaceText(place.address);
  const keys = new Set<string>();
  if (place.providerPlaceId.trim()) keys.add(`id:${place.provider}:${place.providerPlaceId.trim().toLowerCase()}`);
  if (name && address) keys.add(`address:${name}:${address}`);
  if (name && place.location) keys.add(`coordinate:${name}:${place.location.lng.toFixed(4)}:${place.location.lat.toFixed(4)}`);
  return [...keys];
}

function distinctPlaces(places: Place[]) {
  const used = new Set<string>();
  return places.filter((place) => {
    const keys = placeIdentityKeys(place);
    if (keys.some((key) => used.has(key))) return false;
    keys.forEach((key) => used.add(key));
    return true;
  });
}

function radiusForInput(input: DecisionInput) {
  if (input.radiusM) return input.radiusM;
  if (!input.maxTravelMinutes) return undefined;
  const metresPerMinute = { walk: 90, bike: 240, transit: 500, drive: 650 }[input.transportMode ?? "walk"];
  return Math.max(500, Math.min(50000, Math.round(input.maxTravelMinutes * metresPerMinute)));
}

async function resolveAreaAnchor(input: DecisionInput, request: typeof fetch) {
  if (input.origin || input.locationScope !== "area") return { input, failed: false };
  const area = (input.locationLabel || input.region).trim();
  if (!area) return { input, failed: true };
  try {
    const response = await request("/api/places/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ city: input.city, query: area, category: "generic", limit: 5 }),
    });
    if (!response.ok) return { input, failed: true };
    const data = await response.json() as PlaceSearchResponse;
    const anchor = selectAreaAnchor(area, data.places);
    if (!anchor?.location) return { input, failed: true };
    return {
      failed: false,
      input: {
        ...input,
        origin: anchor.location,
        locationLabel: anchor.name,
        locationProvider: data.provider === "amap" ? "amap" as const : "mock" as const,
      },
    };
  } catch {
    return { input, failed: true };
  }
}

type PlacePool = {
  item: RecommendationItem;
  places: Place[];
  source: NonNullable<RecommendationResult["source"]>;
  sourceLabel: string;
  confidence: NonNullable<RecommendationItem["confidence"]>;
};

export async function anchorRecommendations(result: RecommendationResult, input: DecisionInput, state: AppState, request: typeof fetch = fetch) {
  const items = [result.main, ...result.alternatives].filter(Boolean) as RecommendationItem[];
  const cacheEntries = new Map<string, AppState["placeCache"][number]>();
  const searches = new Map<string, Promise<Omit<PlacePool, "item">>>();
  const notices = new Set<string>();
  const areaResolution = await resolveAreaAnchor(input, request);
  const searchInput = areaResolution.input;
  if (areaResolution.failed) notices.add(`无法确认“${input.locationLabel || input.region}”的准确位置，已停止全城随机搜索；请换一个更具体的地标或开启定位`);

  const pools = await Promise.all(items.map(async (item): Promise<PlacePool> => {
    const personal = personalPlace(item, state);
    if (personal) return { item, places: [personal], source: "personal", sourceLabel: "来自你的候选", confidence: "medium" };
    const category = categoryForPlan(item.plan);
    const query = activityQueryForPlan(item.plan, searchInput, category);
    if (areaResolution.failed || (category === "generic" && !query)) return { item, places: [], source: "generic", sourceLabel: areaResolution.failed ? "地点未解析 · 未进行全城搜索" : "通用方案 · 不需要具体商户", confidence: "medium" };
    const precisionNotice = locationPrecisionNotice(searchInput); if (precisionNotice) notices.add(precisionNotice);
    const key = placeCacheKey(searchInput, category, query ?? "");
    const cached = state.placeCache.find((entry) => entry.key === key && !entry.invalidated && Date.parse(entry.expiresAt) > Date.now());
    if (cached?.places.length) return { item, places: distinctPlaces(cached.places), source: "cache", sourceLabel: "来自有效地点缓存", confidence: "medium" };
    try {
      let search = searches.get(key);
      if (!search) {
        search = (async () => {
          const response = await request("/api/places/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city: searchInput.city, adcode: searchInput.locationAdcode, query, category, origin: searchInput.origin, radiusM: radiusForInput(searchInput), transportMode: searchInput.transportMode, limit: Math.max(3, Math.min(8, items.length * 2)) }) });
          if (!response.ok) throw new Error("place search failed");
          const data = await response.json() as PlaceSearchResponse;
          if (data.degradationReason) notices.add(data.degradationReason);
          const places = distinctPlaces(data.places.filter((place) => !state.settings.placeBlacklist.includes(place.providerPlaceId)).map((place) => ({ ...place, category: state.settings.placeCategoryCorrections[place.providerPlaceId] ?? place.category })));
          cacheEntries.set(key, { key, queryLabel: `${searchInput.city} · ${query || category}`, places, fetchedAt: data.fetchedAt, expiresAt: data.expiresAt, invalidated: false });
          return { places, source: data.provider === "amap" && places.length ? "provider" as const : "generic" as const, sourceLabel: data.provider === "amap" && places.length ? "来自高德地点服务" : data.provider === "mock" ? "演示地点 · 非真实商户" : "通用方案 · 未找到真实商户", confidence: data.provider === "amap" && places.length ? "high" as const : "low" as const };
        })();
        searches.set(key, search);
      }
      return { item, ...await search };
    } catch {
      notices.add("地点服务不可用，当前只提供不含具体商户的通用方案");
      return { item, places: [], source: "generic", sourceLabel: "通用方案 · 地点待自行确认", confidence: "low" };
    }
  }));

  const usedPlaceKeys = new Set<string>();
  const anchored: RecommendationItem[] = [];
  const selectedSources = new Set<PlacePool["source"]>();
  for (const [index, pool] of pools.entries()) {
    const offset = pool.places.length ? index % pool.places.length : 0;
    const ordered = [...pool.places.slice(offset), ...pool.places.slice(0, offset)];
    let selected: Place | null = null;
    for (const candidate of ordered) {
      if (placeIdentityKeys(candidate).some((key) => usedPlaceKeys.has(key))) continue;
      if (pool.source === "personal") { selected = candidate; break; }
      const enriched = await enrichPlaceRoute(candidate, searchInput, request);
      if (searchInput.maxTravelMinutes !== undefined && (enriched.travelTimeMin === null || enriched.travelTimeMin > searchInput.maxTravelMinutes)) continue;
      selected = enriched;
      break;
    }
    if (selected) {
      placeIdentityKeys(selected).forEach((key) => usedPlaceKeys.add(key));
      selectedSources.add(pool.source);
    } else if (pool.places.length) {
      notices.add(searchInput.maxTravelMinutes !== undefined ? `没有可验证在 ${searchInput.maxTravelMinutes} 分钟内到达的不同地点` : "可用地点不足，已省略重复商户");
    }
    anchored.push({
      ...pool.item,
      place: selected,
      sourceLabel: selected || !pool.places.length ? pool.sourceLabel : searchInput.maxTravelMinutes !== undefined ? "未找到通勤时间内的地点" : "未找到不同地点 · 未重复展示",
      confidence: selected || !pool.places.length ? pool.confidence : "low",
    });
  }
  const explained = await Promise.all(anchored.map(async (item) => {
    if (!item.reasons.length) return item;
    try {
      const response = await request("/api/assistant/explain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        plan: { name: item.plan.name, description: item.plan.description, durationMin: item.plan.durationMin, durationMax: item.plan.durationMax, budgetMin: item.plan.budgetMin, budgetMax: item.plan.budgetMax, intensity: item.plan.intensity, indoorOutdoor: item.plan.indoorOutdoor, components: item.plan.components },
        input: { timePreset: input.timePreset, mood: input.mood, companion: input.companion, budgetMax: input.budgetMax, indoorOutdoor: input.indoorOutdoor, desiredActivity: input.desiredActivity, parsed: input.parsed },
        groundedReasons: item.reasons.slice(0, 3),
      }) });
      if (!response.ok) return item;
      const data = await response.json() as AssistantExplainResponse;
      if (!Array.isArray(data.reasons) || !data.reasons.length) return item;
      if (data.degraded && data.degradationReason) notices.add(data.degradationReason);
      return { ...item, reasons: data.reasons };
    } catch { notices.add("通义千问表达暂时不可用，已保留规则理由"); return item; }
  }));
  const providerSource: RecommendationResult["source"] = selectedSources.has("provider") ? "provider" : selectedSources.has("cache") ? "cache" : selectedSources.has("personal") ? "personal" : "generic";

  return {
    result: { ...result, main: explained[0] ?? null, alternatives: explained.slice(1), source: providerSource, degradationReason: [...notices].join("；") || null, generatedAt: new Date().toISOString() },
    cacheEntries: [...cacheEntries.values()],
  };
}
