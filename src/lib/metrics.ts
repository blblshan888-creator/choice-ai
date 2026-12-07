import type { AppState } from "./types";
import { daysBetween, median } from "./utils";

export interface ValidationMetrics { validDecisions: number; completionRate: number; medianDecisionMinutes: number; executionRate: number; activeDays: number }

export function calculateMetrics(state: AppState): ValidationMetrics {
  const valid = state.sessions.filter((item) => item.valid && (item.recommendationShownAt || item.phase === "searching" || item.phase === "result"));
  const confirmedSessionIds = new Set(state.schedules.map((item) => item.sessionId));
  const completed = valid.filter((item) => confirmedSessionIds.has(item.id));
  const decisionMinutes = completed.map((item) => Math.max(0, daysBetween(item.startedAt, item.completedAt ?? item.startedAt) * 1440));
  const schedules = state.schedules.length ? state.schedules : state.arrangements.map((item) => ({ status: item.status === "planned" ? "pending" : item.status, cancellationReason: item.cancellationReason }));
  const evaluable = schedules.filter((item) => item.status !== "pending" && item.status !== "due" && item.cancellationReason !== "overtime" && item.cancellationReason !== "companion_cancelled" && item.cancellationReason !== "weather");
  const executed = evaluable.filter((item) => item.status === "completed");
  return { validDecisions: valid.length, completionRate: valid.length ? Math.round(completed.length / valid.length * 100) : 0, medianDecisionMinutes: Number(median(decisionMinutes).toFixed(1)), executionRate: evaluable.length ? Math.round(executed.length / evaluable.length * 100) : 0, activeDays: new Set(state.sessions.map((item) => item.startedAt.slice(0, 10))).size };
}

export function feedbackIsEligible(state: AppState, current = new Date()) {
  if (!state.profile.feedbackEnabled) return false;
  if (state.settings.feedbackPausedUntil && Date.parse(state.settings.feedbackPausedUntil) > current.getTime()) return false;
  const executed = state.schedules.filter((item) => item.status === "completed");
  const legacyExecuted = state.arrangements.filter((item) => item.status === "completed");
  if (executed.length + legacyExecuted.length < 2) return false;
  if (!state.lastFeedbackPromptAt) return true;
  const firstUse = state.sessions[0]?.startedAt;
  const mature = executed.length >= 8 || (firstUse ? daysBetween(firstUse, current.toISOString()) > 30 : false);
  return daysBetween(state.lastFeedbackPromptAt, current.toISOString()) >= (mature ? 21 : 7);
}
