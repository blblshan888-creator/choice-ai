import type {
  LeisurePlan,
  PreferenceDraft,
  PreferenceSignal,
  RestrictionDraft,
  RestrictionRule,
} from "./types";

export const PREFERENCE_SIGNAL_LABELS: Record<PreferenceSignal, string> = {
  quiet: "安静",
  low_intensity: "低强度",
  novel: "尝鲜",
  indoor: "室内",
  outdoor: "户外",
  low_mobility: "低移动",
  solo: "独处",
  social: "社交",
  food: "餐饮",
  exhibition: "看展",
  active: "运动",
};

export const PREFERENCE_SIGNALS = Object.keys(PREFERENCE_SIGNAL_LABELS) as PreferenceSignal[];

export const QUICK_RESTRICTIONS: RestrictionDraft[] = [
  { label: '不喝酒', scope: 'food', rule: { kind: 'exclude_tag', value: '酒' } },
  { label: '不吃辣', scope: 'food', rule: { kind: 'exclude_tag', value: '辣' } },
  { label: '不能走太久', scope: 'mobility', rule: { kind: 'avoid_long_walk' } },
  { label: '只要低强度', scope: 'activity', rule: { kind: 'max_intensity', value: 'low' } },
  { label: '低移动成本', scope: 'mobility', rule: { kind: 'max_mobility', value: 'low' } },
  { label: '必须室内', scope: 'general', rule: { kind: 'environment', value: 'indoor' } },
];

export function defaultRestrictionRule(kind: RestrictionRule['kind']): RestrictionRule {
  if (kind === 'avoid_long_walk') return { kind };
  if (kind === 'exclude_tag') return { kind, value: '' };
  if (kind === 'max_intensity' || kind === 'max_mobility') return { kind, value: 'low' };
  return { kind, value: 'indoor' };
}
export function restrictionScope(rule: RestrictionRule): RestrictionDraft['scope'] {
  if (rule.kind === 'max_mobility' || rule.kind === 'avoid_long_walk') return 'mobility';
  if (rule.kind === 'max_intensity' || rule.kind === 'exclude_tag') return 'activity';
  return 'general';
}
export function restrictionDescription(rule: RestrictionRule) {
  if (rule.kind === 'avoid_long_walk') return '避免长距离步行';
  if (rule.kind === 'exclude_tag') return `排除“${rule.value}”`;
  if (rule.kind === 'max_intensity') return `最高${rule.value === 'low' ? '低' : rule.value === 'medium' ? '中' : '高'}强度`;
  if (rule.kind === 'max_mobility') return `最高${rule.value === 'low' ? '低' : rule.value === 'medium' ? '中' : '高'}移动成本`;
  return rule.value === 'indoor' ? '必须室内' : '必须户外';
}

export type ParsedPreferenceDraft = Omit<PreferenceDraft, "signal"> & { signal: PreferenceSignal | null };
export type ParsedRestrictionDraft = Omit<RestrictionDraft, "rule"> & { rule: RestrictionRule | null };

export function parsePreferenceText(text: string, direction: PreferenceDraft["direction"] = "like"): ParsedPreferenceDraft {
  const label = text.trim();
  const mappings: Array<[RegExp, PreferenceSignal]> = [
    [/安静|清静|不吵/, "quiet"],
    [/低强度|轻松|不累|省体力/, "low_intensity"],
    [/尝鲜|新鲜|探索|没试过/, "novel"],
    [/室内/, "indoor"],
    [/户外|室外/, "outdoor"],
    [/低移动|少移动|附近|就近/, "low_mobility"],
    [/独处|一个人|独自/, "solo"],
    [/社交|聊天|朋友一起/, "social"],
    [/餐饮|吃饭|美食|好吃/, "food"],
    [/看展|展览|博物馆|美术馆/, "exhibition"],
    [/运动|活动身体|出汗/, "active"],
  ];
  return {
    label,
    direction,
    strength: 2,
    source: "explicit",
    signal: mappings.find(([pattern]) => pattern.test(label))?.[1] ?? null,
  };
}

export function parseRestrictionText(text: string): ParsedRestrictionDraft {
  const label = text.trim();
  if (/不喝酒|不要酒|不能喝酒|无酒精/.test(label)) return { label, scope: "food", rule: { kind: "exclude_tag", value: "酒" } };
  if (/不吃辣|不要辣|不能吃辣/.test(label)) return { label, scope: "food", rule: { kind: "exclude_tag", value: "辣" } };
  if (/不能.*走|不能走太久|少走路|避免.*步行|长时间步行/.test(label)) return { label, scope: "mobility", rule: { kind: "avoid_long_walk" } };
  if (/必须室内|只能室内|只在室内/.test(label)) return { label, scope: "general", rule: { kind: "environment", value: "indoor" } };
  if (/必须户外|只能户外|只在户外/.test(label)) return { label, scope: "general", rule: { kind: "environment", value: "outdoor" } };
  if (/低强度|不能剧烈|不要太累/.test(label)) return { label, scope: "activity", rule: { kind: "max_intensity", value: "low" } };
  if (/少移动|不要太远|不能太远|附近/.test(label)) return { label, scope: "mobility", rule: { kind: "max_mobility", value: "low" } };
  const knownActivity = label.match(/(?:不想|不要|排除|不能)(?:去|做|玩|参加)?\s*(唱歌|运动|桌游|看展|餐饮|电影|咖啡|散步|徒步)/);
  if (knownActivity?.[1]) return { label, scope: "activity", rule: { kind: "exclude_tag", value: knownActivity[1] } };
  return { label, scope: "general", rule: null };
}

function planText(plan: LeisurePlan) {
  return [plan.name, plan.description, ...plan.components, ...plan.constraints].join(" ");
}

export function preferenceMatchesPlan(plan: LeisurePlan, signal: PreferenceSignal) {
  const text = planText(plan);
  if (signal === "low_intensity") return plan.intensity === "low";
  if (signal === "novel") return plan.novelty === "novel";
  if (signal === "indoor") return plan.indoorOutdoor === "indoor" || plan.indoorOutdoor === "mixed";
  if (signal === "outdoor") return plan.indoorOutdoor === "outdoor" || plan.indoorOutdoor === "mixed";
  if (signal === "low_mobility") return plan.mobilityCost === "low";
  if (signal === "solo") return plan.companions.includes("solo");
  if (signal === "quiet") return /安静|阅读|书店|咖啡|展览|博物馆|美术馆|花店|手作|按摩|拉伸|恢复/.test(text);
  if (signal === "social") return /社交|聊天|桌游|唱歌|KTV|朋友|下午茶|聚会/.test(text);
  if (signal === "food") return /晚餐|餐饮|简餐|轻食|夜宵|早午餐|午餐|烹饪|甜品|热食|面馆|吃/.test(text);
  if (signal === "exhibition") return /看展|展览|博物馆|美术馆/.test(text);
  return plan.intensity !== "low" || /运动|骑行|游泳|徒步|保龄球|攀岩|羽毛球|健身/.test(text);
}

export function restrictionBlocksPlan(plan: LeisurePlan, rule: RestrictionRule) {
  const text = planText(plan);
  const intensityRank = { low: 0, medium: 1, high: 2 } as const;
  const mobilityRank = { low: 0, medium: 1, high: 2 } as const;
  if (rule.kind === "max_intensity") return intensityRank[plan.intensity] > intensityRank[rule.value];
  if (rule.kind === "max_mobility") return mobilityRank[plan.mobilityCost] > mobilityRank[rule.value];
  if (rule.kind === "environment") return plan.indoorOutdoor !== rule.value;
  if (rule.kind === "avoid_long_walk") return /散步|慢走|街区|漫游|徒步|公园步行|步行探索/.test(text);
  if (rule.value === "酒") return /酒吧|清吧|小酌|酒精|鸡尾酒|精酿/.test(text);
  if (rule.value === "辣") return /麻辣|香辣|辣味|川菜|湘菜|重辣/.test(text);
  return text.includes(rule.value);
}

export function preferenceKey(signal: PreferenceSignal, direction: PreferenceDraft["direction"]) {
  return `${direction}:${signal}`;
}

export function restrictionKey(rule: RestrictionRule) {
  if (rule.kind === "avoid_long_walk") return rule.kind;
  return `${rule.kind}:${rule.value}`;
}

export function preferenceSuggestionsForPlan(plan: LeisurePlan) {
  return PREFERENCE_SIGNALS.filter((signal) => preferenceMatchesPlan(plan, signal)).slice(0, 6);
}
