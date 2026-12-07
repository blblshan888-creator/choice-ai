import type { Companion, DecisionDraft, DecisionInput, RejectionReason } from './types';
import { COMPANION_LABELS, MOOD_LABELS, TIME_LABELS } from './utils';
export const DECISION_REJECTIONS: Array<{ value: RejectionReason; label: string }> = [
  { value: 'too_far', label: '太远' }, { value: 'too_expensive', label: '太贵' }, { value: 'wrong_type', label: '不想做这类活动' },
  { value: 'not_today', label: '今天不适合' }, { value: 'other', label: '说不上来换一个' },
];

/** Defaults shared by the web and native widget; no location is inferred. */
export function defaultDecisionDraft(city = '', region = '', companion: Companion = 'solo'): DecisionDraft {
  return { timePreset: null, mode: 'direct', mood: 'decide', city, region, companion, indoorOutdoor: 'any', desiredActivity: '', freeText: '', parsed: { desiredTags: [], excludedTags: [], labels: [], tags: [] }, transportMode: 'walk', maxTravelMinutes: 30, radiusM: 5000, compareCandidateIds: [], comparePriority: 'none' };
}

export function decisionConstraintSummary(input: DecisionInput) {
  const location = input.locationScope === 'current' ? input.locationLabel || '本次定位点'
    : input.locationScope === 'city' ? `${input.city}全城（路程未知）` : input.locationLabel || input.region || input.city;
  return {
    hard: [
      `时间 · ${input.timePreset === 'custom' ? `${input.customMinutes} 分钟` : TIME_LABELS[input.timePreset]}`,
      `地点 · ${location}`,
      input.locationScope === 'current' && input.locationAccuracyM !== undefined ? `定位精度 · 约 ±${Math.max(1, Math.round(input.locationAccuracyM))} 米` : null,
      input.budgetMax !== undefined ? `预算 · 人均不超过 ¥${input.budgetMax}` : '预算 · 不设上限',
      input.maxTravelMinutes ? `通勤 · ${input.maxTravelMinutes} 分钟内` : null,
      input.indoorOutdoor !== 'any' ? `环境 · ${input.indoorOutdoor === 'indoor' ? '必须室内' : input.indoorOutdoor === 'outdoor' ? '必须户外' : '室内外均可'}` : null,
      ...(input.parsed.tags ?? []).filter(tag => tag.kind === 'hard' && tag.confirmed).map(tag => tag.label),
    ].filter(Boolean) as string[],
    soft: [
      `状态 · ${MOOD_LABELS[input.mood]}`, `同行 · ${COMPANION_LABELS[input.companion]}`,
      input.desiredActivity ? `想做 · ${input.desiredActivity}` : null,
      ...(input.parsed.tags ?? []).filter(tag => tag.kind !== 'hard' && tag.confirmed).map(tag => tag.label),
    ].filter(Boolean) as string[],
  };
}
