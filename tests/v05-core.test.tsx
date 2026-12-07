import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppProvider, useApp } from "@/src/components/app-provider";
import { JoyAvatar } from "@/src/components/joy-companion";
import { localDecisionAssistant } from "@/src/lib/assistant";
import { feedbackIsEligible } from "@/src/lib/metrics";
import { mockPlaces } from "@/src/lib/mock-places";
import { enrichPlaceRoute, locationPrecisionNotice, placeCacheKey } from "@/src/lib/place-client";
import { getRecommendations } from "@/src/lib/recommendation";
import { createEmptyState } from "@/src/lib/storage";
import type { DecisionInput } from "@/src/lib/types";

const input: DecisionInput = { timePreset: "two-three-hours", mode: "direct", mood: "decide", city: "上海", region: "", companion: "solo", indoorOutdoor: "any", desiredActivity: "", freeText: "", parsed: { desiredTags: [], excludedTags: [], labels: [] } };

describe("v0.5 core behavior", () => {
  beforeEach(() => localStorage.clear());

  it("marks unknown natural language as a low-confidence tag", () => {
    const parsed = localDecisionAssistant.parseDecisionText("想找一个有生活感的地方");
    expect(parsed.tags?.[0]).toMatchObject({ confidence: "low", confirmed: false });
  });

  it("returns clearly labelled deterministic mock places without invented live facts", () => {
    const places = mockPlaces({ city: "上海", category: "cafe", origin: { lng: 121.47, lat: 31.23 } });
    expect(places).toHaveLength(3);
    expect(places[0].name).toContain("演示");
    expect(places[0].openStatus).toBeNull();
    expect(places[0].rating).toBeNull();
  });

  it("explains city and area search precision without inventing a route", () => {
    expect(locationPrecisionNotice({ ...input, locationScope: "city" })).toContain("仅按上海搜索");
    expect(locationPrecisionNotice({ ...input, locationScope: "area", region: "静安寺", locationLabel: "静安寺" })).toContain("无法计算准确路程");
    expect(locationPrecisionNotice({ ...input, locationScope: "current", origin: { lng: 121.47, lat: 31.23 } })).toBeNull();
  });

  it("uses only a coarse location bucket in persistent place-cache keys", () => {
    const key = placeCacheKey({ ...input, locationScope: "current", origin: { lng: 121.4737, lat: 31.2304 } }, "cafe");
    expect(key).toContain('"originBucket":{"lng":121.47,"lat":31.23}');
    expect(key).not.toContain("121.4737");
    expect(key).not.toContain("31.2304");
  });

  it("fills route facts only when both origin and destination are available", async () => {
    const place = mockPlaces({ city: "上海", category: "cafe" })[0];
    const request = async () => new Response(JSON.stringify({ distanceM: 1350, durationMin: 18 }), { status: 200, headers: { "content-type": "application/json" } });
    const enriched = await enrichPlaceRoute(place, { ...input, origin: { lng: 121.47, lat: 31.23 }, locationScope: "current" }, request);
    expect(enriched).toMatchObject({ distanceM: 1350, travelTimeMin: 18 });
    expect(await enrichPlaceRoute(place, { ...input, locationScope: "city" }, request)).toEqual(place);
  });

  it("respects feedback pause and mature-user cadence", () => {
    const state = createEmptyState();
    state.schedules = [{ status: "completed" } as never, { status: "completed" } as never];
    state.settings.feedbackPausedUntil = "2026-08-20T00:00:00.000Z";
    expect(feedbackIsEligible(state, new Date("2026-08-01"))).toBe(false);
    state.settings.feedbackPausedUntil = null;
    state.lastFeedbackPromptAt = "2026-07-28T00:00:00.000Z";
    expect(feedbackIsEligible(state, new Date("2026-08-01"))).toBe(false);
  });

  it("renders every critical Joy state with an accessible label", () => {
    const { rerender } = render(<JoyAvatar state="search" variant="status"/>);
    expect(screen.getByRole("img", { name: /search/ })).toBeInTheDocument();
    rerender(<JoyAvatar state="error" variant="status"/>);
    expect(screen.getByRole("img", { name: /error/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /error/ })).toHaveAttribute("data-joy-color", "coral");
  });

  it("creates a schedule atomically and never generates a souvenir after execution", async () => {
    function Harness() {
      const app = useApp();
      return <><button onClick={() => { const decisionInput = { ...input, origin: { lng: 121.4737, lat: 31.2304 }, locationScope: "current" as const }; app.createDecision(decisionInput, getRecommendations(decisionInput, app.state)); }}>创建决策</button><button onClick={() => { const session = app.state.sessions[0]; if (session?.result?.main) app.completeDecision(session.id, { ...session.result.main, guide: { version: 2, replacementCount: 0, kind: "home", status: "ready", title: session.result.main.plan.name, summary: session.result.main.plan.description, steps: [{ id: "test-step", kind: "home", title: "测试指引", instruction: "完成测试指引", durationMin: 20, actions: ["第一步", "第二步", "第三步"] }], reminders: [], source: "rules", degradationReason: null, generatedAt: new Date().toISOString() } }, "main"); }}>确认选择</button><button onClick={() => app.state.schedules[0] && app.updateSchedule(app.state.schedules[0].id, "completed")}>确认执行</button><output>{app.state.schedules.length}:{app.state.souvenirs.length}</output></>;
    }
    render(<AppProvider><Harness/></AppProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "创建决策" }));
    fireEvent.click(await screen.findByRole("button", { name: "确认选择" }));
    await waitFor(() => expect(screen.getByText("1:0")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "确认执行" }));
    await waitFor(() => expect(screen.getByText("1:0")).toBeInTheDocument());
    const persisted = JSON.parse(localStorage.getItem("choice-ai:v0.5:state") ?? "{}");
    expect(persisted.sessions.every((session: { input?: { origin?: unknown } }) => !session.input?.origin)).toBe(true);
  });
});
