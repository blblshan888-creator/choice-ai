import type {
  AppState, AssistantGuideResponse, DecisionInput, ExecutionGuide, ExecutionGuideStep, LeisurePlan,
  Place, PlaceCategory, PlaceSearchResponse, RecommendationItem, RecommendationResult,
} from "./types";
import { anchorRecommendations, placeCacheKey, selectAreaAnchor } from "./place-client";

export const EXECUTION_GUIDE_VERSION = 2 as const;

type PlaceUnit = { kind: "place"; label: string; query: string; category: PlaceCategory };
type HomeUnit = { kind: "home"; label: string; recipe: boolean };
export type ExecutionUnit = PlaceUnit | HomeUnit;

const SUPPORT_ONLY = /聊天|独处|社交|休息|淋浴|恢复|泡澡|早睡|随便走走/;

function placeUnit(component: string): PlaceUnit | null {
  if (/清吧|小酌/.test(component)) return { kind: "place", label: "清吧", query: "清吧", category: "generic" };
  if (/早午餐/.test(component)) return { kind: "place", label: "早午餐餐厅", query: "早午餐", category: "restaurant" };
  if (/夜宵/.test(component)) return { kind: "place", label: "夜宵店", query: "夜宵", category: "restaurant" };
  if (/轻食|恢复餐/.test(component)) return { kind: "place", label: "轻食餐厅", query: "轻食", category: "restaurant" };
  if (/晚餐|午餐|简餐|餐饮/.test(component)) return { kind: "place", label: "餐厅", query: "家常菜", category: "restaurant" };
  if (/咖啡|热饮|下午茶|甜品/.test(component)) return { kind: "place", label: "咖啡馆", query: "咖啡馆", category: "cafe" };
  if (/电影/.test(component)) return { kind: "place", label: "电影院", query: "电影院", category: "cinema" };
  if (/展览|博物馆/.test(component)) return { kind: "place", label: "展览场馆", query: /博物馆/.test(component) ? "博物馆" : "展览馆", category: "museum" };
  if (/公园|散步|街区|滨水|滨江|摄影/.test(component)) return { kind: "place", label: "散步地点", query: /街区/.test(component) ? "历史文化街区" : "公园", category: "park" };
  if (/骑行/.test(component)) return { kind: "place", label: "骑行路线起点", query: "骑行绿道", category: "generic" };
  if (/徒步/.test(component)) return { kind: "place", label: "徒步路线起点", query: "徒步路线", category: "generic" };
  if (/书店|阅读|图书馆/.test(component)) return { kind: "place", label: "阅读地点", query: /图书馆/.test(component) ? "图书馆" : "书店", category: "generic" };
  if (/游泳/.test(component)) return { kind: "place", label: "游泳馆", query: "游泳馆", category: "generic" };
  if (/攀岩/.test(component)) return { kind: "place", label: "攀岩馆", query: "攀岩馆", category: "generic" };
  if (/羽毛球/.test(component)) return { kind: "place", label: "羽毛球馆", query: "羽毛球馆", category: "generic" };
  if (/运动|训练/.test(component)) return { kind: "place", label: "运动场馆", query: "运动场馆", category: "generic" };
  if (/保龄球/.test(component)) return { kind: "place", label: "保龄球馆", query: "保龄球馆", category: "generic" };
  if (/唱歌|KTV/i.test(component)) return { kind: "place", label: "KTV", query: "KTV", category: "generic" };
  if (/桌游/.test(component)) return { kind: "place", label: "桌游店", query: "桌游店", category: "generic" };
  if (/手作|创作|陶艺|绘画/.test(component)) return { kind: "place", label: "手作体验", query: "手作体验", category: "generic" };
  if (/按摩/.test(component)) return { kind: "place", label: "按摩店", query: "按摩", category: "generic" };
  if (/花店/.test(component)) return { kind: "place", label: "花店", query: "花店", category: "generic" };
  if (/采购|超市|菜市场|补给/.test(component)) return { kind: "place", label: "采购地点", query: /菜市场/.test(component) ? "菜市场" : "超市", category: "generic" };
  return null;
}

export function executionUnitsForPlan(plan: LeisurePlan): ExecutionUnit[] {
  const text = [plan.name, ...plan.components].join(" ");
  if (/回家做|居家投影|拉伸恢复|朋友家/.test(plan.name)) return [{ kind: "home", label: plan.name, recipe: /做|菜|烹饪/.test(text) }];
  const units: ExecutionUnit[] = [];
  for (const component of plan.components) {
    if (/烹饪|在家做饭|居家整理|居家放松|居家观影|拉伸|恢复|早睡/.test(component)) {
      units.push({ kind: "home", label: component, recipe: /烹饪|做饭/.test(component) });
      continue;
    }
    if (SUPPORT_ONLY.test(component)) continue;
    const unit = placeUnit(component);
    if (unit && !units.some((item) => item.kind === "place" && item.query === unit.query)) units.push(unit);
  }
  if (!units.length && /居家|回家|在家|拉伸|整理|做|菜|饭|烹饪|早睡/.test(text)) return [{ kind: "home", label: plan.name, recipe: /做|菜|饭|烹饪/.test(text) }];
  return units.slice(0, 2);
}

export function requiresExecutionGuide(item: RecommendationItem, mode: DecisionInput["mode"]) {
  return mode !== "compare" && (item.plan.source === "seed" || item.plan.source === "admin");
}

export function knownPrice(place: Place) {
  if (!place.priceText) return null;
  const values = [...place.priceText.replace(/,/g, "").matchAll(/(?:¥|￥)?\s*(\d+(?:\.\d+)?)/g)].map((match) => Number(match[1])).filter(Number.isFinite);
  return values.length ? Math.max(...values) : null;
}

export function canConfirmRecommendation(item: RecommendationItem, mode: DecisionInput["mode"]) {
  if (!requiresExecutionGuide(item, mode)) return true;
  return Boolean(item.guide && item.guide.status !== "unavailable" && item.guide.steps.length > 0);
}

function normalize(value: string | null | undefined) {
  return (value ?? "").normalize("NFKC").toLowerCase().replace(/[\s·•,，.。()（）\-_—]/g, "");
}

function samePlace(left: Place, right: Place) {
  if (left.provider === right.provider && left.providerPlaceId === right.providerPlaceId) return true;
  return normalize(left.name) === normalize(right.name) && normalize(left.address) === normalize(right.address);
}

function radiusForInput(input: DecisionInput) {
  if (input.radiusM) return input.radiusM;
  if (!input.maxTravelMinutes) return 5000;
  const speed = { walk: 90, bike: 240, transit: 500, drive: 650 }[input.transportMode ?? "walk"];
  return Math.max(500, Math.min(50000, input.maxTravelMinutes * speed));
}

async function resolveOrigin(input: DecisionInput, request: typeof fetch) {
  if (input.origin || input.locationScope !== "area") return { input, error: null as string | null };
  const area = (input.locationLabel || input.region).trim();
  if (!area) return { input, error: "没有可用于搜索的出发区域" };
  try {
    const response = await request("/api/places/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city: input.city, query: area, category: "generic", limit: 5 }) });
    if (!response.ok) return { input, error: `无法确认“${area}”的准确位置` };
    const data = await response.json() as PlaceSearchResponse;
    const anchor = selectAreaAnchor(area, data.places);
    if (!anchor?.location) return { input, error: `无法确认“${area}”的准确位置` };
    return { input: { ...input, origin: anchor.location, locationLabel: anchor.name }, error: null };
  } catch { return { input, error: `无法确认“${area}”的准确位置` }; }
}

async function route(place: Place, origin: NonNullable<DecisionInput["origin"]>, mode: DecisionInput["transportMode"], city: string, request: typeof fetch) {
  if (!place.location) return { place, failed: false };
  try {
    const response = await request("/api/routes/estimate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ origin, destination: place.location, mode: mode ?? "walk", city }) });
    if (!response.ok) return { place, failed: true };
    const data = await response.json() as { distanceM?: number | null; durationMin?: number | null };
    return { place: { ...place, distanceM: data.distanceM ?? place.distanceM, travelTimeMin: data.durationMin ?? place.travelTimeMin }, failed: false };
  } catch { return { place, failed: true }; }
}

async function searchUnit(unit: PlaceUnit, input: DecisionInput, state: AppState, origin: DecisionInput["origin"], options: { second: boolean; excludedIds: Set<string>; excludedPlaces: Place[]; remainingBudget?: number }, request: typeof fetch) {
  const unitInput = { ...input, origin, radiusM: options.second ? 1500 : radiusForInput(input) };
  const key = `${placeCacheKey(unitInput, unit.category, unit.query)}:guide:${EXECUTION_GUIDE_VERSION}:${unit.label}:${options.second ? "second" : "first"}`;
  let places: Place[];
  const cached = state.placeCache.find((entry) => entry.key === key && !entry.invalidated && Date.parse(entry.expiresAt) > Date.now());
  if (cached) places = cached.places;
  else {
    const response = await request("/api/places/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city: input.city, adcode: options.second ? undefined : input.locationAdcode, query: unit.query, category: unit.category, origin, radiusM: unitInput.radiusM, transportMode: options.second ? "walk" : input.transportMode, limit: 6 }) });
    if (!response.ok) return { place: null, cacheEntry: null, serviceError: true };
    const data = await response.json() as PlaceSearchResponse;
    places = data.places;
    if (data.provider === "mock" && data.realOnly) places = [];
    const providerFailed = data.provider === "amap" && Boolean(data.degradationReason && !data.degradationReason.includes("没有返回满足条件"));
    const cacheEntry: AppState["placeCache"][number] | null = providerFailed ? null : { key, queryLabel: `${input.city} · ${unit.query} · 指引v${EXECUTION_GUIDE_VERSION}`, places, fetchedAt: data.fetchedAt, expiresAt: data.expiresAt, invalidated: false };
    const selected = await selectPlace(places, input, origin, options, request);
    return { place: selected.place, cacheEntry, serviceError: selected.routeError || providerFailed };
  }
  const selected = await selectPlace(places, input, origin, options, request);
  return { place: selected.place, cacheEntry: null, serviceError: selected.routeError };

  async function selectPlace(candidates: Place[], decision: DecisionInput, from: DecisionInput["origin"], constraints: { second: boolean; excludedIds: Set<string> }, fetcher: typeof fetch) {
    const eligible = candidates.filter((candidate) => {
      if (constraints.excludedIds.has(candidate.providerPlaceId) || options.excludedPlaces.some((place) => samePlace(place, candidate)) || state.settings.placeBlacklist.includes(candidate.providerPlaceId)) return false;
      const price = knownPrice(candidate);
      return !(price !== null && options.remainingBudget !== undefined && price > options.remainingBudget);
    }).slice(0, 3);
    const routedCandidates = await Promise.all(eligible.map((candidate) => from ? route(candidate, from, constraints.second ? "walk" : decision.transportMode, decision.city, fetcher) : Promise.resolve({ place: candidate, failed: false })));
    const routeError = routedCandidates.some((candidate) => candidate.failed);
    for (const routed of routedCandidates) {
      if (routed.failed) continue;
      const enriched = routed.place;
      if (constraints.second) {
        if (enriched.travelTimeMin === null || enriched.travelTimeMin > 15) continue;
        if (enriched.distanceM !== null && enriched.distanceM > 1500) continue;
      } else if (decision.maxTravelMinutes !== undefined && (enriched.travelTimeMin === null || enriched.travelTimeMin > decision.maxTravelMinutes)) continue;
      return { place: enriched, routeError };
    }
    return { place: null, routeError };
  }
}

function allocatedDuration(plan: LeisurePlan, index: number, unitCount: number) {
  if (unitCount <= 1) return plan.durationMax;
  return Math.max(10, Math.round((plan.durationMax * (index === 0 ? 0.6 : 0.4)) / 5) * 5);
}

function homeStep(plan: LeisurePlan, unit: HomeUnit, durationMin: number): ExecutionGuideStep {
  const actions = /烹饪|做|菜|饭/.test([plan.name, ...plan.components].join(" "))
    ? ["确定今晚只做一道主菜，先检查忌口和现有食材。", "按缺少的食材一次买齐，不临时增加菜品。", "回家后按任务简报的菜谱完成并及时冷藏剩余食物。"]
    : ["准备好需要的用品并清理一块可使用的空间。", `按“${plan.name}”完成一个最小可执行单元。`, "结束后花五分钟收尾，不继续追加任务。"];
  return { id: `${plan.id}-home`, kind: "home", title: plan.name, instruction: plan.description, durationMin, recipe: unit.recipe, ingredients: [], actions };
}

export async function buildExecutionGuide(item: RecommendationItem, input: DecisionInput, state: AppState, options: { replacementCount?: 0 | 1; excludePlaceIds?: string[]; excludePlaces?: Place[] } = {}, request: typeof fetch = fetch) {
  const units = executionUnitsForPlan(item.plan);
  if (!units.length) return { item: { ...item, guide: unavailable(item.plan, "该方向暂时没有可验证的执行单元", options.replacementCount) }, cacheEntries: [] as AppState["placeCache"] };
  const resolved = await resolveOrigin(input, request);
  const placeUnits = units.filter((unit): unit is PlaceUnit => unit.kind === "place");
  if (placeUnits.length && (resolved.error || (!resolved.input.origin && resolved.input.maxTravelMinutes !== undefined))) return { item: { ...item, guide: unavailable(item.plan, resolved.error ?? "缺少可验证的出发位置，无法核对通勤上限") }, cacheEntries: [] as AppState["placeCache"] };
  const steps: ExecutionGuideStep[] = [];
  const reminders: string[] = [];
  const cacheEntries: AppState["placeCache"] = [];
  const excludedIds = new Set(options.excludePlaceIds ?? []);
  const excludedPlaces = [...(options.excludePlaces ?? [])];
  let knownTotal = 0;
  let origin = resolved.input.origin;
  let previousPlace: Place | null = null;
  let incomplete = false;
  let priceUnknown = false;
  for (const [index, unit] of units.entries()) {
    const duration = allocatedDuration(item.plan, index, units.length);
    if (unit.kind === "home") { steps.push(homeStep(item.plan, unit, duration)); continue; }
    if (!origin && (index > 0 || resolved.input.maxTravelMinutes !== undefined)) return { item: { ...item, guide: unavailable(item.plan, "缺少可验证的出发位置") }, cacheEntries };
    const remainingBudget = resolved.input.budgetMax === undefined ? undefined : Math.max(0, resolved.input.budgetMax - knownTotal);
    const found = await searchUnit(unit, resolved.input, state, origin, { second: index > 0 && Boolean(previousPlace), excludedIds, excludedPlaces, remainingBudget }, request);
    if (found.cacheEntry) cacheEntries.push(found.cacheEntry);
    if (!found.place || (previousPlace && samePlace(previousPlace, found.place))) return { item: { ...item, guide: unavailable(item.plan, found.serviceError ? "地点服务不可用，未生成不可执行安排" : `没有找到满足条件的${unit.label}`) }, cacheEntries };
    const price = knownPrice(found.place);
    if (price !== null) knownTotal += price;
    if (price === null) { incomplete = true; priceUnknown = true; reminders.push(`${found.place.name}价格待核实，出发前请确认不超过人均预算。`); }
    if (!found.place.openStatus) { incomplete = true; reminders.push(`${found.place.name}营业信息待核实，出发前请确认。`); }
    steps.push({ id: `${item.plan.id}-place-${index + 1}`, kind: "place", title: found.place.name, instruction: index === 0 ? `从${resolved.input.locationLabel || "出发点"}前往${unit.label}。` : `从上一站步行前往，控制在 15 分钟或 1.5 公里内。`, durationMin: duration, place: found.place });
    excludedIds.add(found.place.providerPlaceId); excludedPlaces.push(found.place); previousPlace = found.place; origin = found.place.location ?? origin;
  }
  const hasHome = steps.some((step) => step.kind === "home"), hasPlace = steps.some((step) => step.kind === "place");
  const hasMockPlace = steps.some((step) => step.place?.provider === "mock");
  const kind: ExecutionGuide["kind"] = hasHome && hasPlace ? "mixed" : hasHome ? "home" : steps.filter((step) => step.kind === "place").length > 1 ? "itinerary" : "single_place";
  const guide: ExecutionGuide = { version: EXECUTION_GUIDE_VERSION, replacementCount: options.replacementCount ?? 0, kind, status: incomplete || hasMockPlace ? "partial" : "ready", title: item.plan.name, summary: item.plan.description, steps, reminders: [...new Set([...reminders, ...(hasHome ? ["请按实际过敏与忌口复核食材，并彻底加热需要熟食的食材。"] : []), ...(hasMockPlace ? ["当前为本地演示地点，不可作为真实出行依据。"] : [])])], source: hasHome && hasPlace ? "hybrid" : hasHome || hasMockPlace ? "rules" : "amap", degradationReason: hasMockPlace ? "当前为 Mock 演示模式，地点并非真实商户" : incomplete ? "部分价格或营业信息需要出发前核实" : null, generatedAt: new Date().toISOString() };
  const reasons = priceUnknown ? [...item.reasons.filter(reason => !/预算|人均|¥|￥/.test(reason)), "地点价格待核实，尚不能确认满足预算。"] : item.reasons;
  return { item: { ...item, reasons, place: steps.find((step) => step.place)?.place ?? null, guide, sourceLabel: hasMockPlace ? "演示地点 · 非真实商户" : hasPlace ? "具体地点来自高德" : "居家步骤来自规则指引", confidence: hasMockPlace ? "low" as const : incomplete ? "medium" as const : "high" as const }, cacheEntries };
}

function unavailable(plan: LeisurePlan, reason: string, replacementCount: 0 | 1 = 0): ExecutionGuide {
  return { version: EXECUTION_GUIDE_VERSION, replacementCount, kind: "single_place", status: "unavailable", title: plan.name, summary: plan.description, steps: [], reminders: [], source: "rules", degradationReason: reason, generatedAt: new Date().toISOString() };
}

export async function groundExecutionGuides(result: RecommendationResult, input: DecisionInput, state: AppState, request: typeof fetch = fetch) {
  const all = [result.main, ...result.alternatives].filter(Boolean) as RecommendationItem[];
  const feasible: RecommendationItem[] = [];
  const cacheEntries: AppState["placeCache"] = [];
  const failures: string[] = [];
  const usedPlaces: Place[] = [];
  const prepared = await Promise.all(all.map(async (item) => {
    if (!requiresExecutionGuide(item, input.mode)) {
      const anchored = await anchorRecommendations({ ...result, main: item, alternatives: [] }, input, state, request);
      return { item: anchored.result.main, cacheEntries: anchored.cacheEntries, failure: null as string | null };
    }
    const built = await buildExecutionGuide(item, input, state, {}, request);
    const failure = built.item.guide?.status === "unavailable" ? `${item.plan.name}：${built.item.guide.degradationReason}` : null;
    return { item: failure ? null : built.item, cacheEntries: built.cacheEntries, failure };
  }));
  for (const preparedItem of prepared) {
    cacheEntries.push(...preparedItem.cacheEntries);
    if (preparedItem.failure) { failures.push(preparedItem.failure); continue; }
    if (!preparedItem.item) continue;
    const places = preparedItem.item.guide?.steps.flatMap((step) => step.place ? [step.place] : [])
      ?? (preparedItem.item.place ? [preparedItem.item.place] : []);
    if (places.some((place) => usedPlaces.some((usedPlace) => samePlace(place, usedPlace)))) {
      failures.push(`${preparedItem.item.plan.name}：与其他方向使用了重复地点`);
      continue;
    }
    usedPlaces.push(...places);
    feasible.push(preparedItem.item);
  }
  return { result: { ...result, main: feasible[0] ?? null, alternatives: feasible.slice(1, 3), conflicts: feasible.length ? result.conflicts : failures, source: feasible.some((item) => item.guide?.source === "amap" || item.guide?.source === "hybrid") ? "provider" as const : "generic" as const, degradationReason: failures.length ? `已省略不可执行方向：${failures.join("；")}` : result.degradationReason ?? null, generatedAt: new Date().toISOString() }, cacheEntries };
}

export async function enrichHomeGuide(item: RecommendationItem, input: DecisionInput, previousTitle?: string, request: typeof fetch = fetch) {
  if (!item.guide || !item.guide.steps.some((step) => step.kind === "home" && step.recipe !== false)) return item;
  let response: Response;
  try { response = await request("/api/assistant/guide", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: { name: item.plan.name, description: item.plan.description, durationMin: item.plan.durationMin, durationMax: item.plan.durationMax, budgetMin: item.plan.budgetMin, budgetMax: item.plan.budgetMax, components: item.plan.components }, context: { mood: input.mood, companion: input.companion, excludedTags: input.parsed.excludedTags }, previousTitle }) }); }
  catch { return { ...item, guide: { ...item.guide, status: "unavailable" as const, degradationReason: "居家指引服务暂时不可用，请稍后重试", generatedAt: new Date().toISOString() } }; }
  if (!response.ok) return { ...item, guide: { ...item.guide, status: "unavailable" as const, degradationReason: "居家指引服务暂时不可用，请稍后重试", generatedAt: new Date().toISOString() } };
  const data = await response.json() as AssistantGuideResponse;
  if (!data.available) return { ...item, guide: { ...item.guide, status: "unavailable" as const, degradationReason: data.degradationReason ?? "没有可安全执行的居家方案", reminders: data.reminders, generatedAt: new Date().toISOString() } };
  const steps = item.guide.steps.map((step) => step.kind === "home" && step.recipe !== false ? { ...step, title: data.title, instruction: `准备约 ${data.durationMin} 分钟，按步骤完成一道菜。`, durationMin: data.durationMin, ingredients: data.ingredients, actions: data.actions } : step);
  const source: ExecutionGuide["source"] = item.guide.kind === "home" ? data.provider === "qwen" ? "qwen" : "rules" : "hybrid";
  const degradationReason = [item.guide.degradationReason, data.degradationReason].filter(Boolean).join("；") || null;
  return { ...item, guide: { ...item.guide, steps, reminders: [...new Set([...item.guide.reminders.filter((text) => !text.includes("过敏与忌口")), ...data.reminders])], source, status: degradationReason ? "partial" : item.guide.status, degradationReason, generatedAt: new Date().toISOString() } };
}

/** One successful replacement per direction, shared by web and native clients.
 * Failure leaves the old item and its allowance intact. Other directions' POIs
 * are excluded too, so a swap cannot reintroduce cross-direction duplicates.
 */
export async function replaceExecutionGuide(item: RecommendationItem, input: DecisionInput, state: AppState,
  otherPlaces: Place[] = [], request: typeof fetch = fetch) {
  const unchanged = (message: string) => ({ changed: false, item, cacheEntries: [] as AppState['placeCache'], message });
  if (!item.guide) return unchanged('请先查看具体指引。');
  if ((item.guide.replacementCount ?? 0) >= 1) return unchanged('本方向已成功更换过一次，不能继续更换。');
  const oldPlaces = item.guide.steps.flatMap(step => step.place ? [step.place] : []);
  const oldPlaceIds = oldPlaces.map(place => place.providerPlaceId);
  const oldHomeTitle = item.guide.steps.find(step => step.kind === 'home')?.title;
  try {
    const exclusions = [...oldPlaces, ...otherPlaces];
    const rebuilt = await buildExecutionGuide(item, input, state, {
      replacementCount: 1, excludePlaceIds: exclusions.map(place => place.providerPlaceId), excludePlaces: exclusions,
    }, request);
    let next: RecommendationItem = rebuilt.item;
    if (next.guide?.status !== 'unavailable') next = await enrichHomeGuide(next, input, oldHomeTitle, request);
    const newPlaceIds = next.guide?.steps.flatMap(step => step.place ? [step.place.providerPlaceId] : []) ?? [];
    const newHomeTitle = next.guide?.steps.find(step => step.kind === 'home')?.title;
    const changed = newPlaceIds.some(id => !oldPlaceIds.includes(id)) || Boolean(newHomeTitle && newHomeTitle !== oldHomeTitle);
    if (!changed || !next.guide || next.guide.status === 'unavailable') return unchanged('没有找到符合原条件的不同方案，已保留当前指引。');
    return { changed: true, item: next, cacheEntries: rebuilt.cacheEntries, message: '已换成一套不同的具体方案，本方向不再继续更换。' };
  } catch { return unchanged('暂时无法更换，已保留当前指引；更换次数未消耗。'); }
}
