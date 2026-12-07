import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProvider } from "@/src/components/app-provider";
import { PreferenceRules, RestrictionRules } from "@/src/components/personalization-rules";
import { MyChoicePage } from "@/src/features/my-choice-page";
import { SEED_PLANS } from "@/src/lib/seed-plans";
import { STORAGE_KEY, createEmptyState } from "@/src/lib/storage";

afterEach(cleanup);

describe("personalization rules UI", () => {
  beforeEach(() => {
    localStorage.clear();
    const state = createEmptyState();
    state.profile.city = "上海";
    state.profile.onboardingCompletedAt = "2026-01-01T00:00:00.000Z";
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  });

  it("adds quick preferences, confirms free text, switches direction, edits and deletes", async () => {
    render(<AppProvider><PreferenceRules /></AppProvider>);
    await screen.findByText("还没有已确认的长期偏好");
    fireEvent.click(screen.getByRole("button", { name: "添加低强度喜欢偏好" }));
    expect(await screen.findByText("已确认：低强度")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "不喜欢" }));
    fireEvent.change(screen.getByPlaceholderText(/喜欢看展/), { target: { value: "太拥挤的地方" } });
    fireEvent.click(screen.getByRole("button", { name: "解析偏好" }));
    expect(screen.getByText(/无法可靠识别/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "确认并启用" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("偏好类型"), { target: { value: "social" } });
    fireEvent.click(screen.getByRole("button", { name: "确认并启用" }));
    expect(await screen.findByText("不喜欢 · 太拥挤的地方")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "编辑偏好 低强度" }));
    fireEvent.change(screen.getByLabelText("偏好名称"), { target: { value: "轻松一点" } });
    fireEvent.click(screen.getByRole("button", { name: "确认并启用" }));
    expect(await screen.findByText("喜欢 · 轻松一点")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "删除偏好 轻松一点" }));
    await waitFor(() => expect(screen.queryByText("喜欢 · 轻松一点")).not.toBeInTheDocument());
  });

  it("confirms structured restrictions and marks unknown legacy rules pending", async () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    state.profile.onboardingCompletedAt = "2026-01-01";
    (state.restrictions as unknown[]).push({ id: "legacy", label: "不要太折腾", scope: "general", confirmedAt: "2026-01-01" });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    render(<AppProvider><RestrictionRules /></AppProvider>);
    expect(await screen.findByText("待确认：暂不参与过滤")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "添加限制 不能走太久" }));
    expect(await screen.findByText("已启用：避免长距离步行")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "编辑限制 不要太折腾" }));
    fireEvent.change(screen.getByLabelText("限制类型"), { target: { value: "max_mobility" } });
    fireEvent.click(screen.getByRole("button", { name: "确认并启用" }));
    expect(await screen.findByText("已启用：最高低移动成本")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "删除限制 不要太折腾" }));
    await waitFor(() => expect(screen.queryByText("不要太折腾")).not.toBeInTheDocument());
  });

  it("does not create long-term memory until feedback selects a concrete feature", async () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    state.profile.onboardingCompletedAt = "2026-01-01";
    state.arrangements.push({ id: "a1", choiceId: "c1", plan: SEED_PLANS[3], plannedFor: "今天", status: "completed", cancellationReason: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    render(<AppProvider><MyChoicePage /></AppProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "这次体验怎么样？" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "满意" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /以后也可以这样推荐/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "保存反馈" }));
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
      expect(saved.preferences).toHaveLength(0);
      expect(saved.feedback[0].rememberPreference).toBe(false);
    });
  });

  it("creates one feedback preference after the user explicitly selects a verifiable feature", async () => {
    const state = createEmptyState();
    state.profile.city = "上海";
    state.profile.onboardingCompletedAt = "2026-01-01";
    state.arrangements.push({ id: "a2", choiceId: "c2", plan: SEED_PLANS[3], plannedFor: "今天", status: "completed", cancellationReason: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    render(<AppProvider><MyChoicePage /></AppProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "这次体验怎么样？" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "满意" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /以后也可以这样推荐/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "低强度" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "保存反馈" }));
    fireEvent.click(await screen.findByRole("button", { name: "个性化" }));
    expect(await screen.findByText("已确认：低强度")).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.feedback[0].rememberedPreferenceSignal).toBe("low_intensity");
  });
});
