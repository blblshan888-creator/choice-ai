import type { AppState, DecisionInput, LeisurePlan, PreferenceScenario, PreferenceSignal, RecommendationItem, RecommendationResult } from './types';
import { PREFERENCE_SIGNAL_LABELS } from './personalization';
import { createId, decisionInputSummary, plannedLabel } from './utils';
import { canConfirmRecommendation } from './execution-guide';

export function signalForPlan(plan: LeisurePlan): PreferenceSignal | null {
  if (plan.intensity === 'low') return 'low_intensity';
  if (plan.novelty === 'novel') return 'novel';
  if (plan.category === 'restaurant') return 'food';
  if (plan.category === 'museum') return 'exhibition';
  if (plan.indoorOutdoor === 'indoor') return 'indoor';
  if (plan.indoorOutdoor === 'outdoor') return 'outdoor';
  return null;
}
function scenarioForInput(input: DecisionInput): PreferenceScenario {
  if (input.timePreset === 'weekend-half-day') return 'weekend';
  if (input.companion === 'solo' || input.companion === 'partner' || input.companion === 'friends') return input.companion;
  return 'worknight';
}
export function addPendingEvidence(preferences: AppState['preferences'], signal: PreferenceSignal | null, scenario: PreferenceScenario, evidenceCount: number): AppState['preferences'] {
  if (!signal) return preferences;
  const existing = preferences.find(item => item.signal === signal && (item.scenario ?? 'global') === scenario);
  if (existing?.status !== 'pending') return existing ? preferences : [...preferences, { id: createId('pref-signal'), label: `可能偏好：${PREFERENCE_SIGNAL_LABELS[signal]}`, direction: 'like', strength: 1, source: 'behavior', signal, status: 'pending', scenario, evidenceCount, confirmedAt: null, createdAt: new Date().toISOString() }];
  return preferences.map(item => item.id === existing.id ? { ...item, evidenceCount: Math.max(item.evidenceCount ?? 1, evidenceCount) } : item);
}
export function persistableDecisionInput(input: DecisionInput) {
  const persisted = { ...input };
  delete persisted.origin; delete persisted.locationAccuracyM; delete persisted.locationAdcode; delete persisted.locationProvider;
  if (persisted.locationScope === 'current') persisted.locationLabel = '本次定位点';
  return persisted;
}
function event(name: AppState['events'][number]['name'], sessionId: string, now: string) {
  return { id: createId('event'), name, sessionId, createdAt: now };
}
export function appendDecision(state: AppState, input: DecisionInput, result: RecommendationResult, id = createId('session'), now = new Date().toISOString()) {
  const normalized = { ...result, generatedAt: result.generatedAt ?? now };
  const next: AppState = { ...state,
    sessions: [...state.sessions, { id, input: persistableDecisionInput(input), mode: input.mode, phase: result.main ? 'result' : 'failed', startedAt: now, recommendationShownAt: now, completedAt: null, endedAt: null, outcome: null, adjustmentCount: 0, relaxationCount: 0, rejectionReason: null, valid: Boolean(result.main), result: normalized }],
    recommendationSnapshots: [...state.recommendationSnapshots, { id: createId('snapshot'), sessionId: id, version: 1, mainPlanId: result.main?.plan.id ?? null, alternativePlanIds: result.alternatives.map(item => item.plan.id), scores: Object.fromEntries([result.main, ...result.alternatives].filter(Boolean).map(item => [item!.plan.id, item!.score])), result: normalized, createdAt: now }],
    events: [...state.events, event('decision_started', id, now), event('strategy_detected', id, now), event(result.main ? 'recommendation_shown' : 'error_shown', id, now)],
  };
  return { state: next, sessionId: id };
}
function snapshot<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
export function mergePlaceCaches(state: AppState, entries: AppState['placeCache']): AppState {
  if (!entries.length) return state;
  return { ...state, placeCache: entries.reduce((cache, entry) => [entry, ...cache.filter(item => item.key !== entry.key)].slice(0, 50), state.placeCache) };
}
function resultSnapshot(state: AppState, sessionId: string, result: RecommendationResult, now: string): AppState['recommendationSnapshots'][number] {
  return { id: createId('snapshot'), sessionId, version: state.recommendationSnapshots.filter(item => item.sessionId === sessionId).length + 1,
    mainPlanId: result.main?.plan.id ?? null, alternativePlanIds: result.alternatives.map(item => item.plan.id),
    scores: Object.fromEntries([result.main, ...result.alternatives].filter(Boolean).map(item => [item!.plan.id, item!.score])), result: snapshot(result), createdAt: now };
}
export function reviseDecisionResult(state: AppState, sessionId: string, result: RecommendationResult, phase: 'result' | 'failed' = 'result'): AppState {
  if (!state.sessions.some(item => item.id === sessionId)) return state;
  const now = new Date().toISOString();
  return { ...state, sessions: state.sessions.map(item => item.id === sessionId ? { ...item, phase, result, valid: item.valid || Boolean(result.main), recommendationShownAt: now } : item),
    recommendationSnapshots: [...state.recommendationSnapshots, resultSnapshot(state, sessionId, result, now)],
    events: [...state.events, event(result.main ? 'recommendation_shown' : 'error_shown', sessionId, now), ...(result.degradationReason ? [event('fallback_used', sessionId, now)] : [])] };
}
export function recordDecisionAdjustment(state: AppState, sessionId: string, reason: string, result: RecommendationResult, input?: DecisionInput, relaxation = false): AppState {
  const session = state.sessions.find(item => item.id === sessionId);
  if (!session || session.phase === 'confirmed' || session.phase === 'ended' || (relaxation ? (session.relaxationCount ?? 0) >= 1 : session.adjustmentCount >= 1)) return state;
  const now = new Date().toISOString(), persisted = input ? persistableDecisionInput(input) : undefined;
  return { ...state,
    sessions: state.sessions.map(item => item.id === sessionId ? { ...item, input: persisted ?? item.input, mode: (persisted ?? item.input).mode,
      phase: result.main ? 'result' : 'failed', adjustmentCount: relaxation ? item.adjustmentCount : 1,
      relaxationCount: relaxation ? 1 : item.relaxationCount ?? 0, rejectionReason: reason, valid: item.valid || Boolean(result.main), result } : item),
    recommendationSnapshots: [...state.recommendationSnapshots, resultSnapshot(state, sessionId, result, now)],
    events: [...state.events, event('recommendation_rejected', sessionId, now), event(result.main ? 'recommendation_shown' : 'error_shown', sessionId, now), ...(result.degradationReason ? [event('fallback_used', sessionId, now)] : [])] };
}
export function endDecisionState(state: AppState, sessionId: string): AppState {
  return { ...state, sessions: state.sessions.map(item => item.id === sessionId && item.phase !== 'confirmed' ? { ...item, phase: 'ended', endedAt: new Date().toISOString(), outcome: 'none' } : item) };
}
export function commitChoice(state: AppState, sessionId: string, item: RecommendationItem,
  type: AppState['choices'][number]['selectionType']) {
  const session = state.sessions.find(candidate => candidate.id === sessionId);
  if (!session || !item.plan) return { ok: false as const, error: '这次选择已失效，请重新发起。' };
  if (session.phase === 'confirmed') return { ok: false as const, error: '这次选择已确认，请到“我的”查看安排。' };
  if (!canConfirmRecommendation(item, session.mode ?? session.input.mode)) return { ok: false as const, error: '请先查看并确认完整执行指引。' };
  const choiceId = createId('choice'), scheduleId = createId('schedule'), now = new Date().toISOString();
  const choice: AppState['choices'][number] = { id: choiceId, sessionId, plan: snapshot(item.plan), place: item.place ? snapshot(item.place) : null, guide: item.guide ? snapshot(item.guide) : undefined, selectionType: type, selectedAt: now, inputSummary: decisionInputSummary(session.input) };
  const schedule: AppState['schedules'][number] = { id: scheduleId, choiceId, sessionId, planSnapshot: snapshot(item.plan), placeSnapshot: item.place ? snapshot(item.place) : null, guideSnapshot: item.guide ? snapshot(item.guide) : undefined, scheduledFor: plannedLabel(session.input.timePreset), status: 'pending', cancellationReason: null, createdAt: now, updatedAt: now, completedAt: null };
  const signal = signalForPlan(item.plan), scenario = scenarioForInput(session.input);
  const recentMatches = state.choices.filter(past => Date.now() - Date.parse(past.selectedAt) <= 30 * 86400000 && signalForPlan(past.plan) === signal).length + 1;
  const commonCandidate = item.plan.candidateId ? state.candidates.find(candidate => candidate.id === item.plan.candidateId)?.isCommon === true : false;
  const preferences = recentMatches >= (commonCandidate ? 2 : 3) ? addPendingEvidence(state.preferences, signal, scenario, recentMatches) : state.preferences;
  const next: AppState = { ...state, sessions: state.sessions.map(candidate => candidate.id === sessionId ? { ...candidate, phase: 'confirmed', completedAt: now, outcome: type } : candidate), choices: [...state.choices, choice], schedules: [...state.schedules, schedule], preferences, profile: { ...state.profile, defaultRegion: session.input.region || state.profile.defaultRegion, defaultCompanion: session.input.companion }, events: [...state.events, event('decision_completed', sessionId, now)] };
  return { ok: true as const, state: next, scheduleId };
}
