import { describe, expect, it } from "vitest";
import { calculateMetrics, feedbackIsEligible } from "@/src/lib/metrics";
import { CORRUPT_BACKUP_KEY, LEGACY_STORAGE_KEY, STORAGE_KEY, createEmptyState, exportState, importState, loadState, parseStoredState } from "@/src/lib/storage";

describe("storage and validation metrics", () => {
  it("parses a valid versioned state", () => {
    const state = createEmptyState();
    expect(parseStoredState(JSON.stringify(state))).toEqual(state);
  });

  it("backs up corrupt data and safely resets", () => {
    const entries = new Map([[STORAGE_KEY, "broken-json"]]);
    const storage = { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value) };
    const state = loadState(storage);
    expect(state.schemaVersion).toBe(2);
    expect(entries.get(CORRUPT_BACKUP_KEY)).toBe("broken-json");
  });

  it("keeps legacy candidates but marks unknown recommendation fields as incomplete", () => {
    const state = createEmptyState();
    (state.candidates as unknown[]).push({ id: "legacy", name: "旧候选", type: "咖啡馆", city: "上海", region: "", budgetMax: 80, status: "want", notes: "", moodTags: ["relax"], indoorOutdoor: "indoor", createdAt: "", updatedAt: "" });
    const parsed = parseStoredState(JSON.stringify(state));
    expect(parsed.candidates[0].name).toBe("旧候选");
    expect(parsed.candidates[0].durationMin).toBeNull();
    expect(parsed.candidates[0].companions).toEqual([]);
    expect(parsed.candidates[0].detailsConfirmedAt).toBeNull();
  });

  it("migrates recognizable legacy personalization and keeps unknown text pending", () => {
    const state = createEmptyState();
    (state.preferences as unknown[]).push(
      { id: "p1", label: "喜欢看展", direction: "like", strength: 2, source: "explicit", confirmedAt: "2026-01-01" },
      { id: "p2", label: "更有生活感", direction: "like", strength: 2, source: "explicit", confirmedAt: "2026-01-01" },
    );
    (state.restrictions as unknown[]).push(
      { id: "r1", label: "不喝酒", scope: "food", confirmedAt: "2026-01-01" },
      { id: "r2", label: "不要太折腾", scope: "general", confirmedAt: "2026-01-01" },
    );
    const parsed = parseStoredState(JSON.stringify(state));
    expect(parsed.preferences[0].signal).toBe("exhibition");
    expect(parsed.preferences[1].signal).toBeNull();
    expect(parsed.restrictions[0].rule).toEqual({ kind: "exclude_tag", value: "酒" });
    expect(parsed.restrictions[1].rule).toBeNull();
    expect(parsed.schemaVersion).toBe(2);
  });

  it("backs up and migrates the v0.1 storage key without overwriting it", () => {
    const legacy = { ...createEmptyState(), schemaVersion: 1, profile: { ...createEmptyState().profile, city: "上海" } };
    const entries = new Map([[LEGACY_STORAGE_KEY, JSON.stringify(legacy)]]);
    const storage = { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value) };
    const state = loadState(storage);
    expect(state.schemaVersion).toBe(2);
    expect(state.profile.city).toBe("上海");
    expect(entries.get(LEGACY_STORAGE_KEY)).toBe(JSON.stringify(legacy));
    expect(entries.get(STORAGE_KEY)).toContain('"schemaVersion":2');
    expect([...entries.keys()].some((key) => key.startsWith("choice-ai:v0.1:backup:"))).toBe(true);
  });

  it("imports exported backups while preserving legacy Joy and room data verbatim", () => {
    const state = createEmptyState();
    state.joyProfile = { nickname: "旧昵称", color: "violet", accessory: "scarf", voice: "playful", customStyle: "旧风格", motionEnabled: false };
    state.souvenirs = [{ id: "legacy-souvenir", scheduleId: "s", choiceId: "c", category: "culture", itemKey: "old", title: "旧纪念", visible: false, featured: true, createdAt: "2026-01-01" }];
    state.roomState = { featuredSouvenirIds: ["legacy-souvenir"], hiddenSouvenirIds: ["legacy-souvenir"] };
    const restored = importState(exportState(state));
    expect(restored.schemaVersion).toBe(2);
    expect(restored.joyProfile).toEqual(state.joyProfile);
    expect(restored.souvenirs).toEqual(state.souvenirs);
    expect(restored.roomState).toEqual(state.roomState);
    expect(restored.settings.joyDensity).toBe("standard");
  });

  it("drops malformed nested execution-guide arrays from imported choices and schedules", () => {
    const state = createEmptyState();
    const malformedGuide = { version: 2, kind: "home", status: "ready", title: "居家方案", summary: "测试", reminders: ["核对忌口"], source: "rules", degradationReason: null, generatedAt: "2026-09-01", steps: [{ id: "step", kind: "home", title: "做饭", instruction: "开始", durationMin: 20, ingredients: ["米饭"], actions: "不是数组" }] };
    (state.choices as unknown[]).push({ id: "choice", guide: malformedGuide });
    (state.schedules as unknown[]).push({ id: "schedule", guideSnapshot: malformedGuide });
    const parsed = parseStoredState(JSON.stringify(state));
    expect(parsed.choices[0].guide).toBeUndefined();
    expect(parsed.schedules[0].guideSnapshot).toBeUndefined();
  });

  it("calculates completion and excludes external cancellations from execution rate", () => {
    const state = createEmptyState();
    state.sessions = [
      { id: "s1", input: {} as never, startedAt: "2026-07-01T10:00:00Z", recommendationShownAt: "2026-07-01T10:00:10Z", completedAt: "2026-07-01T10:02:00Z", outcome: "main", adjustmentCount: 0, rejectionReason: null, valid: true },
      { id: "s2", input: {} as never, startedAt: "2026-07-02T10:00:00Z", recommendationShownAt: "2026-07-02T10:00:10Z", completedAt: "2026-07-02T10:03:00Z", outcome: "none", adjustmentCount: 0, rejectionReason: null, valid: true },
    ];
    state.schedules = [
      { id: "a1", choiceId: "c1", sessionId: "s1", planSnapshot: {} as never, placeSnapshot: null, scheduledFor: "今天", status: "completed", cancellationReason: null, createdAt: "", updatedAt: "", completedAt: "2026-07-01" },
      { id: "a2", choiceId: "c2", sessionId: "s2", planSnapshot: {} as never, placeSnapshot: null, scheduledFor: "今天", status: "cancelled", cancellationReason: "overtime", createdAt: "", updatedAt: "", completedAt: null },
    ];
    const metrics = calculateMetrics(state);
    // A decision is complete when Schedule creation succeeded, even if execution is later cancelled.
    expect(metrics.completionRate).toBe(100);
    expect(metrics.executionRate).toBe(100);
    expect(metrics.activeDays).toBe(2);
  });

  it("prompts for feedback only after two arrangements and a seven-day interval", () => {
    const state = createEmptyState();
    state.schedules = [{ id: "a1", status: "completed" } as never, { id: "a2", status: "completed" } as never];
    expect(feedbackIsEligible(state, new Date("2026-07-20"))).toBe(true);
    state.lastFeedbackPromptAt = "2026-07-18T00:00:00.000Z";
    expect(feedbackIsEligible(state, new Date("2026-07-20"))).toBe(false);
    expect(feedbackIsEligible(state, new Date("2026-07-26"))).toBe(true);
  });
});
