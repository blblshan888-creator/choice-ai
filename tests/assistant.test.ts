import { describe, expect, it } from "vitest";
import { detectDecisionMode, extractDecisionCandidates, localDecisionAssistant } from "@/src/lib/assistant";
import { createEmptyState } from "@/src/lib/storage";

describe("localDecisionAssistant", () => {
  it("detects direct, narrow, and compare modes without treating a normal sentence as candidates", () => {
    expect(detectDecisionMode({ freeText: "没想法，你定", desiredActivity: "" }).mode).toBe("direct");
    expect(detectDecisionMode({ freeText: "给我几个方向，帮我筛一筛", desiredActivity: "" }).mode).toBe("narrow");
    expect(detectDecisionMode({ freeText: "候选餐厅 A\n候选展览 B", desiredActivity: "" }).mode).toBe("compare");
    expect(extractDecisionCandidates("今天有点累，想在附近找个安静的室内活动，人均 100 以内")).toEqual([]);
  });
  it("extracts constraints that change filtering or ranking", () => {
    const parsed = localDecisionAssistant.parseDecisionText("今天下雨，预算 100 以内，不吃辣，想看电影，20 分钟以内");
    expect(parsed.budgetMax).toBe(100);
    expect(parsed.indoorOutdoor).toBe("indoor");
    expect(parsed.maxTravelMinutes).toBe(20);
    expect(parsed.excludedTags).toContain("辣");
    expect(parsed.desiredTags).toContain("电影");
    expect(parsed.labels.length).toBeLessThanOrEqual(5);
  });

  it("structures a candidate without inventing unknown facts", () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    state.profile.defaultRegion = "静安寺";
    const draft = localDecisionAssistant.structureCandidate("朋友推荐：安福路新开的咖啡馆，适合聊天", state.profile);
    expect(draft.city).toBe("上海");
    expect(draft.type).toBe("咖啡馆");
    expect(draft.notes).toContain("朋友推荐");
    expect(draft.budgetMax).toBeNull();
    expect(draft.durationMin).toBeNull();
    expect(draft.intensity).toBeNull();
    expect(draft.companions).toEqual([]);
    expect(draft.mobilityCost).toBeNull();
  });

  it("keeps the candidate name short when the source text includes details", () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    const draft = localDecisionAssistant.structureCandidate("朋友推荐：安福路安静咖啡馆，在静安寺附近，适合聊天", state.profile);
    expect(draft.name).toBe("安福路安静咖啡馆");
    expect(draft.region).toBe("静安寺");
  });

  it("extracts recommendation fields only when they are explicit", () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    const draft = localDecisionAssistant.structureCandidate("周末和朋友去附近的手作店，约 2 小时，人均 180，低强度", state.profile);
    expect(draft.budgetMax).toBe(180);
    expect(draft.durationMin).toBe(120);
    expect(draft.durationMax).toBe(120);
    expect(draft.intensity).toBe("low");
    expect(draft.companions).toEqual(["friends"]);
    expect(draft.mobilityCost).toBe("low");
  });

  it("extracts the place before nearby instead of the following description", () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    const draft = localDecisionAssistant.structureCandidate("朋友推荐：静安寺附近的安静咖啡馆，适合一个人", state.profile);
    expect(draft.region).toBe("静安寺");
  });
});
