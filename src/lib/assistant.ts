import type { CandidateDraft, Companion, DecisionAssistant, DecisionInput, DecisionModeDetection, Intensity, LeisurePlan, MobilityCost, Mood, ParsedConstraints, UserProfile } from "./types";
import { COMPANION_LABELS, MOOD_LABELS, formatDuration, formatMoney } from "./utils";

const moodKeywords: Array<[RegExp, Mood]> = [
  [/累|省心|不想动|躺/, "tired"],
  [/放松|散心|安静|恢复/, "relax"],
  [/吃点好|大餐|犒劳|好吃/, "treat"],
  [/新鲜|没试过|尝试|探索/, "novel"],
  [/运动|活动|出汗|走走|骑行/, "active"],
];

export function extractDecisionCandidates(text: string): string[] {
  const hasLineList = /\n/.test(text);
  const hasCompareIntent = /比较|对比|纠结|候选|还是|或者|\bvs\.?\b/i.test(text);
  if (!hasLineList && !hasCompareIntent) return [];
  const normalized = text
    .replace(/^(?:帮我|请|想让乔伊)?(?:比较|对比|选选|看看|在)?[：:\s]*/i, "")
    .trim();
  if (!normalized) return [];
  const values = normalized
    .split(/[\n,，、]|(?:\s*(?:还是|或者|vs\.?|VS\.?)\s*)/)
    .map((item) => item.replace(/^(?:去|选|考虑)\s*/, "").trim())
    .filter((item) => item.length >= 2 && item.length <= 30 && !/[。！？]/.test(item));
  return values.length >= 2 && values.length <= 4 ? [...new Set(values)] : [];
}

export function detectDecisionMode(input: Pick<DecisionInput, "freeText" | "desiredActivity">, candidateCount = 0): DecisionModeDetection {
  const text = `${input.freeText ?? ""} ${input.desiredActivity ?? ""}`.trim();
  const extractedCandidates = extractDecisionCandidates(input.freeText ?? "");
  if (candidateCount >= 2 || extractedCandidates.length >= 2) {
    return { mode: "compare", reason: `识别到 ${Math.max(candidateCount, extractedCandidates.length)} 个候选`, confidence: "high" };
  }
  if (/给我(?:几个|些)方向|帮我筛|筛一筛|缩小范围|给几个选择|给我备选/.test(text)) {
    return { mode: "narrow", reason: "你希望先收敛到几个不同方向", confidence: "high" };
  }
  if (!text || /你定|没想法|直接选|直接决定|交给你|随便|都可以/.test(text)) {
    return { mode: "direct", reason: text ? "你希望乔伊直接给出结论" : "暂时没有候选，先由乔伊直接决定", confidence: text ? "high" : "medium" };
  }
  return { mode: "direct", reason: "当前没有形成明确候选，先给出一个可执行结论", confidence: "low" };
}

function extractRegion(text: string) {
  const nearbySegment = text.split(/[，,。；;\n]/).find((segment) => /附近|周边|一带/.test(segment));
  const nearbyIndex = nearbySegment?.search(/附近|周边|一带/) ?? -1;
  const nearbyRegion = nearbyIndex >= 0
    ? nearbySegment!.slice(0, nearbyIndex).trim().replace(/^.*(?:推荐[：:]?|在|去|靠近|区域[：:]?)/, "").trim().slice(-12)
    : "";
  const explicit = text.match(/(?:区域|商圈)[：:\s]+([\u4e00-\u9fa5A-Za-z0-9·]{2,12})/);
  const region = nearbyRegion || explicit?.[1];
  if (!region) return undefined;
  const ignored = ["室内", "户外", "公司", "家里", "今天", "晚上"];
  return ignored.includes(region) ? undefined : region;
}

function extractDuration(text: string): [number | null, number | null] {
  const range = text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|到|至)\s*(\d+(?:\.\d+)?)\s*(小时|分钟)/);
  if (range) {
    const factor = range[3] === "小时" ? 60 : 1;
    return [Math.round(Number(range[1]) * factor), Math.round(Number(range[2]) * factor)];
  }
  const single = text.match(/(?:大约|约|时长|需要)?\s*(\d+(?:\.\d+)?)\s*(小时|分钟)/);
  if (!single) return [null, null];
  const value = Math.round(Number(single[1]) * (single[2] === "小时" ? 60 : 1));
  return [value, value];
}

function extractCandidateCompanions(text: string): Companion[] {
  const normalized = text.replace(/朋友推荐|好友推荐/g, "");
  const companions: Companion[] = [];
  if (/一个人|独自|独处|单人/.test(normalized)) companions.push("solo");
  if (/情侣|伴侣|约会/.test(normalized)) companions.push("partner");
  if (/朋友|好友/.test(normalized)) companions.push("friends");
  if (/同事|同僚/.test(normalized)) companions.push("colleagues");
  if (/亲子|家人|家庭/.test(normalized)) companions.push("family");
  return companions;
}

export const localDecisionAssistant: DecisionAssistant = {
  parseDecisionText(text: string): ParsedConstraints {
    const normalized = text.trim();
    const result: ParsedConstraints = { desiredTags: [], excludedTags: [], labels: [] };
    if (!normalized) return result;

    const budget = normalized.match(/(?:预算|人均|不超过|最多|控制在)[^0-9]{0,5}(\d{2,4})/);
    if (budget) {
      result.budgetMax = Number(budget[1]);
      result.labels.push(`预算 ≤ ¥${budget[1]}`);
    }
    const travel = normalized.match(/(\d{1,3})\s*分钟(?:内|以内)/);
    if (travel) {
      result.maxTravelMinutes = Number(travel[1]);
      result.labels.push(`${travel[1]} 分钟内`);
    }
    if (/室内|不想淋雨|下雨|怕冷|怕热/.test(normalized)) {
      result.indoorOutdoor = "indoor";
      result.labels.push("室内优先");
    } else if (/户外|晒太阳|公园|室外/.test(normalized)) {
      result.indoorOutdoor = "outdoor";
      result.labels.push("户外优先");
    }
    const region = extractRegion(normalized);
    if (region) {
      result.region = region;
      result.labels.push(region);
    }

    const exclusions: Array<[RegExp, string, string]> = [
      [/不吃辣|不要辣|不能吃辣/, "辣", "不吃辣"],
      [/不喝酒|不要酒/, "酒", "不喝酒"],
      [/不想走|少走路|不能走太多/, "步行", "少走路"],
      [/不排队|不想排队/, "排队", "不排队"],
      [/不运动|不想动/, "运动", "不运动"],
      [/不想吃饭|不吃饭/, "餐饮", "不以吃饭为主"],
    ];
    exclusions.forEach(([pattern, tag, label]) => {
      if (pattern.test(normalized)) {
        result.excludedTags.push(tag);
        result.labels.push(label);
      }
    });

    const desires: Array<[RegExp, string, string]> = [
      [/想吃|晚餐|火锅|烧烤|面|好吃/, "餐饮", "想吃东西"],
      [/咖啡|喝点东西/, "咖啡", "想喝点东西"],
      [/电影|看个片/, "电影", "想看电影"],
      [/散步|走走|逛逛/, "散步", "想走走"],
      [/运动|出汗|健身|游泳|骑行/, "运动", "想活动"],
      [/看展|展览|博物馆/, "展览", "想看展"],
      [/看书|书店|阅读/, "阅读", "想安静阅读"],
    ];
    desires.forEach(([pattern, tag, label]) => {
      if (pattern.test(normalized)) {
        result.desiredTags.push(tag);
        result.labels.push(label);
      }
    });

    const labels = [...new Set(result.labels)].slice(0, 5);
    const hardLabels = new Set(labels.filter((label) => /预算|分钟|室内|户外|不吃|不喝|不排|不运动|不以/.test(label)));
    result.tags = labels.map((label, index) => ({ id: `tag-${index}-${label}`, label, kind: hardLabels.has(label) ? "hard" : result.region === label ? "context" : "soft", confidence: result.region === label ? "medium" : "high", confirmed: true }));
    if (!labels.length && normalized) result.tags.push({ id: "tag-unresolved", label: normalized.slice(0, 18), kind: "context", confidence: "low", confirmed: false });
    return { ...result, labels };
  },

  structureCandidate(text: string, profile: UserProfile): CandidateDraft {
    const clean = text.replace(/https?:\/\/\S+/g, "").trim();
    const firstLine = clean.split(/[\n。；;，,]/)[0]?.trim() || "未命名候选";
    const name = firstLine.replace(/^(想去|收藏|朋友推荐|推荐)[：:\s]*/, "").slice(0, 30);
    const typeRules: Array<[RegExp, string]> = [
      [/咖啡|coffee/i, "咖啡馆"],
      [/餐厅|饭店|火锅|烧烤|面馆|料理|菜/, "餐厅"],
      [/展|博物馆|美术馆/, "展览"],
      [/公园|徒步|骑行/, "户外"],
      [/电影|影院/, "电影"],
      [/酒吧|清吧/, "酒吧"],
      [/健身|游泳|攀岩|球馆/, "运动"],
    ];
    const type = typeRules.find(([rule]) => rule.test(clean))?.[1] ?? "其他";
    const indoorOutdoor = /公园|户外|徒步|骑行|露营/.test(clean) ? "outdoor" : "indoor";
    const moods = moodKeywords.filter(([rule]) => rule.test(clean)).map(([, mood]) => mood);
    const region = extractRegion(clean) ?? profile.defaultRegion;
    const budget = clean.match(/(?:预算|人均|不超过|最多|控制在)[^0-9]{0,5}(\d{1,4})/);
    const [durationMin, durationMax] = extractDuration(clean);
    const intensity: Intensity | null = /低强度|轻松|不累/.test(clean) ? "low" : /高强度|暴汗|剧烈/.test(clean) ? "high" : /中等强度/.test(clean) ? "medium" : null;
    const mobilityCost: MobilityCost | null = /附近|就近|步行可达/.test(clean) ? "low" : /郊区|跨城|远途/.test(clean) ? "high" : /交通方便|地铁可达/.test(clean) ? "medium" : null;
    return {
      name,
      type,
      city: profile.city,
      region,
      budgetMax: budget ? Number(budget[1]) : null,
      durationMin,
      durationMax,
      intensity,
      companions: extractCandidateCompanions(clean),
      mobilityCost,
      repeatable: false,
      notes: text.trim(),
      moodTags: moods.length ? [...new Set(moods)] : ["decide"],
      indoorOutdoor,
    };
  },

  explainRecommendation(plan: LeisurePlan, input: DecisionInput, score: number): string[] {
    const reasons: string[] = [];
    if (plan.moodTags.includes(input.mood)) reasons.push(`符合你现在“${MOOD_LABELS[input.mood]}”的状态`);
    if (plan.companions.includes(input.companion)) reasons.push(`适合${COMPANION_LABELS[input.companion]}安排，执行门槛低`);
    if (input.budgetMax || input.parsed.budgetMax) reasons.push(`${plan.budgetKind === "ceiling" ? `预算上限 ¥${plan.budgetMax} / 人` : formatMoney(plan.budgetMin, plan.budgetMax)}，在本次预算内`);
    else reasons.push(`${formatDuration(plan.durationMin, plan.durationMax)}，与你的空闲时间匹配`);
    if (plan.source === "personal") reasons.unshift("来自你的真实候选，不需要再搜索具体地点");
    if (score >= 80 && reasons.length < 3) reasons.push("关键条件已满足，可以直接开始行动");
    return [...new Set(reasons)].slice(0, 3);
  },
};
