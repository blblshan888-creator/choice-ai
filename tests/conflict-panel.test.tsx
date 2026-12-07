import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConflictPanel } from "@/src/features/decision-page";
import { RecommendationCard } from "@/src/components/recommendation-card";
import { SEED_PLANS } from "@/src/lib/seed-plans";
import type { RecommendationResult } from "@/src/lib/types";

const result: RecommendationResult = {
  main: null,
  alternatives: [],
  conflicts: ["预算不超过 ¥20"],
  relaxSuggestions: [
    { id: "budget-100", key: "budget", label: "把预算提高到 ¥100", description: "只调整预算", target: 100 },
    { id: "time-two-three-hours", key: "time", label: "把时间增加到 2–3 小时", description: "只调整时间", target: "two-three-hours" },
  ],
};

afterEach(cleanup);

function ConflictHarness({ onRelax, canRelax = true }: { onRelax: (suggestion: RecommendationResult["relaxSuggestions"][number]) => void; canRelax?: boolean }) {
  const [selectedId, setSelectedId] = useState(result.relaxSuggestions[0].id);
  return <ConflictPanel result={result} selectedId={selectedId} onSelect={setSelectedId} onRelax={onRelax} canRelax={canRelax} onEnd={() => undefined} />;
}

describe("conflict resolution components", () => {
  it("requires one selected relaxation and submits only that option", () => {
    const onRelax = vi.fn();
    render(<ConflictHarness onRelax={onRelax} />);
    const budget = screen.getByRole("radio", { name: /把预算提高到/ });
    const time = screen.getByRole("radio", { name: /把时间增加到/ });
    expect(budget).toBeChecked();
    expect(time).not.toBeChecked();
    fireEvent.click(time);
    fireEvent.click(screen.getByRole("button", { name: /把时间增加到 2–3 小时并重试/ }));
    expect(onRelax).toHaveBeenCalledTimes(1);
    expect(onRelax).toHaveBeenCalledWith(result.relaxSuggestions[1]);
  });

  it("removes all relaxation controls after one relaxation", () => {
    render(<ConflictHarness onRelax={() => undefined} canRelax={false} />);
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /重试/ })).not.toBeInTheDocument();
    expect(screen.getByText(/不会继续循环修改/)).toBeInTheDocument();
  });

  it("uses a direct still-unsuitable action for an adjusted recommendation", () => {
    const onReject = vi.fn();
    render(<RecommendationCard item={{ plan: SEED_PLANS[0], score: 80, reasons: ["匹配"], sourceLabel: "基于通用方案" }} primary adjusted onChoose={() => undefined} onReject={onReject} rejectLabel="仍不合适" />);
    fireEvent.click(screen.getByRole("button", { name: "仍不合适" }));
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("不太合适")).not.toBeInTheDocument();
  });
});
