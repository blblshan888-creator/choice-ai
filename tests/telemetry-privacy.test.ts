import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureTelemetry, clearPilotClientData, TELEMETRY_DEVICE_KEY, TELEMETRY_QUEUE_KEY } from "@/src/lib/pilot-telemetry";

describe("pilot telemetry privacy", () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });
  it("queues only the allowlisted minimum event fields", () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    captureTelemetry([{ id: "event-1", name: "decision_started", sessionId: "session-secret", createdAt: "2026-08-05T08:00:00.000Z" }]);
    const queue = JSON.parse(localStorage.getItem(TELEMETRY_QUEUE_KEY)!);
    expect(queue).toHaveLength(1); expect(queue[0]).toMatchObject({ eventId: "event-1", name: "decision_started", sessionId: "session-secret" });
    expect(JSON.stringify(queue[0])).not.toContain("address"); expect(JSON.stringify(queue[0])).not.toContain("freeText"); expect(JSON.stringify(queue[0])).not.toContain("lat");
  });
  it("removes the pseudonymous device and pending queue on clear all", () => {
    localStorage.setItem(TELEMETRY_DEVICE_KEY, crypto.randomUUID()); localStorage.setItem(TELEMETRY_QUEUE_KEY, "[]");
    clearPilotClientData(); expect(localStorage.getItem(TELEMETRY_DEVICE_KEY)).toBeNull(); expect(localStorage.getItem(TELEMETRY_QUEUE_KEY)).toBeNull();
  });
});
