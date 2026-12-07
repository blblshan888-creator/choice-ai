import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/src/components/app-shell";

const route = vi.hoisted(() => ({ pathname: "/choose" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

afterEach(cleanup);

describe("v1.0 pilot Joy application shell", () => {
  it("uses the official pixel Joy mark without a global fox frame", () => {
    route.pathname = "/choose";
    const { container } = render(<AppShell><p>内容</p></AppShell>);
    expect(screen.queryByTestId("joy-frame")).not.toBeInTheDocument();
    expect(container.querySelector('.brand-link [data-joy-name="乔伊"][data-joy-color="coral"]')).toBeInTheDocument();
    expect(container.querySelector(".app-background")).toBeInTheDocument();
    expect(screen.getByText("v1.0 PILOT")).toBeInTheDocument();
  });

  it("keeps the independent admin shell free of Joy and pixel decoration", () => {
    route.pathname = "/admin";
    const { container } = render(<AppShell><p>管理内容</p></AppShell>);
    expect(screen.queryByTestId("joy-frame")).not.toBeInTheDocument();
    expect(container.querySelector('[data-joy-name="乔伊"]')).not.toBeInTheDocument();
    expect(container.querySelector(".admin-background")).toBeInTheDocument();
    expect(screen.getByText("v1.0 PILOT")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "主导航" })).not.toBeInTheDocument();
  });
});
