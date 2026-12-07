"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  AnalyticsEvent, AppSetting, AppState, ArrangementStatus, CancellationReason, CandidateDraft, DecisionInput,
  ExperienceFeedback, LeisurePlan, PersonalCandidate, Place, PlaceCacheEntry, PreferenceDraft,
  RecommendationItem, RecommendationResult, RestrictionDraft, ScheduleStatus, UserProfile,
} from "@/src/lib/types";
import { addConfirmedPreference, editConfirmedPreference, confirmPendingPreference, removeLocalPreference, addConfirmedRestriction, editConfirmedRestriction, removeLocalRestriction } from "@/src/lib/personalization-state";
import { createEmptyState, importState, loadState, saveState } from "@/src/lib/storage";
import { createId } from "@/src/lib/utils";
import { captureTelemetry, clearPilotClientData, initializeTelemetry } from "@/src/lib/pilot-telemetry";
import { appendDecision, commitChoice, endDecisionState, recordDecisionAdjustment, reviseDecisionResult } from "@/src/lib/choice-state";

import { changeScheduleStatus, changeScheduleTime, removeSchedule, addScheduleCommonChoice, saveExperienceFeedback } from "@/src/lib/schedule-state";
import { addPersonalCandidate, editPersonalCandidate, removePersonalCandidate } from "@/src/lib/candidate-state";

type SelectionType = "main" | "alternative" | "adjusted" | "compared";

interface AppContextValue {
  state: AppState; hydrated: boolean;
  initialize(city: string): void;
  updateProfile(patch: Partial<UserProfile>): void;
  updateJoySettings(patch: Partial<Pick<AppSetting, "joyDensity" | "joyMotionEnabled">>): void;
  addCandidate(draft: CandidateDraft & { status?: PersonalCandidate["status"] }): void;
  updateCandidate(id: string, patch: Partial<PersonalCandidate>): void; deleteCandidate(id: string): void;
  addPreference(draft: PreferenceDraft): void; updatePreference(id: string, draft: PreferenceDraft): void;
  confirmPreference(id: string): void; removePreference(id: string): void;
  addRestriction(draft: RestrictionDraft): void; updateRestriction(id: string, draft: RestrictionDraft): void; removeRestriction(id: string): void;
  createDecision(input: DecisionInput, result: RecommendationResult): string;
  updateSessionResult(sessionId: string, result: RecommendationResult, phase?: "result" | "failed"): void;
  recordAdjustment(sessionId: string, reason: string, result: RecommendationResult, input?: DecisionInput, relaxation?: boolean): void;
  completeDecision(sessionId: string, item: RecommendationItem, type: SelectionType): { ok: boolean; scheduleId?: string; error?: string };
  endDecision(sessionId: string): void;
  updateSchedule(id: string, status: ScheduleStatus, cancellationReason?: CancellationReason | null): void;
  updateScheduleTime(id: string, scheduledFor: string): void; deleteSchedule(id: string): void;
  updateArrangement(id: string, status: ArrangementStatus, cancellationReason?: CancellationReason | null): void;
  updateArrangementTime(id: string, plannedFor: string): void; deleteArrangement(id: string): void;
  deleteChoice(id: string, removeSouvenir?: boolean): void;
  addFeedback(scheduleId: string, satisfaction: ExperienceFeedback["satisfaction"], reasons: string[], confirmedPreference?: PreferenceDraft | null): { ok: boolean; error?: string };
  addCommonChoice(scheduleId: string): void;
  markFeedbackPrompted(): void; recordPlaceCache(entry: PlaceCacheEntry): void; invalidatePlaceCache(key: string): void;
  blacklistPlace(placeId: string): void; correctPlaceCategory(placeId: string, category: Place["category"]): void;
  updateGenericPlan(id: string, patch: Partial<LeisurePlan>): void; addGenericPlan(plan: LeisurePlan): void; deleteGenericPlan(id: string): void;
  /** @deprecated v0.6 keeps legacy souvenirs read-only for import/export only. */
  toggleSouvenir(id: string, visible: boolean): void;
  /** @deprecated v0.6 keeps legacy room state read-only for import/export only. */
  toggleFeaturedSouvenir(id: string): void;
  importBackup(raw: string): { ok: boolean; error?: string };
  clearHistory(): void;
  resetAll(): void;
}

const AppContext = createContext<AppContextValue | null>(null);
function timestamp() { return new Date().toISOString(); }
function event(name: AnalyticsEvent["name"], sessionId?: string): AnalyticsEvent { return { id: createId("event"), name, sessionId, createdAt: timestamp() }; }

function storeTransientLocation(input: DecisionInput, sessionId: string) {
  if (!input.origin) return;
  window.sessionStorage.setItem(`choice-ai:origin:${sessionId}`, JSON.stringify({
    ...input.origin,
    locationLabel: input.locationLabel,
    locationAccuracyM: input.locationAccuracyM,
    locationAdcode: input.locationAdcode,
    locationProvider: input.locationProvider,
  }));
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => createEmptyState());
  const [hydrated, setHydrated] = useState(false);
  const telemetryReady = useRef(false);
  // Browser storage is the single intentional hydration source for this local-first app.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setState(loadState(window.localStorage)); setHydrated(true); }, []);
  useEffect(() => { if (hydrated) saveState(window.localStorage, state); }, [hydrated, state]);
  useEffect(() => {
    if (!hydrated) return;
    if (!telemetryReady.current) { telemetryReady.current = true; initializeTelemetry(state.events); return; }
    captureTelemetry(state.events);
  }, [hydrated, state.events]);

  const value = useMemo<AppContextValue>(() => ({
    state, hydrated,
    initialize(city) { setState((current) => ({ ...current, profile: { ...current.profile, city: city.trim(), onboardingCompletedAt: timestamp() } })); },
    updateProfile(patch) { setState((current) => ({ ...current, profile: { ...current.profile, ...patch } })); },
    updateJoySettings(patch) { setState((current) => ({ ...current, settings: { ...current.settings, ...patch } })); },
    addCandidate(draft) { setState(current => addPersonalCandidate(current, draft)); },
    updateCandidate(id, patch) { setState(current => editPersonalCandidate(current, id, patch)); },
    deleteCandidate(id) { setState(current => removePersonalCandidate(current, id)); },
    addPreference(draft) { setState(current => addConfirmedPreference(current, draft)); },
    updatePreference(id, draft) { setState(current => editConfirmedPreference(current, id, draft)); },
    confirmPreference(id) { setState(current => confirmPendingPreference(current, id)); },
    removePreference(id) { setState(current => removeLocalPreference(current, id)); },
    addRestriction(draft) { setState(current => addConfirmedRestriction(current, draft)); },
    updateRestriction(id, draft) { setState(current => editConfirmedRestriction(current, id, draft)); },
    removeRestriction(id) { setState(current => removeLocalRestriction(current, id)); },
    createDecision(input, result) {
      const id = createId("session"), now = timestamp();
      storeTransientLocation(input, id);
      setState((current) => appendDecision(current, input, result, id, now).state); return id;
    },
    updateSessionResult(sessionId, result, phase = "result") { setState((current) => reviseDecisionResult(current, sessionId, result, phase)); },
    recordAdjustment(sessionId, reason, result, input, relaxation = false) {
      if (input) storeTransientLocation(input, sessionId);
      setState((current) => recordDecisionAdjustment(current, sessionId, reason, result, input, relaxation));
    },
    completeDecision(sessionId, item, type) {
      const committed = commitChoice(state, sessionId, item, type);
      if (!committed.ok) return committed;
      try { saveState(window.localStorage, committed.state); setState(committed.state); window.sessionStorage.removeItem(`choice-ai:origin:${sessionId}`); return { ok: true, scheduleId: committed.scheduleId }; }
      catch { setState((current) => ({ ...current, events: [...current.events, event("error_shown", sessionId)] })); return { ok: false, error: "安排暂时没能保存，请重试。" }; }
    },
    endDecision(sessionId) { window.sessionStorage.removeItem(`choice-ai:origin:${sessionId}`); setState((current) => endDecisionState(current, sessionId)); },
    updateSchedule(id, status, cancellationReason = null) { setState(current => changeScheduleStatus(current, id, status, cancellationReason)); },
    updateScheduleTime(id, scheduledFor) { setState(current => changeScheduleTime(current, id, scheduledFor)); },
    deleteSchedule(id) { setState(current => removeSchedule(current, id)); },
    updateArrangement(id, status, cancellationReason = null) { setState((current) => ({ ...current, arrangements: current.arrangements.map((item) => item.id === id ? { ...item, status, cancellationReason, updatedAt: timestamp() } : item) })); },
    updateArrangementTime(id, plannedFor) { setState((current) => ({ ...current, arrangements: current.arrangements.map((item) => item.id === id ? { ...item, plannedFor, updatedAt: timestamp() } : item) })); },
    deleteArrangement(id) { setState((current) => ({ ...current, arrangements: current.arrangements.filter((item) => item.id !== id), feedback: current.feedback.filter((item) => item.arrangementId !== id) })); },
    deleteChoice(id, removeSouvenir = true) { void removeSouvenir; setState((current) => ({ ...current, choices: current.choices.filter((item) => item.id !== id), schedules: current.schedules.filter((item) => item.choiceId !== id), arrangements: current.arrangements.filter((item) => item.choiceId !== id), feedback: current.feedback.filter((item) => !current.schedules.some((schedule) => schedule.choiceId === id && schedule.id === item.scheduleId)) })); },
    addFeedback(scheduleId, satisfaction, reasons, confirmedPreference) {
      const outcome = saveExperienceFeedback(state, scheduleId, satisfaction, reasons, confirmedPreference);
      if (!outcome.ok) return outcome;
      try { saveState(window.localStorage, outcome.state); setState(outcome.state); return { ok: true }; }
      catch { return { ok: false, error: "反馈暂时没能保存，请重试。" }; }
    },
    addCommonChoice(scheduleId) { setState(current => { const next = addScheduleCommonChoice(current, scheduleId); saveState(window.localStorage, next); return next; }); },
    markFeedbackPrompted() { setState((current) => ({ ...current, lastFeedbackPromptAt: timestamp() })); },
    recordPlaceCache(entry) { setState((current) => ({ ...current, placeCache: [entry, ...current.placeCache.filter((item) => item.key !== entry.key)].slice(0, 50) })); },
    invalidatePlaceCache(key) { setState((current) => ({ ...current, placeCache: current.placeCache.map((item) => item.key === key ? { ...item, invalidated: true } : item) })); },
    blacklistPlace(placeId) { setState((current) => ({ ...current, settings: { ...current.settings, placeBlacklist: [...new Set([...current.settings.placeBlacklist, placeId])] }, placeCache: current.placeCache.map((entry) => ({ ...entry, places: entry.places.filter((place) => place.providerPlaceId !== placeId) })) })); },
    correctPlaceCategory(placeId, category) { setState((current) => ({ ...current, settings: { ...current.settings, placeCategoryCorrections: { ...current.settings.placeCategoryCorrections, [placeId]: category } }, placeCache: current.placeCache.map((entry) => ({ ...entry, places: entry.places.map((place) => place.providerPlaceId === placeId ? { ...place, category } : place) })) })); },
    updateGenericPlan(id, patch) { setState((current) => ({ ...current, genericPlans: current.genericPlans.map((item) => item.id === id ? { ...item, ...patch } : item) })); },
    addGenericPlan(plan) { setState((current) => ({ ...current, genericPlans: [plan, ...current.genericPlans] })); },
    deleteGenericPlan(id) { setState((current) => ({ ...current, genericPlans: current.genericPlans.filter((item) => item.id !== id) })); },
    toggleSouvenir(id, visible) { void id; void visible; },
    toggleFeaturedSouvenir(id) { void id; },
    importBackup(raw) { try { const imported = importState(raw); saveState(window.localStorage, imported); setState(imported); return { ok: true }; } catch { return { ok: false, error: "备份格式不正确或数据版本不受支持。" }; } },
    clearHistory() { setState((current) => ({ ...current, sessions: [], recommendationSnapshots: [], choices: [], schedules: [], arrangements: [], feedback: [], events: [], lastFeedbackPromptAt: null })); },
    resetAll() { clearPilotClientData(); setState(createEmptyState()); },
  }), [hydrated, state]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() { const context = useContext(AppContext); if (!context) throw new Error("useApp must be used inside AppProvider"); return context; }
