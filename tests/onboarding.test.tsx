import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppProvider } from "@/src/components/app-provider";
import { Onboarding } from "@/src/components/onboarding";
import { STORAGE_KEY } from "@/src/lib/storage";

describe("onboarding", () => {
  beforeEach(() => localStorage.clear());

  it("completes the one-step city initialization with the official Joy", async () => {
    render(<AppProvider><Onboarding /></AppProvider>);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "上海" }));
    fireEvent.click(screen.getByRole("button", { name: /开始选择/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(localStorage.getItem(STORAGE_KEY)).toContain("上海");
    expect(localStorage.getItem(STORAGE_KEY)).toContain('"schemaVersion":2');
  });
});
