import type { AppState, PreferenceDraft, RestrictionDraft } from './types';
import { preferenceKey, restrictionKey } from './personalization';
import { createId } from './utils';

/** Shared local-first mutations. Persistence and user confirmation belong to each UI. */
export function addConfirmedPreference(state: AppState, draft: PreferenceDraft, now = new Date().toISOString()): AppState {
  const key = preferenceKey(draft.signal, draft.direction);
  if (!draft.label.trim() || state.preferences.some(item => item.signal && preferenceKey(item.signal, item.direction) === key && item.scenario === (draft.scenario ?? 'global'))) return state;
  return { ...state, preferences: [...state.preferences, { id: createId('pref'), ...draft, scenario: draft.scenario ?? 'global', status: 'confirmed', evidenceCount: 1, label: draft.label.trim(), createdAt: now, confirmedAt: now }] };
}
export function editConfirmedPreference(state: AppState, id: string, draft: PreferenceDraft, now = new Date().toISOString()): AppState {
  return { ...state, preferences: state.preferences.map(item => item.id === id ? { ...item, ...draft, scenario: draft.scenario ?? item.scenario, label: draft.label.trim(), status: 'confirmed', confirmedAt: now } : item) };
}
export function confirmPendingPreference(state: AppState, id: string, now = new Date().toISOString()): AppState {
  return { ...state, preferences: state.preferences.map(item => item.id === id ? { ...item, status: 'confirmed', confirmedAt: now } : item) };
}
export function removeLocalPreference(state: AppState, id: string): AppState {
  return { ...state, preferences: state.preferences.filter(item => item.id !== id) };
}
export function addConfirmedRestriction(state: AppState, draft: RestrictionDraft, now = new Date().toISOString()): AppState {
  const key = restrictionKey(draft.rule);
  if (!draft.label.trim() || state.restrictions.some(item => item.rule && restrictionKey(item.rule) === key)) return state;
  return { ...state, restrictions: [...state.restrictions, { id: createId('restriction'), ...draft, label: draft.label.trim(), confirmedAt: now }] };
}
export function editConfirmedRestriction(state: AppState, id: string, draft: RestrictionDraft, now = new Date().toISOString()): AppState {
  return { ...state, restrictions: state.restrictions.map(item => item.id === id ? { ...item, ...draft, label: draft.label.trim(), confirmedAt: now } : item) };
}
export function removeLocalRestriction(state: AppState, id: string): AppState {
  return { ...state, restrictions: state.restrictions.filter(item => item.id !== id) };
}
