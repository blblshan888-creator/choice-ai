import { describe, expect, it } from "vitest";
import { AFTERWORK_SEED_COUNT, SEED_PLANS, WEEKEND_SEED_COUNT } from "@/src/lib/seed-plans";
import { adjustInput, applyRelaxation, candidateCanParticipate, candidateIsRecommendationReady, getRecommendations, scorePlan } from "@/src/lib/recommendation";
import { createEmptyState } from "@/src/lib/storage";
import type { DecisionInput, PersonalCandidate, RejectionReason, RelaxSuggestion } from "@/src/lib/types";

function input(patch: Partial<DecisionInput> = {}): DecisionInput {
  return {
    timePreset: "two-three-hours", mode: "direct", mood: "relax", city: "上海", region: "", companion: "solo",
    indoorOutdoor: "any", desiredActivity: "", freeText: "", parsed: { desiredTags: [], excludedTags: [], labels: [] }, ...patch,
  };
}

function personalCandidate(patch: Partial<PersonalCandidate> = {}): PersonalCandidate {
  return {
    id: "c1", name: "真实咖啡候选", type: "咖啡馆", city: "上海", region: "", budgetMax: 80,
    durationMin: 60, durationMax: 120, intensity: "low", companions: ["solo"], mobilityCost: "low",
    repeatable: false, detailsConfirmedAt: "2026-01-01", status: "want", notes: "适合放松", moodTags: ["relax"],
    indoorOutdoor: "indoor", createdAt: "2026-01-01", updatedAt: "2026-01-01", ...patch,
  };
}

describe("recommendation engine", () => {
  it("ships the PRD seed-library size", () => {
    expect(SEED_PLANS).toHaveLength(36);
    expect(AFTERWORK_SEED_COUNT).toBe(24);
    expect(WEEKEND_SEED_COUNT).toBe(12);
  });

  it("uses deterministic scoring", () => {
    const state = createEmptyState();
    expect(scorePlan(SEED_PLANS[0], input(), state)).toBe(scorePlan(SEED_PLANS[0], input(), state));
  });

  it("prioritizes a matching personal candidate", () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    state.candidates.push(personalCandidate());
    const result = getRecommendations(input({ indoorOutdoor: "indoor" }), state);
    expect(result.main?.plan.source).toBe("personal");
    expect(result.main?.plan.name).toBe("真实咖啡候选");
  });

  it("does not recommend an incomplete personal candidate", () => {
    const state = createEmptyState();
    state.candidates.push(personalCandidate({ durationMin: null, durationMax: null, detailsConfirmedAt: null }));
    expect(candidateIsRecommendationReady(state.candidates[0])).toBe(false);
    expect(candidateCanParticipate(state.candidates[0])).toBe(false);
    expect(getRecommendations(input({ indoorOutdoor: "indoor" }), state).main?.plan.source).toBe("seed");
  });

  it("recommends a visited candidate only when the user marked it repeatable", () => {
    const visited = personalCandidate({ status: "visited", repeatable: false });
    expect(candidateCanParticipate(visited)).toBe(false);
    expect(candidateCanParticipate({ ...visited, repeatable: true })).toBe(true);
    expect(candidateCanParticipate({ ...visited, status: "excluded", repeatable: true })).toBe(false);
  });

  it("returns explicit conflicts instead of violating hard filters", () => {
    const state = createEmptyState();
    const result = getRecommendations(input({ timePreset: "custom", customMinutes: 10, budgetMax: 10, indoorOutdoor: "outdoor" }), state);
    expect(result.main).toBeNull();
    expect(result.conflicts.length).toBeGreaterThan(0);
    expect(result.relaxSuggestions.length).toBeGreaterThan(0);
  });

  it("treats a stated budget ceiling as a hard maximum", () => {
    const state = createEmptyState();
    const result = getRecommendations(input({ budgetMax: 100 }), state);
    expect(result.main?.plan.budgetMax).toBeLessThanOrEqual(100);
    result.alternatives.forEach((item) => expect(item.plan.budgetMax).toBeLessThanOrEqual(100));
  });

  it("uses the explicit activity field as a current-decision preference", () => {
    const state = createEmptyState();
    const result = getRecommendations(input({ desiredActivity: "咖啡", mood: "decide" }), state);
    expect([result.main?.plan.name, ...(result.alternatives ?? []).map((item) => item.plan.name)].join(" ")).toMatch(/咖啡|茶/);
    expect(result.main?.plan.components.some((component) => /咖啡|茶/.test(component))).toBe(true);
  });

  it("limits narrow-mode alternatives to two differentiated options", () => {
    const state = createEmptyState();
    const result = getRecommendations(input({ mode: "narrow" }), state);
    expect(result.alternatives.length).toBeLessThanOrEqual(2);
    result.alternatives.forEach((item) => expect(item.differenceLabel).toBeTruthy());
  });

  it.each<[RejectionReason, keyof DecisionInput, unknown]>([
    ["too_far", "maxMobilityCost", "low"],
    ["too_tiring", "maxIntensity", "low"],
    ["not_for_companion", "requireCompanionMatch", true],
    ["want_novel", "requiredNovelty", "novel"],
  ])("maps %s to one explicit decision constraint", (reason, key, expected) => {
    const original = input({ region: "静安寺", companion: "friends" });
    const adjustment = adjustInput(original, reason, SEED_PLANS[0]);
    expect(adjustment.input[key]).toBe(expected);
    expect(adjustment.input.region).toBe("静安寺");
    expect(adjustment.input.companion).toBe("friends");
    expect(adjustment.change.key).toBe(reason);
  });

  it("lowers only the semantic budget when the recommendation is too expensive", () => {
    const original = input({ budgetMax: 200, parsed: { budgetMax: 180, desiredTags: [], excludedTags: [], labels: ["预算 ≤ ¥180"] } });
    const adjustment = adjustInput(original, "too_expensive", SEED_PLANS[0]);
    expect(adjustment.input.budgetMax).toBe(112);
    expect(adjustment.input.parsed.budgetMax).toBe(112);
    expect(adjustment.input.timePreset).toBe(original.timePreset);
    expect(adjustment.input.indoorOutdoor).toBe(original.indoorOutdoor);
  });

  it("excludes the rejected plan type without excluding the requested activity", () => {
    const original = input({ desiredActivity: "展览", parsed: { desiredTags: ["展览"], excludedTags: [], labels: [] } });
    const adjustment = adjustInput(original, "wrong_type", SEED_PLANS[0]);
    expect(adjustment.input.desiredActivity).toBe("展览");
    expect(adjustment.input.parsed.desiredTags).toEqual(["展览"]);
    expect(adjustment.input.parsed.excludedTags).toEqual([SEED_PLANS[0].components[0]]);
  });

  it.each<[RelaxSuggestion, (value: DecisionInput) => unknown, unknown]>([
    [{ id: "budget-100", key: "budget", label: "提高预算", description: "预算", target: 100 }, (value) => value.parsed.budgetMax, 100],
    [{ id: "time-two-three-hours", key: "time", label: "延长时间", description: "时间", target: "two-three-hours" }, (value) => value.timePreset, "two-three-hours"],
    [{ id: "environment-any", key: "environment", label: "取消环境限制", description: "环境", target: "any" }, (value) => value.indoorOutdoor, "any"],
    [{ id: "region-any", key: "region", label: "扩大区域", description: "区域", target: "" }, (value) => value.region, ""],
    [{ id: "excluded-运动", key: "excluded_tag", label: "移除运动", description: "排除条件", target: "运动" }, (value) => value.parsed.excludedTags, []],
  ])("applies exactly one structured relaxation: $suggestion.key", (suggestion, read, expected) => {
    const original = input({
      timePreset: "one-hour",
      region: "静安寺",
      budgetMax: 50,
      indoorOutdoor: "indoor",
      parsed: { budgetMax: 50, region: "静安寺", indoorOutdoor: "indoor", desiredTags: [], excludedTags: ["运动"], labels: ["预算 ≤ ¥50"] },
    });
    const adjustment = applyRelaxation(original, suggestion);
    expect(read(adjustment.input)).toEqual(expected);
    expect(adjustment.change.key).toBe(suggestion.key);
  });

  it("uses low mobility cost after a too-far rejection without clearing the region", () => {
    const state = createEmptyState();
    const original = input({ region: "静安寺" });
    const adjustment = adjustInput(original, "too_far", SEED_PLANS[0]);
    const result = getRecommendations(adjustment.input, state, [SEED_PLANS[0].id]);
    expect(adjustment.input.region).toBe("静安寺");
    expect(result.main?.plan.mobilityCost).toBe("low");
  });
});
