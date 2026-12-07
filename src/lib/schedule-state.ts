import type { AppState, CancellationReason, PersonalCandidate, PreferenceDraft, Schedule, ScheduleStatus, ExperienceFeedback } from './types';
import { createId } from './utils';
import { preferenceKey } from './personalization';
import { addPendingEvidence, persistableDecisionInput, signalForPlan } from './choice-state';

export type ScheduleFilter = 'pending' | 'due' | 'recent' | 'all';
export function filterSchedules(schedules: Schedule[], filter: ScheduleFilter) {
  return schedules.filter(item => filter === 'all' || (filter === 'recent' ? item.status === 'completed' || item.status === 'cancelled' : item.status === filter));
}
export function repeatInputForSchedule(state: AppState, id: string) {
  const schedule = state.schedules.find(item => item.id === id);
  if (!schedule) return null;
  const session = state.sessions.find(item => item.id === schedule.sessionId);
  if (!session) return null;
  const input = persistableDecisionInput(JSON.parse(JSON.stringify(session.input)));
  if (input.locationScope === 'current') {
    delete input.locationScope; delete input.locationLabel; input.region = '';
    delete input.parsed.region;
    // Location labels from the previous run must not remain active hard tags.
    if (input.parsed.tags) input.parsed.tags = input.parsed.tags.filter(tag => tag.kind !== 'context');
  }
  return input;
}

function candidateFromSchedule(schedule: Schedule, now: string): PersonalCandidate {
  const plan = schedule.planSnapshot, place = schedule.placeSnapshot;
  return { id: createId('candidate'), name: place?.name ?? plan.name, type: place?.category ?? plan.category ?? 'generic',
    city: plan.supportedCities?.[0] ?? '', region: place?.branchOrArea ?? '', budgetMax: plan.budgetMax ?? null,
    durationMin: plan.durationMin, durationMax: plan.durationMax, intensity: plan.intensity, companions: plan.companions,
    mobilityCost: plan.mobilityCost, repeatable: true, detailsConfirmedAt: null, status: 'visited', source: 'recommendation', isCommon: false,
    placeRef: place ? { provider: place.provider, providerPlaceId: place.providerPlaceId } : null,
    notes: place ? '' : '由已执行的通用方案加入', moodTags: plan.moodTags, indoorOutdoor: plan.indoorOutdoor, createdAt: now, updatedAt: now };
}
function matches(candidate: PersonalCandidate, schedule: Schedule, common = false) {
  return candidate.id === schedule.planSnapshot.candidateId || (schedule.placeSnapshot
    ? candidate.placeRef?.provider === schedule.placeSnapshot.provider && candidate.placeRef.providerPlaceId === schedule.placeSnapshot.providerPlaceId
    : common && candidate.source === 'recommendation' && candidate.name === schedule.planSnapshot.name);
}
export function changeScheduleStatus(state: AppState, id: string, status: ScheduleStatus, cancellationReason: CancellationReason | null = null, now = new Date().toISOString()): AppState {
  const target = state.schedules.find(item => item.id === id);
  if (!target || target.status === status) return state;
  let candidates = state.candidates;
  if (status === 'completed') {
    const index = candidates.findIndex(candidate => matches(candidate, target, true));
    candidates = index < 0 ? [candidateFromSchedule(target, now), ...candidates] : candidates.map((candidate, i) => i === index ? { ...candidate, status: 'visited', updatedAt: now } : candidate);
  }
  return { ...state, candidates, schedules: state.schedules.map(item => item.id === id ? { ...item, status, cancellationReason, completedAt: status === 'completed' ? now : item.completedAt, updatedAt: now } : item),
    events: status === 'completed' && target.status !== 'completed' ? [...state.events, { id: createId('event'), name: 'arrangement_completed', sessionId: target.sessionId, createdAt: now }] : state.events };
}
export function addScheduleCommonChoice(state: AppState, id: string, now = new Date().toISOString()): AppState {
  const schedule = state.schedules.find(item => item.id === id);
  if (!schedule) return state;
  const existing = state.candidates.find(candidate => matches(candidate, schedule, true));
  return { ...state, candidates: existing ? state.candidates.map(candidate => candidate.id === existing.id ? { ...candidate, isCommon: true, status: 'visited', repeatable: true, updatedAt: now } : candidate)
    : [{ ...candidateFromSchedule(schedule, now), isCommon: true }, ...state.candidates] };
}
export function changeScheduleTime(state: AppState, id: string, scheduledFor: string, now = new Date().toISOString()): AppState {
  return { ...state, schedules: state.schedules.map(item => item.id === id ? { ...item, scheduledFor, updatedAt: now } : item) };
}
export function removeSchedule(state: AppState, id: string): AppState {
  return { ...state, schedules: state.schedules.filter(item => item.id !== id), feedback: state.feedback.filter(item => item.scheduleId !== id) };
}
export function saveExperienceFeedback(state: AppState, id: string, satisfaction: ExperienceFeedback['satisfaction'], reasons: string[], confirmedPreference?: PreferenceDraft | null, now = new Date().toISOString()): { ok: true; state: AppState } | { ok: false; error: string } {
  const schedule = state.schedules.find(item => item.id === id), arrangement = state.arrangements.find(item => item.id === id);
  if (!schedule && !arrangement) return { ok: false, error: '对应安排不存在。' };
  const skipStreak = satisfaction === 'skip' ? state.settings.feedbackSkipStreak + 1 : 0;
  let preferences = state.preferences;
  if (confirmedPreference) {
    const scenario = confirmedPreference.scenario ?? 'global';
    if (!preferences.some(item => item.signal && preferenceKey(item.signal, item.direction) === preferenceKey(confirmedPreference.signal, confirmedPreference.direction) && item.scenario === scenario)) {
      preferences = [...preferences, { id: createId('pref'), ...confirmedPreference, scenario, status: 'confirmed', evidenceCount: 1, label: confirmedPreference.label.trim(), createdAt: now, confirmedAt: now }];
    }
  } else if (satisfaction === 'satisfied') {
    const signal = signalForPlan((schedule?.planSnapshot ?? arrangement?.plan)!);
    // Replacing this schedule's feedback is not another independent experience.
    const count = state.feedback.filter(item => {
      if (item.satisfaction !== 'satisfied' || item.scheduleId === id || item.arrangementId === id) return false;
      const plan = state.schedules.find(entry => entry.id === item.scheduleId)?.planSnapshot
        ?? state.arrangements.find(entry => entry.id === (item.arrangementId ?? item.scheduleId))?.plan;
      return plan ? signalForPlan(plan) === signal : false;
    }).length + 1;
    if (count >= 2) preferences = addPendingEvidence(preferences, signal, 'global', count);
  }
  return { ok: true, state: { ...state, preferences, feedback: [...state.feedback.filter(item => item.scheduleId !== id && item.arrangementId !== id), {
    id: createId('feedback'), scheduleId: id, arrangementId: arrangement?.id, satisfaction, reasons, rememberPreference: Boolean(confirmedPreference), rememberedPreferenceSignal: confirmedPreference?.signal, createdAt: now }],
    lastFeedbackPromptAt: now, settings: { ...state.settings, feedbackSkipStreak: skipStreak, feedbackPausedUntil: skipStreak >= 2 ? new Date(new Date(now).getTime() + 30 * 86400000).toISOString() : state.settings.feedbackPausedUntil } } };
}
