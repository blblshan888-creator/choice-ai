import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProvider } from "@/src/components/app-provider";
import { CandidatesPage } from "@/src/features/candidates-page";
import { STORAGE_KEY, createEmptyState } from "@/src/lib/storage";

afterEach(cleanup);

describe("personal candidates", () => {
  beforeEach(() => {
    localStorage.clear();
    const state = createEmptyState();
    state.profile.city = "上海";
    state.profile.onboardingCompletedAt = "2026-01-01T00:00:00.000Z";
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  });

  it("saves an incomplete candidate without allowing it into recommendations", async () => {
    render(<AppProvider><CandidatesPage /></AppProvider>);
    const source = await screen.findByLabelText("名称或推荐文字");
    fireEvent.change(source, { target: { value: "朋友推荐：安福路咖啡馆" } });
    fireEvent.click(screen.getByRole("button", { name: /帮我整理一下/ }));
    expect(screen.getByText(/仍可保存，但补齐/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认保存" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "安福路咖啡馆" })).toBeInTheDocument());
    expect(screen.getByText("待补充推荐信息")).toBeInTheDocument();
    expect(screen.getByText(/这条候选才会被推荐/)).toBeInTheDocument();
  });

  it("edits and deletes candidates through the shared pixel dialog system", async () => {
    render(<AppProvider><CandidatesPage /></AppProvider>);
    fireEvent.change(await screen.findByLabelText("名称或推荐文字"), { target: { value: "朋友推荐：安福路咖啡馆" } });
    fireEvent.click(screen.getByRole("button", { name: /帮我整理一下/ }));
    fireEvent.click(screen.getByRole("button", { name: "确认保存" }));
    await screen.findByRole("heading", { name: "安福路咖啡馆" });

    fireEvent.click(screen.getByRole("button", { name: "编辑 安福路咖啡馆" }));
    const editDialog = screen.getByRole("dialog", { name: "安福路咖啡馆" });
    expect(editDialog).toHaveTextContent("CANDIDATE EDIT");
    fireEvent.click(screen.getByRole("button", { name: "返回" }));

    fireEvent.click(screen.getByRole("button", { name: "删除 安福路咖啡馆" }));
    const deleteDialog = screen.getByRole("dialog", { name: "删除这个候选？" });
    expect(deleteDialog).toHaveTextContent("CANDIDATE DATA");
    fireEvent.click(screen.getByRole("button", { name: "返回" }));
    expect(screen.getByRole("heading", { name: "安福路咖啡馆" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "删除 安福路咖啡馆" }));
    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "安福路咖啡馆" })).not.toBeInTheDocument());
  });
});
