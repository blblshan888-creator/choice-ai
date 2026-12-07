import type { AppState, CandidateDraft, CandidateStatus, PersonalCandidate } from './types';
import { createId } from './utils';
import { candidateCanParticipate } from './recommendation';

type RequiredDetails = Pick<PersonalCandidate, 'budgetMax' | 'durationMin' | 'durationMax' | 'intensity' | 'companions' | 'mobilityCost'>;
export function candidateDetailsConfirmed(candidate: RequiredDetails) {
  return candidate.budgetMax !== null && candidate.durationMin !== null && candidate.durationMax !== null
    && candidate.durationMin > 0 && candidate.durationMax >= candidate.durationMin && candidate.intensity !== null
    && candidate.companions.length > 0 && candidate.mobilityCost !== null;
}
export function addPersonalCandidate(state: AppState, draft: CandidateDraft & { status?: CandidateStatus }, now = new Date().toISOString()): AppState {
  return { ...state, candidates: [{ id: createId('candidate'), ...draft, source: draft.source ?? 'manual', placeRef: draft.placeRef ?? null,
    isCommon: draft.isCommon ?? false, status: draft.status ?? 'want', detailsConfirmedAt: candidateDetailsConfirmed(draft) ? now : null, createdAt: now, updatedAt: now }, ...state.candidates] };
}
export function editPersonalCandidate(state: AppState, id: string, patch: Partial<PersonalCandidate>, now = new Date().toISOString()): AppState {
  return { ...state, candidates: state.candidates.map(item => {
    if (item.id !== id) return item;
    const next = { ...item, ...patch, updatedAt: now };
    return { ...next, detailsConfirmedAt: candidateDetailsConfirmed(next) ? next.detailsConfirmedAt ?? now : null };
  }) };
}
export function removePersonalCandidate(state: AppState, id: string): AppState {
  return { ...state, candidates: state.candidates.filter(item => item.id !== id) };
}
export interface CandidateFilters { status: CandidateStatus | 'all'; type: string; region: string; sort: 'recent' | 'common' | 'want' }
export function filterPersonalCandidates(candidates: PersonalCandidate[], filters: CandidateFilters) {
  const rank = (item: PersonalCandidate) => filters.sort === 'common' ? Number(item.isCommon === true)
    : filters.sort === 'want' ? Number(item.status === 'want') : Number(candidateCanParticipate(item)) * 2 + Number(item.isCommon === true);
  return candidates.filter(item => (filters.status === 'all' || item.status === filters.status) && (filters.type === 'all' || item.type === filters.type) && (filters.region === 'all' || item.region === filters.region))
    .sort((a, b) => rank(b) - rank(a) || b.updatedAt.localeCompare(a.updatedAt));
}
