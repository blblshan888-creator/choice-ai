import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProvider } from "@/src/components/app-provider";
import { AdminPage } from "@/src/features/admin-page";
import { mockPlaces } from "@/src/lib/mock-places";
import { createEmptyState, saveState } from "@/src/lib/storage";

function renderAdmin(withCache = false) {
  const state = createEmptyState();
  if (withCache) {
    state.placeCache = [{
      key: "shanghai-cafe",
      queryLabel: "上海 · cafe",
      places: mockPlaces({ city: "上海", category: "cafe", limit: 3 }),
      fetchedAt: "2026-07-30T09:00:00.000Z",
      expiresAt: "2026-08-01T09:00:00.000Z",
      invalidated: false,
    }];
  }
  saveState(localStorage, state);
  return render(<AppProvider><AdminPage enabled provider="Mock 演示模式" /></AppProvider>);
}

describe("admin page accordions", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("starts collapsed and allows only one complete plan group to stay open", async () => {
    const { container } = renderAdmin();
    await screen.findByRole("heading", { name: "Choice 管理" });
    expect(screen.getByText("24 条方案")).toBeInTheDocument();
    expect(screen.getByText("12 条方案")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("附近热食晚餐 + 随便走走")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /工作日晚/ }));
    expect(await screen.findByDisplayValue("附近热食晚餐 + 随便走走")).toBeInTheDocument();
    expect(container.querySelectorAll(".admin-name")).toHaveLength(24);

    fireEvent.click(screen.getByRole("button", { name: /周末半日/ }));
    expect(await screen.findByDisplayValue("展览 + 咖啡")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("附近热食晚餐 + 随便走走")).not.toBeInTheDocument();
    expect(container.querySelectorAll(".admin-name")).toHaveLength(12);
  });

  it("opens the custom group and focuses a newly created plan", async () => {
    renderAdmin();
    await screen.findByRole("heading", { name: "Choice 管理" });
    fireEvent.click(screen.getByRole("button", { name: "新建" }));
    const nameInput = await screen.findByDisplayValue("新通用方案");
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(screen.getByRole("button", { name: /自定义方案/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps cache details folded until requested and preserves cache actions", async () => {
    renderAdmin(true);
    await screen.findByRole("heading", { name: "Choice 管理" });
    fireEvent.click(screen.getByRole("button", { name: /地点缓存/ }));
    expect(await screen.findByText("1 条本地缓存")).toBeInTheDocument();
    expect(screen.queryByText("演示·转角咖啡")).not.toBeInTheDocument();

    const cacheTrigger = screen.getByRole("button", { name: /上海 · cafe/ });
    fireEvent.click(cacheTrigger);
    expect(await screen.findByText("演示·转角咖啡")).toBeInTheDocument();
    expect(cacheTrigger).toHaveAttribute("aria-expanded", "true");

    fireEvent.change(screen.getByRole("combobox", { name: "演示·转角咖啡 分类" }), { target: { value: "restaurant" } });
    expect(screen.getByRole("combobox", { name: "演示·转角咖啡 分类" })).toHaveValue("restaurant");
    fireEvent.click(screen.getByRole("button", { name: "将 演示·转角咖啡 加入黑名单" }));
    await waitFor(() => expect(screen.queryByText("演示·转角咖啡")).not.toBeInTheDocument());
    expect(within(cacheTrigger).getByText("2 个地点")).toBeInTheDocument();
  });

  it("does not expand a cache entry when invalidating it and shows empty states", async () => {
    const populated = renderAdmin(true);
    await screen.findByRole("heading", { name: "Choice 管理" });
    fireEvent.click(screen.getByRole("button", { name: /地点缓存/ }));
    const cacheTrigger = screen.getByRole("button", { name: /上海 · cafe/ });
    fireEvent.click(screen.getByRole("button", { name: "失效" }));
    expect(cacheTrigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("演示·转角咖啡")).not.toBeInTheDocument();
    expect(within(cacheTrigger).getByText(/已失效/)).toBeInTheDocument();

    populated.unmount();
    localStorage.clear();
    const emptyState = createEmptyState();
    emptyState.genericPlans = [];
    saveState(localStorage, emptyState);
    const { unmount } = render(<AppProvider><AdminPage enabled provider="Mock 演示模式" /></AppProvider>);
    expect(await screen.findByText("0 条方案")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自定义方案/ }));
    expect(await screen.findByText("还没有自定义方案")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /地点缓存/ }));
    expect(await screen.findByText("还没有地点缓存")).toBeInTheDocument();
    unmount();
  });
});
