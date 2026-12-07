import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "@/src/components/app-provider";
import { ChoosePage } from "@/src/features/choose-page";
import { createEmptyState, saveState } from "@/src/lib/storage";

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), params: new URLSearchParams() }));
const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, "geolocation");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push, replace: navigation.replace }),
  useSearchParams: () => navigation.params,
}));

function initializedState() {
  const state = createEmptyState();
  state.profile.city = "上海";
  state.profile.onboardingCompletedAt = "2026-08-03T00:00:00.000Z";
  return state;
}

describe("v0.6 low-choice-cost flow", () => {
  beforeEach(() => { localStorage.clear(); navigation.push.mockClear(); navigation.replace.mockClear(); navigation.params = new URLSearchParams(); saveState(localStorage, initializedState()); });
  afterEach(() => {
    cleanup(); vi.unstubAllGlobals();
    if (originalGeolocation) Object.defineProperty(navigator, "geolocation", originalGeolocation);
    else delete (navigator as unknown as Record<string, unknown>).geolocation;
  });

  it("removes the three mode cards and automatically detects narrow and compare intent", async () => {
    render(<AppProvider><ChoosePage/></AppProvider>);
    expect(await screen.findByRole("heading", { name: "这次想怎么选？" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /这次全交给你/ })).not.toBeInTheDocument();
    const prompt = screen.getByPlaceholderText(/今天有点累/);
    fireEvent.change(prompt, { target: { value: "给我几个方向，帮我筛一筛" } });
    expect(screen.getByTestId("detected-mode")).toHaveTextContent("先筛出几个方向");
    fireEvent.change(prompt, { target: { value: "候选餐厅 A\n候选展览 B" } });
    expect(screen.getByTestId("detected-mode")).toHaveTextContent("比较 2–4 个候选");
    expect(await screen.findByRole("heading", { name: "把纠结项放进来" })).toBeInTheDocument();
  });

  it("keeps manual mode override inside more conditions", async () => {
    render(<AppProvider><ChoosePage/></AppProvider>);
    await screen.findByRole("heading", { name: "这次想怎么选？" });
    expect(screen.queryByLabelText("决定方式")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "地点、同行人与更多条件" }));
    fireEvent.change(screen.getByLabelText("决定方式"), { target: { value: "compare" } });
    expect(screen.getByTestId("detected-mode")).toHaveTextContent("你已手动指定决定方式");
  });

  it("requires an explicit time and confirms constraints before creating a decision", async () => {
    render(<AppProvider><ChoosePage/></AppProvider>);
    await screen.findByRole("heading", { name: "这次想怎么选？" });
    fireEvent.click(screen.getByRole("button", { name: "让乔伊帮我选" }));
    expect(screen.getByRole("alert")).toHaveTextContent("先选择可用时间");
    fireEvent.click(screen.getByRole("button", { name: "2–3 小时" }));
    fireEvent.click(screen.getByRole("button", { name: "让乔伊帮我选" }));
    fireEvent.click(await screen.findByRole("button", { name: /仅按上海搜索/ }));
    expect(await screen.findByRole("heading", { name: "确认本次决策条件" })).toBeInTheDocument();
    expect(navigation.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认条件，开始搜索" }));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith(expect.stringMatching(/^\/choose\/result\//)));
  });

  it("requests a fresh high-accuracy position and shows resolved address and accuracy", async () => {
    let requestedOptions: PositionOptions | undefined;
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
      getCurrentPosition(success: PositionCallback, _error?: PositionErrorCallback | null, options?: PositionOptions) {
        requestedOptions = options;
        success({ coords: { latitude: 31.2304, longitude: 121.4737, accuracy: 18, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() } as GeolocationPosition);
      },
    } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ point: { lng: 121.478223, lat: 31.228221 }, label: "上海市黄浦区人民广场附近", formattedAddress: "上海市黄浦区人民广场附近", city: "上海市", district: "黄浦区", adcode: "310101", accuracyM: 18, provider: "amap", coordinateSystem: "gcj02", degraded: false, degradationReason: null }) }));
    render(<AppProvider><ChoosePage/></AppProvider>);
    await screen.findByRole("heading", { name: "这次想怎么选？" });
    fireEvent.click(screen.getByRole("button", { name: "2–3 小时" }));
    fireEvent.click(screen.getByRole("button", { name: "让乔伊帮我选" }));
    fireEvent.click(await screen.findByRole("button", { name: "使用本次当前位置" }));
    expect(await screen.findByRole("heading", { name: "确认本次决策条件" })).toBeInTheDocument();
    expect(requestedOptions).toEqual({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    expect(screen.getByText("地点 · 上海市黄浦区人民广场附近")).toBeInTheDocument();
    expect(screen.getByText("定位精度 · 浏览器报告约 ±18 米")).toBeInTheDocument();
  });

  it("clears history without deleting candidates or confirmed preferences", async () => {
    const state = initializedState();
    state.sessions = [{ id: "session", input: { timePreset: "one-hour", mode: "direct", mood: "decide", city: "上海", region: "", companion: "solo", indoorOutdoor: "any", desiredActivity: "", freeText: "", parsed: { desiredTags: [], excludedTags: [], labels: [] } }, phase: "ended", startedAt: "", recommendationShownAt: "", completedAt: null, endedAt: "", outcome: "none", adjustmentCount: 0, relaxationCount: 0, rejectionReason: null, valid: true, result: null }];
    state.candidates = [{ id: "candidate", name: "保留候选", type: "咖啡馆", city: "上海", region: "", budgetMax: null, durationMin: null, durationMax: null, intensity: null, companions: [], mobilityCost: null, repeatable: false, detailsConfirmedAt: null, status: "want", source: "manual", placeRef: null, isCommon: false, notes: "", moodTags: ["decide"], indoorOutdoor: "indoor", createdAt: "", updatedAt: "" }];
    saveState(localStorage, state);
    function Harness() { const app = useApp(); return <><button onClick={app.clearHistory}>清理</button><output>{app.state.sessions.length}:{app.state.candidates.length}</output></>; }
    render(<AppProvider><Harness/></AppProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "清理" }));
    await waitFor(() => expect(screen.getByText("0:1")).toBeInTheDocument());
  });
});
