import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProvider } from "@/src/components/app-provider";
import { JoyAvatar, JoyContextBlock } from "@/src/components/joy-companion";
import { STORAGE_KEY, createEmptyState } from "@/src/lib/storage";
import type { JoyState, JoyVariant } from "@/src/lib/types";

const STATES: JoyState[] = ["idle", "input", "parse", "search", "result", "conflict", "confirm", "error"];
const VARIANTS: JoyVariant[] = ["inline", "status", "conclusion"];

afterEach(cleanup);

describe("official Joy components", () => {
  beforeEach(() => localStorage.clear());

  it("renders all states and variants with the fixed official identity", () => {
    for (const state of STATES) for (const variant of VARIANTS) {
      const { unmount } = render(<JoyAvatar state={state} variant={variant}/>);
      const joy = screen.getByRole("img");
      expect(joy).toHaveAttribute("data-joy-name", "乔伊");
      expect(joy).toHaveAttribute("data-joy-color", "coral");
      expect(joy).toHaveAttribute("data-joy-style", "official-pixel");
      expect(joy).toHaveAttribute("data-joy-state", state);
      expect(joy).toHaveAttribute("data-joy-variant", variant);
      const asset = joy.querySelector("img");
      expect(asset).toHaveAttribute("src", `/joy/joy-${state}.png`);
      expect(asset).toHaveAttribute("width", "256");
      expect(asset).toHaveAttribute("height", "256");
      expect(asset).toHaveAttribute("draggable", "false");
      unmount();
    }
  });

  it("falls back to idle for an invalid runtime state", () => {
    render(<JoyAvatar state={"unknown" as JoyState} variant="status"/>);
    expect(screen.getByRole("img")).toHaveAttribute("data-joy-state", "idle");
  });

  it("renders the compact pixel brand avatar without a global fox frame", () => {
    const { container } = render(<JoyAvatar state="idle" variant="inline" size="xs" decorative/>);
    expect(container.querySelector(".joy-xs")).toHaveAttribute("data-joy-color", "coral");
    expect(container.querySelector(".joy-pixel")).toBeInTheDocument();
    expect(container.querySelector(".joy-frame")).not.toBeInTheDocument();
  });

  it("ignores legacy profile appearance and supports decorative accessibility", async () => {
    const state = createEmptyState();
    state.joyProfile = { nickname: "别名", color: "violet", accessory: "scarf", voice: "playful", customStyle: "任意", motionEnabled: false };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    render(<AppProvider><JoyContextBlock state="input" variant="inline"/><JoyAvatar state="idle" variant="inline" decorative/></AppProvider>);
    const meaningful = await screen.findByRole("img");
    expect(meaningful).toHaveAttribute("data-joy-name", "乔伊");
    expect(meaningful).toHaveAttribute("data-joy-color", "coral");
    expect(screen.getByText("告诉我今晚有多久。")).toBeInTheDocument();
    expect(document.querySelectorAll('[aria-hidden="true"].joy-avatar')).toHaveLength(1);
  });
});
