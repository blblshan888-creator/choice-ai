import { localDecisionAssistant } from "./assistant";
import { PREFERENCE_SIGNAL_LABELS, preferenceMatchesPlan, restrictionBlocksPlan } from "./personalization";
import { SEED_PLANS } from "./seed-plans";
import type {
  AppState,
  DecisionAdjustment,
  DecisionInput,
  LeisurePlan,
  PersonalCandidate,
  RejectionReason,
  RelaxSuggestion,
  RecommendationItem,
  RecommendationResult,
} from "./types";
import { minutesForInput } from "./utils";

export const SCORE_WEIGHTS = {
  time: 20,
  mood: 25,
  preference: 20,
  execution: 15,
  companion: 10,
  novelty: 10,
} as const;

export function candidateIsRecommendationReady(candidate: PersonalCandidate) {
  return candidate.budgetMax !== null && candidate.budgetMax !== undefined
    && candidate.durationMin !== null && candidate.durationMin !== undefined && candidate.durationMin > 0
    && candidate.durationMax !== null && candidate.durationMax !== undefined && candidate.durationMax >= candidate.durationMin
    && candidate.intensity !== null && candidate.intensity !== undefined
    && Array.isArray(candidate.companions) && candidate.companions.length > 0
    && candidate.mobilityCost !== null && candidate.mobilityCost !== undefined;
}

export function candidateCanParticipate(candidate: PersonalCandidate) {
  if (!candidateIsRecommendationReady(candidate) || !candidate.detailsConfirmedAt || candidate.status === "excluded") return false;
  return candidate.status === "want" || (candidate.status === "visited" && candidate.repeatable === true);
}

export function planFromCandidate(candidate: PersonalCandidate): LeisurePlan {
  return {
    id: `personal_${candidate.id}`,
    candidateId: candidate.id,
    name: candidate.name,
    source: "personal",
    durationMin: candidate.durationMin!,
    durationMax: candidate.durationMax!,
    budgetMin: 0,
    budgetMax: candidate.budgetMax!,
    budgetKind: "ceiling",
    intensity: candidate.intensity!,
    companions: candidate.companions,
    indoorOutdoor: candidate.indoorOutdoor,
    moodTags: candidate.moodTags,
    novelty: candidate.status === "visited" ? "familiar" : "novel",
    mobilityCost: candidate.mobilityCost!,
    cityDependency: "strong",
    components: [candidate.type],
    constraints: [],
    description: candidate.notes || `去你保存的${candidate.type}候选，具体信息以你的原始记录为准。`,
    city: candidate.city,
    region: candidate.region,
  };
}

function includesTag(plan: LeisurePlan, tag: string) {
  const haystack = [plan.name, plan.description, ...plan.components, ...plan.constraints].join(" ");
  return haystack.includes(tag);
}

function hardPass(plan: LeisurePlan, input: DecisionInput, state: AppState) {
  const available = minutesForInput(input);
  const budget = input.parsed.budgetMax ?? input.budgetMax;
  const environment = input.parsed.indoorOutdoor ?? input.indoorOutdoor;
  if (plan.durationMin > available + 20) return false;
  if (budget && plan.budgetMax > budget) return false;
  if (environment !== "any" && plan.indoorOutdoor !== environment && plan.indoorOutdoor !== "mixed") return false;
  if (plan.source === "personal" && plan.city && plan.city !== input.city) return false;
  const region = input.parsed.region ?? input.region;
  const maxMobilityCost = input.maxMobilityCost ?? (input.parsed.maxTravelMinutes !== undefined
    ? input.parsed.maxTravelMinutes <= 15 ? "low" : input.parsed.maxTravelMinutes <= 30 ? "medium" : undefined
    : undefined);
  const mobilityRank = { low: 0, medium: 1, high: 2 } as const;
  const intensityRank = { low: 0, medium: 1, high: 2 } as const;
  if (plan.source === "personal" && region && plan.region && !plan.region.includes(region) && !region.includes(plan.region)) return false;
  if (maxMobilityCost && mobilityRank[plan.mobilityCost] > mobilityRank[maxMobilityCost]) return false;
  if (input.maxIntensity && intensityRank[plan.intensity] > intensityRank[input.maxIntensity]) return false;
  if (input.requireCompanionMatch && !plan.companions.includes(input.companion)) return false;
  if (input.requiredNovelty && plan.novelty !== input.requiredNovelty) return false;
  // “想动一动”描述的是本次活动的核心性质，不应被仅含咖啡、餐饮等静态方案用文案伪装成匹配。
  if (input.mood === "active" && !plan.moodTags.includes("active")) return false;
  if (input.parsed.excludedTags.some((tag) => includesTag(plan, tag))) return false;
  if (state.restrictions.some((item) => item.rule && restrictionBlocksPlan(plan, item.rule))) return false;
  return true;
}

export function scorePlan(plan: LeisurePlan, input: DecisionInput, state: Pick<AppState, "preferences" | "choices" | "feedback" | "schedules" | "candidates">) {
  const available = minutesForInput(input);
  const midpoint = (plan.durationMin + plan.durationMax) / 2;
  const timeFit = Math.max(0, 1 - Math.abs(midpoint - available * 0.72) / Math.max(available, 60));
  const moodFit = plan.moodTags.includes(input.mood) ? 1 : plan.moodTags.includes("decide") ? 0.7 : 0.3;
  const requestedTags = [...new Set([...input.parsed.desiredTags, input.desiredActivity.trim()].filter(Boolean))];
  const desiredMatches = requestedTags.filter((tag) => includesTag(plan, tag)).length;
  const currentPreferenceFit = requestedTags.length ? desiredMatches / requestedTags.length : 0.5;
  const longTermPreferenceFit = state.preferences.filter((item) => item.status !== "pending" && ((item.scenario ?? "global") === "global" || item.scenario === input.companion || (item.scenario === "worknight" && input.timePreset !== "weekend-half-day") || (item.scenario === "weekend" && input.timePreset === "weekend-half-day"))).reduce((fit, item) => {
    if (!item.signal || !preferenceMatchesPlan(plan, item.signal)) return fit;
    const delta = item.strength * (item.direction === "like" ? 0.12 : -0.14);
    return Math.max(0, Math.min(1, fit + delta));
  }, 0.5);
  const preferenceFit = currentPreferenceFit * 0.7 + longTermPreferenceFit * 0.3;
  const budget = input.parsed.budgetMax ?? input.budgetMax ?? 260;
  const budgetPressure = Math.min(1, plan.budgetMax / Math.max(budget, 1));
  const intensityPressure = input.mood === "tired" && plan.intensity !== "low" ? 0.35 : 1;
  const executionFit = Math.max(0.15, (1 - budgetPressure * 0.35) * intensityPressure);
  const companionFit = plan.companions.includes(input.companion) ? 1 : 0;
  const recentPlanIds = state.choices.slice(-5).map((item) => item.plan.id);
  const noveltyFit = recentPlanIds.includes(plan.id) ? 0.15 : input.mood === "novel" ? (plan.novelty === "novel" ? 1 : 0.45) : 0.75;
  const total =
    timeFit * SCORE_WEIGHTS.time +
    moodFit * SCORE_WEIGHTS.mood +
    preferenceFit * SCORE_WEIGHTS.preference +
    executionFit * SCORE_WEIGHTS.execution +
    companionFit * SCORE_WEIGHTS.companion +
    noveltyFit * SCORE_WEIGHTS.novelty;
  const recentFeedbackAdjustment = state.feedback.reduce((sum, feedback) => {
    if (Date.now() - Date.parse(feedback.createdAt) > 30 * 86400000 || feedback.satisfaction === "skip") return sum;
    const schedule = state.schedules.find((item) => item.id === feedback.scheduleId);
    if (!schedule) return sum;
    const samePlan = schedule.planSnapshot.id === plan.id;
    const sameCategory = Boolean(schedule.planSnapshot.category && schedule.planSnapshot.category === plan.category);
    if (!samePlan && !sameCategory) return sum;
    return sum + (feedback.satisfaction === "satisfied" ? 5 : feedback.satisfaction === "dissatisfied" ? -8 : 0);
  }, 0);
  const commonCandidateBonus = plan.candidateId && state.candidates.some((candidate) => candidate.id === plan.candidateId && candidate.isCommon) ? 4 : 0;
  return Math.round(total + Math.max(-12, Math.min(10, recentFeedbackAdjustment)) + commonCandidateBonus);
}

function differenceLabel(item: RecommendationItem, main: RecommendationItem, index: number) {
  if (item.plan.budgetMax < main.plan.budgetMax * 0.8) return "更省预算";
  if (item.plan.durationMax < main.plan.durationMax * 0.8) return "更省时间";
  if (item.plan.intensity === "low" && main.plan.intensity !== "low") return "更轻松";
  if (item.plan.novelty === "novel" && main.plan.novelty !== "novel") return "更新鲜";
  return index === 0 ? "不同类型" : "另一个节奏";
}

function buildConflict(input: DecisionInput, plans: LeisurePlan[]) {
  const conflicts: string[] = [];
  const suggestions: RelaxSuggestion[] = [];
  const budget = input.parsed.budgetMax ?? input.budgetMax;
  if (budget !== undefined) {
    conflicts.push(`预算不超过 ¥${budget}`);
    const target = Math.max(100, Math.ceil((budget * 1.5) / 10) * 10);
    suggestions.push({ id: `budget-${target}`, key: "budget", label: `把预算提高到 ¥${target}`, description: "只调整本次人均预算上限", target });
  }
  if (minutesForInput(input) < 180) {
    conflicts.push(`可用时间只有约 ${minutesForInput(input)} 分钟`);
    suggestions.push({ id: "time-two-three-hours", key: "time", label: "把时间增加到 2–3 小时", description: "只延长本次可用时间", target: "two-three-hours" });
  }
  const environment = input.parsed.indoorOutdoor ?? input.indoorOutdoor;
  if (environment !== "any") {
    conflicts.push(environment === "indoor" ? "必须室内" : "必须户外");
    suggestions.push({ id: "environment-any", key: "environment", label: "允许室内外组合方案", description: "只取消本次环境限制", target: "any" });
  }
  const region = input.parsed.region ?? input.region;
  if (region) {
    conflicts.push(`仅考虑“${region}”附近`);
    suggestions.push({ id: "region-any", key: "region", label: "扩大可选区域", description: "只取消本次区域限制", target: "" });
  }
  if (input.parsed.excludedTags.length) {
    conflicts.push(...input.parsed.excludedTags.map((tag) => `排除“${tag}”相关方案`));
    const tag = input.parsed.excludedTags[0];
    suggestions.push({ id: `excluded-${tag}`, key: "excluded_tag", label: `不再排除“${tag}”`, description: "只移除这一项排除条件", target: tag });
  }
  if (input.maxMobilityCost === "low") conflicts.push("只接受低移动成本方案");
  if (input.maxIntensity === "low") conflicts.push("只接受低强度方案");
  if (input.requireCompanionMatch) conflicts.push("方案必须明确适合当前同行人");
  if (input.requiredNovelty === "novel") conflicts.push("方案必须足够新鲜");
  if (!plans.length && !conflicts.length) conflicts.push("当前条件下没有足够匹配的方案");
  return { conflicts: conflicts.slice(0, 5), relaxSuggestions: suggestions.slice(0, 5) };
}

export function createConflictResult(input: DecisionInput, leadingConflicts: string[] = []): RecommendationResult {
  const conflict = buildConflict(input, []);
  return {
    main: null,
    alternatives: [],
    conflicts: [...leadingConflicts, ...conflict.conflicts].slice(0, 5),
    relaxSuggestions: conflict.relaxSuggestions,
  };
}

export function getRecommendations(input: DecisionInput, state: AppState, excludePlanIds: string[] = []): RecommendationResult {
  const personalPlans = state.candidates.filter(candidateCanParticipate).map(planFromCandidate);
  const genericPlans = state.genericPlans?.length ? state.genericPlans.filter((plan) => plan.active !== false) : SEED_PLANS;
  const pool = [...personalPlans, ...genericPlans].filter((plan) => !excludePlanIds.includes(plan.id));
  const hardEligible = pool.filter((plan) => hardPass(plan, input, state));
  const explicitActivity = input.desiredActivity.trim();
  const activityMatches = explicitActivity ? hardEligible.filter((plan) => includesTag(plan, explicitActivity)) : [];
  const eligible = activityMatches.length ? activityMatches : hardEligible;
  const ranked = eligible
    .map((plan) => ({
      plan,
      score: scorePlan(plan, input, state),
      reasons: [] as string[],
      sourceLabel: plan.source === "personal" ? "来自你的候选" : "基于通用方案",
    }))
    .filter((item) => item.score >= (item.plan.source === "personal" ? 50 : 42))
    .sort((a, b) => {
      if (a.plan.source !== b.plan.source) return a.plan.source === "personal" ? -1 : 1;
      return b.score - a.score || a.plan.id.localeCompare(b.plan.id);
    });

  if (!ranked.length) return { main: null, alternatives: [], ...buildConflict(input, eligible) };
  const main = ranked[0];
  main.reasons = recommendationReasons(main, input, state);

  const alternatives = ranked
    .slice(1)
    .filter((item, index, list) => index === list.findIndex((other) => other.plan.components[0] === item.plan.components[0]))
    .slice(0, 2)
    .map((item, index) => ({
      ...item,
      reasons: recommendationReasons(item, input, state),
      differenceLabel: differenceLabel(item, main, index),
    }));

  return { main, alternatives, conflicts: [], relaxSuggestions: [] };
}

export function getGenericFallback(input: DecisionInput, state: AppState): RecommendationItem | null {
  const genericPlans = state.genericPlans?.length ? state.genericPlans.filter((plan) => plan.active !== false) : SEED_PLANS;
  const eligible = genericPlans.filter((plan) => hardPass(plan, input, state)).sort((a, b) => scorePlan(b, input, state) - scorePlan(a, input, state) || a.id.localeCompare(b.id));
  const plan = eligible[0];
  if (!plan) return null;
  const item: RecommendationItem = { plan, score: scorePlan(plan, input, state), reasons: [], sourceLabel: "通用方案 · 具体地点待确认", confidence: "low" };
  item.reasons = recommendationReasons(item, input, state);
  return item;
}

function recommendationReasons(item: RecommendationItem, input: DecisionInput, state: AppState) {
  const reasons = localDecisionAssistant.explainRecommendation(item.plan, input, item.score);
  const matchedPreference = state.preferences.find((preference) => preference.status !== "pending" && preference.direction === "like" && preference.signal && preferenceMatchesPlan(item.plan, preference.signal));
  if (matchedPreference?.signal) return [...new Set([...reasons.slice(0, 2), `符合你已确认的${PREFERENCE_SIGNAL_LABELS[matchedPreference.signal]}偏好`])].slice(0, 3);
  return [...new Set(reasons)].slice(0, 3);
}

function cloneInput(input: DecisionInput): DecisionInput {
  return { ...input, parsed: { ...input.parsed, desiredTags: [...input.parsed.desiredTags], excludedTags: [...input.parsed.excludedTags], labels: [...input.parsed.labels] } };
}

export function adjustInput(input: DecisionInput, reason: RejectionReason, rejectedPlan: LeisurePlan): DecisionAdjustment {
  const next = cloneInput(input);
  if (reason === "too_far") {
    next.maxMobilityCost = "low";
    return { input: next, change: { key: reason, label: "只保留低移动成本方案", before: input.maxMobilityCost ?? "未限制", after: "低移动成本" } };
  }
  if (reason === "too_expensive") {
    const currentBudget = input.parsed.budgetMax ?? input.budgetMax ?? rejectedPlan.budgetMax;
    const loweredBudget = Math.max(0, Math.floor(Math.min(currentBudget, rejectedPlan.budgetMax) * 0.7));
    next.budgetMax = loweredBudget;
    next.parsed.budgetMax = loweredBudget;
    next.parsed.labels = next.parsed.labels.filter((label) => !label.startsWith("预算 ≤"));
    next.parsed.labels.unshift(`预算 ≤ ¥${loweredBudget}`);
    return { input: next, change: { key: reason, label: `预算降至 ¥${loweredBudget} 以内`, before: `¥${currentBudget}`, after: `¥${loweredBudget}` } };
  }
  if (reason === "too_tiring") {
    next.maxIntensity = "low";
    return { input: next, change: { key: reason, label: "只保留低强度方案", before: input.maxIntensity ?? "未限制", after: "低强度" } };
  }
  if (reason === "wrong_type") {
    const rejectedType = rejectedPlan.components[0] ?? rejectedPlan.name;
    if (!next.parsed.excludedTags.includes(rejectedType)) next.parsed.excludedTags.push(rejectedType);
    return { input: next, change: { key: reason, label: `排除“${rejectedType}”类型`, before: "未排除", after: rejectedType } };
  }
  if (reason === "not_for_companion") {
    next.requireCompanionMatch = true;
    return { input: next, change: { key: reason, label: "必须适合当前同行人", before: input.requireCompanionMatch ? "已要求" : "未要求", after: "必须匹配" } };
  }
  if (reason === "not_today") {
    const before = input.timePreset;
    next.timePreset = "weekend-half-day";
    delete next.customMinutes;
    return { input: next, change: { key: reason, label: "改到本周末半日", before, after: "本周末半日" } };
  }
  if (reason === "other") {
    const rejectedType = rejectedPlan.components[0] ?? rejectedPlan.name;
    if (!next.parsed.excludedTags.includes(rejectedType)) next.parsed.excludedTags.push(rejectedType);
    return { input: next, change: { key: reason, label: `换一个活动类型`, before: rejectedType, after: "其他类型" } };
  }
  next.requiredNovelty = "novel";
  return { input: next, change: { key: reason, label: "只保留新鲜体验", before: input.requiredNovelty ?? "未限制", after: "新鲜" } };
}

export function applyRelaxation(input: DecisionInput, suggestion: RelaxSuggestion): DecisionAdjustment {
  const next = cloneInput(input);
  if (suggestion.key === "budget") {
    const before = input.parsed.budgetMax ?? input.budgetMax;
    const target = Number(suggestion.target);
    next.budgetMax = target;
    next.parsed.budgetMax = target;
    next.parsed.labels = next.parsed.labels.filter((label) => !label.startsWith("预算 ≤"));
    next.parsed.labels.unshift(`预算 ≤ ¥${target}`);
    return { input: next, change: { key: suggestion.key, label: suggestion.label, before: before === undefined ? "未设置" : `¥${before}`, after: `¥${target}` } };
  }
  if (suggestion.key === "time") {
    const before = `${minutesForInput(input)} 分钟`;
    next.timePreset = suggestion.target === "two-three-hours" ? "two-three-hours" : "custom";
    if (next.timePreset === "two-three-hours") delete next.customMinutes;
    else next.customMinutes = Number(suggestion.target);
    return { input: next, change: { key: suggestion.key, label: suggestion.label, before, after: `${minutesForInput(next)} 分钟` } };
  }
  if (suggestion.key === "environment") {
    const before = input.parsed.indoorOutdoor ?? input.indoorOutdoor;
    next.indoorOutdoor = "any";
    delete next.parsed.indoorOutdoor;
    return { input: next, change: { key: suggestion.key, label: suggestion.label, before, after: "不限" } };
  }
  if (suggestion.key === "region") {
    const before = input.parsed.region ?? input.region;
    next.region = "";
    delete next.parsed.region;
    return { input: next, change: { key: suggestion.key, label: suggestion.label, before: before || "未设置", after: "不限区域" } };
  }
  const tag = String(suggestion.target ?? "");
  next.parsed.excludedTags = next.parsed.excludedTags.filter((item) => item !== tag);
  return { input: next, change: { key: suggestion.key, label: suggestion.label, before: `排除 ${tag}`, after: "不再排除" } };
}
