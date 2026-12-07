import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { explainWithAi, guideWithAi, parseDecisionWithAi } from "@/src/server/decision-ai";
import type { AssistantExplainRequest, AssistantGuideRequest } from "@/src/lib/types";

const previousKey = process.env.DASHSCOPE_API_KEY;
describe("Qwen decision assistant boundary", () => {
  beforeEach(() => { process.env.DASHSCOPE_API_KEY = "server-only-test-key"; });
  afterEach(() => { vi.unstubAllGlobals(); if (previousKey === undefined) delete process.env.DASHSCOPE_API_KEY; else process.env.DASHSCOPE_API_KEY = previousKey; });

  it("accepts structured constraints without sending unrelated personal context", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ budgetMax: 100, region: "静安寺", desiredTags: ["咖啡"], excludedTags: [], labels: ["预算 ≤ ¥100", "静安寺"], tags: [] }) } }] }) });
    vi.stubGlobal("fetch", fetchMock);
    const result = await parseDecisionWithAi("静安寺附近找咖啡，人均100以内");
    expect(result).toMatchObject({ provider: "qwen", degraded: false, parsed: { budgetMax: 100, region: "静安寺" } });
    const sent = String(fetchMock.mock.calls[0]?.[1]?.body);
    expect(sent).toContain("静安寺附近找咖啡");
    expect(sent).not.toContain("inviteId"); expect(sent).not.toContain("location");
  });

  it("falls back to local rules after invalid model output", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: "not-json" } }] }) }));
    const result = await parseDecisionWithAi("预算不超过120，想看展");
    expect(result.provider).toBe("local"); expect(result.degraded).toBe(true); expect(result.parsed.budgetMax).toBe(120);
  });

  it("rejects invented numeric facts in rewritten reasons", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ reasons: ["步行5分钟即可到达"] }) } }] }) }));
    const request: AssistantExplainRequest = { plan: { name: "室内咖啡", description: "安静坐一会儿", durationMin: 60, durationMax: 120, budgetMin: 20, budgetMax: 80, intensity: "low", indoorOutdoor: "indoor", components: ["咖啡"] }, input: { timePreset: "two-three-hours", mood: "relax", companion: "solo", indoorOutdoor: "indoor", desiredActivity: "咖啡", parsed: { desiredTags: ["咖啡"], excludedTags: [], labels: [] } }, groundedReasons: ["适合一个人放松"] };
    const result = await explainWithAi(request);
    expect(result).toMatchObject({ provider: "local", degraded: true, reasons: ["适合一个人放松"] });
  });

  it("validates a 3-to-5 step home recipe and never sends location facts", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ title: "青椒肉丝", ingredients: ["青椒", "猪肉"], actions: ["切好食材", "炒熟肉丝", "加入青椒调味"], reminders: ["肉类彻底加热并核对过敏"], durationMin: 25 }) } }] }) }));
    const request: AssistantGuideRequest = { plan: { name: "回家做一道新菜", description: "只做一道菜", durationMin: 60, durationMax: 90, budgetMin: 30, budgetMax: 100, components: ["烹饪"] }, context: { mood: "treat", companion: "solo", excludedTags: [] } };
    const result = await guideWithAi(request);
    expect(result).toMatchObject({ provider: "qwen", title: "青椒肉丝" });
    const sent = String((fetch as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]?.body);
    expect(sent).not.toContain("location"); expect(sent).not.toContain("inviteId"); expect(sent).not.toContain("address");
  });

  it("falls back to a different built-in recipe after invalid output", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: "{}" } }] }) }));
    const request: AssistantGuideRequest = { plan: { name: "回家做一道新菜", description: "只做一道菜", durationMin: 60, durationMax: 90, budgetMin: 30, budgetMax: 100, components: ["烹饪"] }, context: { mood: "treat", companion: "solo", excludedTags: ["鸡蛋"] }, previousTitle: "菌菇豆腐烩饭" };
    const result = await guideWithAi(request);
    expect(result).toMatchObject({ provider: "rules", degraded: true, title: "清炒时蔬盖饭" });
    expect(result.actions.length).toBeGreaterThanOrEqual(3);
  });

  it("rejects excluded ingredients anywhere in model output and never sends plan address text", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ title: "家常炒饭", ingredients: ["米饭", "花生"], actions: ["炒熟米饭", "加入花生", "完成装盘"], reminders: ["彻底加热并核对过敏"], durationMin: 25 }) } }] }) });
    vi.stubGlobal("fetch", fetchMock);
    const request: AssistantGuideRequest = { plan: { name: "回家做一道新菜", description: "上海市静安区测试路88号", durationMin: 60, durationMax: 90, budgetMin: 30, budgetMax: 100, components: ["烹饪"] }, context: { mood: "treat", companion: "solo", excludedTags: ["花生过敏"] }, previousTitle: "上海市静安区测试路99号" };
    const result = await guideWithAi(request);
    expect(result).toMatchObject({ available: true, provider: "rules" });
    expect(result.ingredients.join(" ")).not.toContain("花生");
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).not.toContain("测试路88号");
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).not.toContain("测试路99号");
  });

  it("returns unavailable rather than bypassing exclusions when every safe fallback is blocked", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: "{}" } }] }) }));
    const request: AssistantGuideRequest = { plan: { name: "回家做一道新菜", description: "只做一道菜", durationMin: 60, durationMax: 90, budgetMin: 30, budgetMax: 100, components: ["烹饪"] }, context: { mood: "treat", companion: "solo", excludedTags: ["鸡蛋", "菌菇", "豆腐", "时蔬"] } };
    expect(await guideWithAi(request)).toMatchObject({ available: false, provider: "rules" });
  });

  it("understands common food-exclusion synonyms when selecting a fallback recipe", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: "{}" } }] }) }));
    const request: AssistantGuideRequest = { plan: { name: "回家做一道新菜", description: "只做一道菜", durationMin: 60, durationMax: 90, budgetMin: 30, budgetMax: 100, components: ["烹饪"] }, context: { mood: "treat", companion: "solo", excludedTags: ["蛋类", "蘑菇", "豆制品", "时蔬"] } };
    expect(await guideWithAi(request)).toMatchObject({ available: false, provider: "rules" });
  });
});
