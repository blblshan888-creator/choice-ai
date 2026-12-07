import type { Companion, DecisionInput, Mood, TimePreset } from "./types";

export function createId(prefix = "id") {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export const TIME_LABELS: Record<TimePreset, string> = {
  "one-hour": "1 小时左右",
  "two-three-hours": "2–3 小时",
  "weekend-half-day": "周末半天",
  custom: "自定义",
};

export const MOOD_LABELS: Record<Mood, string> = {
  tired: "很累，想省心",
  relax: "想放松一下",
  treat: "想吃点好的",
  novel: "想尝点新鲜",
  active: "想动一动",
  decide: "没想法，直接定",
};

export const COMPANION_LABELS: Record<Companion, string> = {
  solo: "一人",
  partner: "伴侣",
  friends: "朋友",
  colleagues: "同事",
  family: "家人",
};

export function minutesForInput(input: DecisionInput) {
  if (input.timePreset === "one-hour") return 75;
  if (input.timePreset === "two-three-hours") return 180;
  if (input.timePreset === "weekend-half-day") return 360;
  return input.customMinutes ?? 120;
}

export function formatMoney(min: number, max: number) {
  if (min === 0 && max === 0) return "免费";
  return `¥${min}–${max} / 人`;
}

export function formatDuration(min: number, max: number) {
  const format = (value: number) => (value < 60 ? `${value} 分钟` : `${Number((value / 60).toFixed(1))} 小时`);
  return `${format(min)}–${format(max)}`;
}

export function plannedLabel(timePreset: TimePreset) {
  return timePreset === "weekend-half-day" ? "本周末" : "今天";
}

export function decisionInputSummary(input: DecisionInput) {
  return [TIME_LABELS[input.timePreset], MOOD_LABELS[input.mood], COMPANION_LABELS[input.companion], input.region]
    .filter(Boolean);
}

export function daysBetween(a: string, b: string) {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;
}

export function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
