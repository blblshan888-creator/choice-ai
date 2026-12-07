import { describe, expect, it } from "vitest";
import {
  parsePreferenceText,
  parseRestrictionText,
  preferenceMatchesPlan,
  restrictionBlocksPlan,
} from "@/src/lib/personalization";
import { getRecommendations, scorePlan } from "@/src/lib/recommendation";
import { SEED_PLANS } from "@/src/lib/seed-plans";
import { createEmptyState } from "@/src/lib/storage";
import type { DecisionInput } from "@/src/lib/types";

function input(): DecisionInput {
  return { timePreset: "two-three-hours", mode: "direct", mood: "decide", city: "上海", region: "", companion: "solo", indoorOutdoor: "any", desiredActivity: "", freeText: "", parsed: { desiredTags: [], excludedTags: [], labels: [] } };
}

describe("structured personalization", () => {
  it.each([
    ["想要安静一点", "quiet"],
    ["喜欢低强度", "low_intensity"],
    ["喜欢看展", "exhibition"],
    ["希望多尝鲜", "novel"],
  ])("maps preference text %s to %s", (text, expected) => {
    expect(parsePreferenceText(text).signal).toBe(expected);
  });

  it("keeps unknown preference text pending", () => {
    expect(parsePreferenceText("更有生活感").signal).toBeNull();
  });

  it.each([
    ["不喝酒", { kind: "exclude_tag", value: "酒" }],
    ["不吃辣", { kind: "exclude_tag", value: "辣" }],
    ["不能长时间步行", { kind: "avoid_long_walk" }],
    ["必须室内", { kind: "environment", value: "indoor" }],
  ])("maps restriction text %s", (text, expected) => {
    expect(parseRestrictionText(text).rule).toEqual(expected);
  });

  it("matches low intensity from the plan field rather than display text", () => {
    expect(preferenceMatchesPlan(SEED_PLANS.find((plan) => plan.id === "afterwork_005")!, "low_intensity")).toBe(true);
    expect(preferenceMatchesPlan(SEED_PLANS.find((plan) => plan.id === "afterwork_003")!, "low_intensity")).toBe(false);
  });

  it("filters alcohol and long-walk plans with explicit mappings", () => {
    const bar = SEED_PLANS.find((plan) => plan.id === "afterwork_014")!;
    const walk = SEED_PLANS.find((plan) => plan.id === "weekend_003")!;
    expect(restrictionBlocksPlan(bar, { kind: "exclude_tag", value: "酒" })).toBe(true);
    expect(restrictionBlocksPlan(walk, { kind: "avoid_long_walk" })).toBe(true);
  });

  it("does not treat every food plan as spicy", () => {
    const ordinaryDinner = SEED_PLANS.find((plan) => plan.id === "afterwork_015")!;
    expect(restrictionBlocksPlan(ordinaryDinner, { kind: "exclude_tag", value: "辣" })).toBe(false);
  });

  it("applies likes and dislikes only to the long-term share of preference scoring", () => {
    const plan = SEED_PLANS.find((item) => item.id === "afterwork_004")!;
    const neutral = createEmptyState();
    const liked = createEmptyState();
    liked.preferences.push({ id: "p1", label: "低强度", direction: "like", signal: "low_intensity", strength: 2, source: "explicit", confirmedAt: "2026-01-01" });
    const disliked = createEmptyState();
    disliked.preferences.push({ id: "p2", label: "低强度", direction: "dislike", signal: "low_intensity", strength: 2, source: "explicit", confirmedAt: "2026-01-01" });
    expect(scorePlan(plan, input(), liked)).toBeGreaterThan(scorePlan(plan, input(), neutral));
    expect(scorePlan(plan, input(), disliked)).toBeLessThan(scorePlan(plan, input(), neutral));
  });

  it("hard-filters confirmed rules and explains one confirmed long-term preference", () => {
    const state = createEmptyState();
    state.preferences.push({ id: "p1", label: "低强度", direction: "like", signal: "low_intensity", strength: 2, source: "explicit", confirmedAt: "2026-01-01" });
    state.restrictions.push({ id: "r1", label: "不能走太久", scope: "mobility", rule: { kind: "avoid_long_walk" }, confirmedAt: "2026-01-01" });
    const result = getRecommendations(input(), state);
    expect(result.main?.reasons.some((reason) => reason.includes("已确认的低强度偏好"))).toBe(true);
    for (const item of [result.main, ...result.alternatives]) {
      if (item) expect(restrictionBlocksPlan(item.plan, { kind: "avoid_long_walk" })).toBe(false);
    }
  });
});
