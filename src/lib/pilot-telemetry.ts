import type { AnalyticsEvent, TelemetryEvent } from "./types";

export const TELEMETRY_DEVICE_KEY = "choice-ai:v1:telemetry-device";
export const TELEMETRY_QUEUE_KEY = "choice-ai:v1:telemetry-queue";
export const TELEMETRY_SEEN_KEY = "choice-ai:v1:telemetry-seen";
const ALLOWED = new Set(["decision_started", "strategy_detected", "recommendation_shown", "recommendation_rejected", "decision_completed", "arrangement_completed", "fallback_used", "error_shown"]);

function readArray<T>(key: string): T[] { try { const value = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(value) ? value : []; } catch { return []; } }
function deviceId() { const current = localStorage.getItem(TELEMETRY_DEVICE_KEY); if (current) return current; const next = crypto.randomUUID(); localStorage.setItem(TELEMETRY_DEVICE_KEY, next); return next; }

export function initializeTelemetry(events: AnalyticsEvent[]) {
  if (!localStorage.getItem(TELEMETRY_SEEN_KEY)) localStorage.setItem(TELEMETRY_SEEN_KEY, JSON.stringify(events.map((item) => item.id).slice(-1000)));
  void flushTelemetry();
}

export function captureTelemetry(events: AnalyticsEvent[]) {
  const seen = new Set(readArray<string>(TELEMETRY_SEEN_KEY));
  const queue = readArray<TelemetryEvent>(TELEMETRY_QUEUE_KEY);
  const additions = events.filter((event) => !seen.has(event.id) && ALLOWED.has(event.name)).map((event): TelemetryEvent => ({ eventId: event.id, deviceId: deviceId(), name: event.name as TelemetryEvent["name"], createdAt: event.createdAt, sessionId: event.sessionId }));
  events.forEach((event) => seen.add(event.id));
  localStorage.setItem(TELEMETRY_SEEN_KEY, JSON.stringify([...seen].slice(-1000)));
  if (additions.length) localStorage.setItem(TELEMETRY_QUEUE_KEY, JSON.stringify([...queue, ...additions].slice(-100)));
  void flushTelemetry();
}

export async function flushTelemetry() {
  const queue = readArray<TelemetryEvent>(TELEMETRY_QUEUE_KEY);
  if (!queue.length) return;
  const batch = queue.slice(0, 25);
  try {
    const response = await fetch("/api/telemetry", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: batch }), keepalive: true });
    if (response.ok) localStorage.setItem(TELEMETRY_QUEUE_KEY, JSON.stringify(queue.slice(batch.length)));
  } catch { /* Retain the bounded queue for the next page visit. */ }
}

export function clearPilotClientData() {
  localStorage.removeItem(TELEMETRY_DEVICE_KEY);
  localStorage.removeItem(TELEMETRY_QUEUE_KEY);
  localStorage.removeItem(TELEMETRY_SEEN_KEY);
}
