import "server-only";
import { z } from "zod";
import { localDecisionAssistant } from "@/src/lib/assistant";
import type { AssistantExplainRequest, AssistantExplainResponse, AssistantGuideRequest, AssistantGuideResponse, AssistantParseResponse, ParsedConstraints } from "@/src/lib/types";

const tagSchema = z.object({ id: z.string().max(80), label: z.string().min(1).max(30), kind: z.enum(["hard", "soft", "context"]), confidence: z.enum(["high", "medium", "low"]), confirmed: z.boolean() });
const parsedSchema = z.object({
  budgetMax: z.number().nonnegative().max(100000).optional(), region: z.string().max(30).optional(), indoorOutdoor: z.enum(["indoor", "outdoor"]).optional(),
  desiredTags: z.array(z.string().max(20)).max(8), excludedTags: z.array(z.string().max(20)).max(8), labels: z.array(z.string().max(30)).max(5),
  maxTravelMinutes: z.number().int().positive().max(300).optional(), tags: z.array(tagSchema).max(6).optional(),
});
const reasonsSchema = z.object({ reasons: z.array(z.string().min(2).max(80)).min(1).max(3) });
const guideSchema = z.object({
  title: z.string().min(2).max(40),
  ingredients: z.array(z.string().min(1).max(40)).min(1).max(8),
  actions: z.array(z.string().min(2).max(120)).min(3).max(5),
  reminders: z.array(z.string().min(2).max(80)).min(1).max(3),
  durationMin: z.number().int().min(10).max(180),
});

const RULE_RECIPES = [
  { title: "番茄鸡蛋面", ingredients: ["番茄 2 个", "鸡蛋 2 个", "面条 1 份", "小葱", "盐", "食用油"], actions: ["番茄切块，鸡蛋打散，小葱切末。", "热锅加油炒熟鸡蛋，盛出备用。", "原锅炒软番茄，加水煮开后下面条。", "面条熟后放回鸡蛋，调味并撒葱花。"], reminders: ["鸡蛋需彻底加热；如对蛋类过敏请改选其他方案。"], durationMin: 25 },
  { title: "菌菇豆腐烩饭", ingredients: ["米饭 1 碗", "嫩豆腐 1 盒", "鲜菌菇 200 克", "青菜", "生抽", "食用油"], actions: ["菌菇和青菜洗净切好，豆腐切块。", "热锅加油炒香菌菇，加少量水和生抽。", "放入豆腐小火煮透，再加入青菜。", "汤汁稍收浓后浇在热米饭上。"], reminders: ["菌菇必须充分熟透；不食豆制品时请选择其他方案。"], durationMin: 30 },
  { title: "清炒时蔬盖饭", ingredients: ["米饭 1 碗", "当季叶菜 250 克", "胡萝卜半根", "蒜 2 瓣", "盐", "食用油"], actions: ["蔬菜洗净沥干，胡萝卜切片，蒜切末。", "热锅加油爆香蒜末，先炒胡萝卜。", "加入叶菜大火翻炒至完全熟透。", "少量盐调味，盖到热米饭上。"], reminders: ["蔬菜应清洗干净并彻底加热；过敏和忌口请自行复核。"], durationMin: 22 },
] as const;

function jsonContent(value: string) {
  const clean = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(clean) as unknown;
}

async function qwen(messages: Array<{ role: "system" | "user"; content: string }>) {
  const key = process.env.DASHSCOPE_API_KEY;
  if (!key) throw new Error("未配置通义千问");
  const endpoint = process.env.DASHSCOPE_BASE_URL ?? "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, signal: AbortSignal.timeout(6000), cache: "no-store", body: JSON.stringify({ model: process.env.DASHSCOPE_MODEL ?? "qwen3.7-plus", messages, temperature: 0.1, response_format: { type: "json_object" } }) });
      if (!response.ok) throw new Error(`Qwen HTTP ${response.status}`);
      const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error("Qwen 没有返回内容");
      return jsonContent(content);
    } catch (error) { lastError = error; }
  }
  throw lastError instanceof Error ? lastError : new Error("Qwen 请求失败");
}

function normalizeParsed(parsed: z.infer<typeof parsedSchema>): ParsedConstraints {
  const labels = [...new Set(parsed.labels)].slice(0, 5);
  return { ...parsed, desiredTags: [...new Set(parsed.desiredTags)], excludedTags: [...new Set(parsed.excludedTags)], labels, tags: parsed.tags?.map((tag, index) => ({ ...tag, id: tag.id || `qwen-tag-${index}`, confirmed: tag.confidence !== "low" })) };
}

export async function parseDecisionWithAi(text: string): Promise<AssistantParseResponse> {
  const fallback = localDecisionAssistant.parseDecisionText(text);
  if (!text.trim() || !process.env.DASHSCOPE_API_KEY) return { parsed: fallback, provider: "local", degraded: Boolean(text.trim()), degradationReason: text.trim() ? "通义千问未配置，已使用本地规则" : null };
  try {
    const raw = await qwen([
      { role: "system", content: "你是生活决策条件解析器。只提取用户明确表达的条件，不补充地点、价格或事实。仅返回 JSON，字段限于 budgetMax,region,indoorOutdoor,desiredTags,excludedTags,labels,maxTravelMinutes,tags。tags 每项含 id,label,kind(hard/soft/context),confidence(high/medium/low),confirmed。labels 最多5项。" },
      { role: "user", content: text.slice(0, 500) },
    ]);
    return { parsed: normalizeParsed(parsedSchema.parse(raw)), provider: "qwen", degraded: false, degradationReason: null };
  } catch { return { parsed: fallback, provider: "local", degraded: true, degradationReason: "通义千问解析失败，已使用本地规则" }; }
}

function unsupportedFact(reason: string, request: AssistantExplainRequest) {
  const source = JSON.stringify(request);
  const numbers = reason.match(/\d+(?:\.\d+)?/g) ?? [];
  if (numbers.some((value) => !source.includes(value))) return true;
  const sensitiveClaims = ["评分", "星级", "营业至", "位于", "地址是"];
  return sensitiveClaims.some((claim) => reason.includes(claim) && !source.includes(claim));
}

export async function explainWithAi(request: AssistantExplainRequest): Promise<AssistantExplainResponse> {
  const fallback = [...new Set(request.groundedReasons)].slice(0, 3);
  if (!process.env.DASHSCOPE_API_KEY) return { reasons: fallback, provider: "local", degraded: true, degradationReason: "通义千问未配置，保留规则理由" };
  try {
    const raw = await qwen([
      { role: "system", content: "你只负责把给定理由改写成简洁自然的中文。不得新增商户、地址、价格、营业时间、评分、距离、路线或任何输入中没有的数字。只返回 {\"reasons\":[...]}，最多3条。" },
      { role: "user", content: JSON.stringify(request) },
    ]);
    const parsed = reasonsSchema.parse(raw);
    if (parsed.reasons.some((reason) => unsupportedFact(reason, request))) throw new Error("模型加入未提供事实");
    return { reasons: [...new Set(parsed.reasons)].slice(0, 3), provider: "qwen", degraded: false, degradationReason: null };
  } catch { return { reasons: fallback, provider: "local", degraded: true, degradationReason: "通义千问表达失败，保留规则理由" }; }
}

function normalizedExclusionTerms(tags: string[]) {
  const direct = tags.flatMap((tag) => tag.normalize("NFKC").toLowerCase().split(/[、,，/；;\s]+/))
    .map((tag) => tag.replace(/不要|不能吃|不吃|不含|避免|忌口|过敏|少放|少吃/g, "").replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((tag) => tag.length >= 1 && tag.length <= 16);
  const expanded = direct.flatMap((term) => {
    if (/蛋类|禽蛋/.test(term)) return [term, "鸡蛋", "蛋"];
    if (/豆制品|大豆/.test(term)) return [term, "豆腐", "豆"];
    if (/蘑菇/.test(term)) return [term, "菌菇", "菇"];
    if (/菌菇/.test(term)) return [term, "蘑菇", "菇"];
    if (/坚果/.test(term)) return [term, "花生", "核桃", "杏仁"];
    if (/乳制品|奶制品/.test(term)) return [term, "牛奶", "奶", "芝士", "奶酪"];
    if (/海鲜/.test(term)) return [term, "鱼", "虾", "蟹", "贝"];
    if (/麸质/.test(term)) return [term, "面条", "面粉", "小麦"];
    return [term];
  });
  return [...new Set(expanded)];
}

function recipeConflicts(recipe: { title: string; ingredients: readonly string[]; actions: readonly string[]; reminders: readonly string[] }, request: AssistantGuideRequest) {
  const content = [recipe.title, ...recipe.ingredients, ...recipe.actions, ...recipe.reminders].join(" ").normalize("NFKC").toLowerCase();
  return normalizedExclusionTerms(request.context.excludedTags).some((term) => content.includes(term));
}

function safeExternalExclusions(tags: string[]) {
  return tags.filter((tag) => !/\d{2,}[.,，]\d{2,}|\d{3,}号|[省市区县][^，,]{0,20}[路街道弄巷]|邀请码|密钥|key/i.test(tag)).slice(0, 8);
}

function safePreviousTitle(value: string | undefined) {
  if (!value || /\d{2,}[.,，]\d{2,}|\d{3,}号|[省市区县][^，,]{0,20}[路街道弄巷]|邀请码|密钥|key/i.test(value)) return undefined;
  return value;
}

function ruleGuide(request: AssistantGuideRequest, reason: string | null): AssistantGuideResponse {
  const recipe = RULE_RECIPES.find((item) => item.title !== request.previousTitle && !recipeConflicts(item, request));
  if (!recipe) return { available: false, title: "暂无安全菜谱", ingredients: [], actions: [], reminders: ["当前排除项下没有可安全确认的内置菜谱，请返回修改忌口条件。"], durationMin: 0, provider: "rules", degraded: true, degradationReason: "没有不含明确排除食材的安全菜谱" };
  return { available: true, ...recipe, ingredients: [...recipe.ingredients], actions: [...recipe.actions], reminders: [...recipe.reminders], provider: "rules", degraded: Boolean(reason), degradationReason: reason };
}

export async function guideWithAi(request: AssistantGuideRequest): Promise<AssistantGuideResponse> {
  if (!process.env.DASHSCOPE_API_KEY) return ruleGuide(request, "通义千问未配置，已使用内置菜谱");
  try {
    const externalContext = { task: "生成一道居家菜谱", durationMax: request.plan.durationMax, budgetMax: request.plan.budgetMax, mood: request.context.mood, companion: request.context.companion, excludedTags: safeExternalExclusions(request.context.excludedTags), previousTitle: safePreviousTitle(request.previousTitle) };
    const raw = await qwen([
      { role: "system", content: "你只生成一道适合在家完成的具体菜谱。不得生成商户、地址、价格、路线或虚构事实。必须避开 excludedTags 和 previousTitle。只返回 JSON：title、ingredients(1至8项)、actions(3至5步)、reminders(1至3条)、durationMin(10至180)。步骤要可执行，提醒必须包含过敏或食品安全核对。" },
      { role: "user", content: JSON.stringify(externalContext) },
    ]);
    const parsed = guideSchema.parse(raw);
    if (parsed.title === request.previousTitle || parsed.durationMin > request.plan.durationMax || recipeConflicts(parsed, request)) throw new Error("菜谱未满足排除条件");
    return { available: true, ...parsed, provider: "qwen", degraded: false, degradationReason: null };
  } catch {
    return ruleGuide(request, "通义千问菜谱生成失败，已使用内置菜谱");
  }
}
