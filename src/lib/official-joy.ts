import type { JoyDensity, JoyState } from "./types";

export const OFFICIAL_JOY = {
  name: "乔伊",
  palette: {
    body: "var(--joy-body)",
    face: "var(--joy-face)",
    outline: "var(--joy-outline)",
    ear: "var(--joy-ear)",
    highlight: "var(--joy-highlight)",
    accent: "var(--joy-yellow-400)",
  },
  defaultDensity: "standard" as JoyDensity,
} as const;

export const JOY_COPY: Record<JoyState, { standard: string; concise: string }> = {
  idle: { standard: "", concise: "" },
  input: { standard: "告诉我今晚有多久。", concise: "先选时间。" },
  parse: { standard: "我按这些条件理解。", concise: "条件已理解。" },
  search: { standard: "正在附近筛靠谱选项。", concise: "正在筛选。" },
  result: { standard: "这次就选它。", concise: "就选它。" },
  conflict: { standard: "条件有点挤，放宽一项就行。", concise: "放宽一项就行。" },
  confirm: { standard: "好，今晚不纠结了。", concise: "安排好了。" },
  error: { standard: "附近地点暂时没连上，我换个方式继续。", concise: "地点暂时没连上。" },
};

export function joyCopy(state: JoyState, density: JoyDensity = OFFICIAL_JOY.defaultDensity) {
  return JOY_COPY[state][density];
}

export function normalizeJoyState(value: unknown): JoyState {
  return value === "idle" || value === "input" || value === "parse" || value === "search" || value === "result" || value === "conflict" || value === "confirm" || value === "error" ? value : "idle";
}
