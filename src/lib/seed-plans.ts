import type { Companion, IndoorOutdoor, Intensity, LeisurePlan, MobilityCost, Mood, Novelty } from "./types";

type PlanSeed = {
  id: string;
  name: string;
  duration: [number, number];
  budget: [number, number];
  intensity: Intensity;
  companions: Companion[];
  environment: Exclude<IndoorOutdoor, "any">;
  moods: Mood[];
  novelty: Novelty;
  mobilityCost?: MobilityCost;
  components: string[];
  constraints?: string[];
  description: string;
};

const everyone: Companion[] = ["solo", "partner", "friends", "colleagues", "family"];
const social: Companion[] = ["partner", "friends", "colleagues", "family"];

function plan(seed: PlanSeed): LeisurePlan {
  return {
    id: seed.id,
    name: seed.name,
    source: "seed",
    durationMin: seed.duration[0],
    durationMax: seed.duration[1],
    budgetMin: seed.budget[0],
    budgetMax: seed.budget[1],
    intensity: seed.intensity,
    companions: seed.companions,
    indoorOutdoor: seed.environment,
    moodTags: seed.moods,
    novelty: seed.novelty,
    mobilityCost: seed.mobilityCost ?? "medium",
    cityDependency: "weak",
    components: seed.components,
    constraints: seed.constraints ?? [],
    description: seed.description,
  };
}

export const SEED_PLANS: LeisurePlan[] = [
  plan({ id: "afterwork_001", name: "附近热食晚餐 + 随便走走", duration: [90, 150], budget: [80, 160], intensity: "low", companions: everyone, environment: "mixed", moods: ["tired", "relax", "decide"], novelty: "familiar", mobilityCost: "low", components: ["晚餐", "散步"], constraints: ["户外部分可取消"], description: "先吃一顿不费脑筋的热食，再用十几分钟慢走给今天收尾。" }),
  plan({ id: "afterwork_002", name: "电影 + 一份夜宵", duration: [150, 210], budget: [100, 220], intensity: "low", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["tired", "relax", "decide"], novelty: "balanced", components: ["电影", "夜宵"], description: "选一场合适时段的电影，结束后补一份简单夜宵。" }),
  plan({ id: "afterwork_003", name: "轻量训练 + 清爽晚餐", duration: [90, 150], budget: [50, 150], intensity: "medium", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["active", "relax"], novelty: "familiar", components: ["运动", "晚餐"], description: "完成一组不追求极限的训练，再吃一顿负担较小的晚餐。" }),
  plan({ id: "afterwork_004", name: "安静咖啡馆 + 自己待会儿", duration: [60, 120], budget: [30, 80], intensity: "low", companions: ["solo"], environment: "indoor", moods: ["tired", "relax"], novelty: "familiar", components: ["咖啡", "独处"], description: "找个安静座位，喝点东西，把下班后的第一小时留给自己。" }),
  plan({ id: "afterwork_005", name: "便利晚餐 + 回家泡澡", duration: [60, 100], budget: [30, 90], intensity: "low", companions: ["solo", "partner"], environment: "indoor", moods: ["tired", "decide"], novelty: "familiar", mobilityCost: "low", components: ["晚餐", "居家放松"], description: "把外出步骤压到最低，用一顿方便晚餐和热水澡恢复精力。" }),
  plan({ id: "afterwork_006", name: "小馆尝鲜 + 饭后甜品", duration: [100, 180], budget: [120, 260], intensity: "low", companions: social, environment: "indoor", moods: ["treat", "novel"], novelty: "novel", components: ["晚餐", "甜品"], description: "把今晚留给一种没试过的口味，再用小份甜品结束。" }),
  plan({ id: "afterwork_007", name: "书店闲逛 + 一杯热饮", duration: [70, 130], budget: [25, 100], intensity: "low", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["relax", "novel"], novelty: "balanced", components: ["书店", "热饮"], description: "不设购买目标，随手翻书，挑一杯热饮慢慢结束一天。" }),
  plan({ id: "afterwork_008", name: "桌游店轻松局", duration: [120, 180], budget: [50, 120], intensity: "low", companions: ["partner", "friends", "colleagues"], environment: "indoor", moods: ["relax", "novel"], novelty: "balanced", components: ["桌游", "社交"], description: "选规则容易上手的桌游，玩一局就结束，不把晚上排满。" }),
  plan({ id: "afterwork_009", name: "江边或街区慢走", duration: [50, 100], budget: [0, 40], intensity: "low", companions: everyone, environment: "outdoor", moods: ["relax", "active"], novelty: "familiar", mobilityCost: "low", components: ["散步", "聊天"], constraints: ["不适合恶劣天气"], description: "挑一条熟悉且照明良好的路线，慢走到身体放松为止。" }),
  plan({ id: "afterwork_010", name: "居家投影夜 + 简单零食", duration: [90, 180], budget: [20, 80], intensity: "low", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["tired", "relax", "decide"], novelty: "familiar", mobilityCost: "low", components: ["居家观影", "零食"], description: "只选一部片和一份零食，不再继续搜索片单。" }),
  plan({ id: "afterwork_011", name: "一碗面 + 夜间超市补给", duration: [60, 110], budget: [35, 90], intensity: "low", companions: everyone, environment: "mixed", moods: ["tired", "decide"], novelty: "familiar", components: ["晚餐", "采购"], description: "吃一份快速热食，顺路补齐未来两天最需要的生活用品。" }),
  plan({ id: "afterwork_012", name: "下班后一小时游泳", duration: [70, 110], budget: [40, 100], intensity: "medium", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["active", "relax"], novelty: "balanced", components: ["游泳", "淋浴"], description: "不计距离和配速，完成一次以舒展为目标的短时游泳。" }),
  plan({ id: "afterwork_013", name: "花店小逛 + 回家整理", duration: [60, 100], budget: [40, 150], intensity: "low", companions: ["solo", "partner"], environment: "mixed", moods: ["relax", "novel"], novelty: "novel", components: ["花店", "居家整理"], description: "带一小束花或一盆绿植回家，顺手整理一处生活空间。" }),
  plan({ id: "afterwork_014", name: "清吧聊天一小时", duration: [70, 120], budget: [80, 180], intensity: "low", companions: ["partner", "friends", "colleagues"], environment: "indoor", moods: ["relax", "treat"], novelty: "balanced", components: ["小酌", "聊天"], description: "选安静、方便说话的环境，只坐一轮，把重点留给聊天。" }),
  plan({ id: "afterwork_015", name: "社区小店晚餐", duration: [60, 120], budget: [50, 130], intensity: "low", companions: everyone, environment: "indoor", moods: ["tired", "treat", "decide"], novelty: "balanced", mobilityCost: "low", components: ["晚餐"], description: "去交通成本低的小店，点一份有满足感但不过量的晚餐。" }),
  plan({ id: "afterwork_016", name: "夜骑短路线", duration: [60, 120], budget: [0, 60], intensity: "medium", companions: ["solo", "partner", "friends"], environment: "outdoor", moods: ["active", "novel"], novelty: "balanced", components: ["骑行", "休息"], constraints: ["需要安全路线", "不适合恶劣天气"], description: "沿熟悉路线完成一段轻量夜骑，在体力下降前返程。" }),
  plan({ id: "afterwork_017", name: "手作体验小课", duration: [90, 180], budget: [100, 280], intensity: "low", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["novel", "relax"], novelty: "novel", components: ["手作", "体验"], description: "完成一次门槛低、当晚能带走成品的手作体验。" }),
  plan({ id: "afterwork_018", name: "KTV 两小时轻唱", duration: [120, 180], budget: [80, 220], intensity: "medium", companions: ["partner", "friends", "colleagues"], environment: "indoor", moods: ["relax", "active"], novelty: "familiar", components: ["唱歌", "社交"], description: "控制在两小时内，唱熟悉的歌，避免把工作日晚间拉得过长。" }),
  plan({ id: "afterwork_019", name: "回家做一道新菜", duration: [80, 140], budget: [30, 100], intensity: "medium", companions: ["solo", "partner", "friends", "family"], environment: "indoor", moods: ["novel", "treat"], novelty: "novel", components: ["买菜", "烹饪"], description: "只挑战一道步骤清晰的新菜，其他搭配全部从简。" }),
  plan({ id: "afterwork_020", name: "拉伸恢复 + 早睡准备", duration: [50, 90], budget: [0, 30], intensity: "low", companions: ["solo", "partner"], environment: "indoor", moods: ["tired", "relax", "decide"], novelty: "familiar", mobilityCost: "low", components: ["拉伸", "恢复"], description: "用二十分钟轻拉伸和一轮洗护，把今晚直接切换到恢复模式。" }),
  plan({ id: "afterwork_021", name: "保龄球轻松局", duration: [90, 150], budget: [70, 180], intensity: "medium", companions: ["partner", "friends", "colleagues", "family"], environment: "indoor", moods: ["active", "novel"], novelty: "balanced", components: ["保龄球", "社交"], description: "打一到两局即可，不追求成绩，重点是轻量活动和交流。" }),
  plan({ id: "afterwork_022", name: "夜间摄影散步", duration: [60, 120], budget: [0, 50], intensity: "low", companions: ["solo", "partner", "friends"], environment: "outdoor", moods: ["novel", "relax"], novelty: "novel", components: ["摄影", "散步"], constraints: ["不适合恶劣天气"], description: "选一个熟悉街区，以三个画面为目标完成短距离拍摄。" }),
  plan({ id: "afterwork_023", name: "按摩放松 + 简餐", duration: [100, 180], budget: [160, 360], intensity: "low", companions: ["solo", "partner"], environment: "indoor", moods: ["tired", "treat", "relax"], novelty: "familiar", components: ["按摩", "简餐"], description: "先完成一段放松护理，再就近吃一顿不用排队的简餐。" }),
  plan({ id: "afterwork_024", name: "朋友碰面 + 共享晚餐", duration: [120, 180], budget: [100, 240], intensity: "low", companions: ["friends", "colleagues"], environment: "indoor", moods: ["relax", "treat"], novelty: "balanced", components: ["晚餐", "聊天"], description: "选交通折中的地点和适合分享的餐食，把时间集中在见面。" }),
  plan({ id: "weekend_001", name: "展览 + 咖啡", duration: [180, 300], budget: [80, 220], intensity: "low", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["novel", "relax"], novelty: "novel", components: ["展览", "咖啡"], description: "看一个主题明确的展览，再找附近咖啡馆消化感受。" }),
  plan({ id: "weekend_002", name: "公园慢走 + 轻食", duration: [150, 240], budget: [30, 120], intensity: "low", companions: everyone, environment: "outdoor", moods: ["relax", "active"], novelty: "familiar", components: ["公园", "轻食"], constraints: ["不适合恶劣天气"], description: "走一段有树荫或水景的路线，再吃一顿简单轻食。" }),
  plan({ id: "weekend_003", name: "旧街区漫游 + 小店午餐", duration: [180, 330], budget: [80, 220], intensity: "medium", companions: ["solo", "partner", "friends", "family"], environment: "mixed", moods: ["novel", "active"], novelty: "novel", components: ["街区", "午餐"], description: "只选一个街区，边走边看，在途中挑一家顺眼的小店吃饭。" }),
  plan({ id: "weekend_004", name: "博物馆半日", duration: [180, 300], budget: [0, 150], intensity: "low", companions: everyone, environment: "indoor", moods: ["novel", "relax"], novelty: "balanced", components: ["博物馆", "休息"], description: "只看一个常设或临时主题，中途留出坐下休息的时间。" }),
  plan({ id: "weekend_005", name: "早午餐 + 书店", duration: [180, 300], budget: [100, 260], intensity: "low", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["treat", "relax"], novelty: "balanced", components: ["早午餐", "书店"], description: "吃一顿不赶时间的早午餐，再去书店随意翻看。" }),
  plan({ id: "weekend_006", name: "郊野轻徒步", duration: [240, 360], budget: [30, 150], intensity: "medium", companions: ["partner", "friends", "family"], environment: "outdoor", moods: ["active", "novel"], novelty: "novel", mobilityCost: "high", components: ["徒步", "补给"], constraints: ["不适合恶劣天气", "需要基础体力"], description: "选择成熟短路线，预留返程时间，不追求里程。" }),
  plan({ id: "weekend_007", name: "菜市场采购 + 在家做饭", duration: [180, 300], budget: [60, 180], intensity: "medium", companions: ["solo", "partner", "friends", "family"], environment: "mixed", moods: ["treat", "novel"], novelty: "balanced", components: ["采购", "烹饪"], description: "围绕一顿饭采购，不囤货，回家一起完成两道菜。" }),
  plan({ id: "weekend_008", name: "陶艺或绘画体验", duration: [180, 300], budget: [160, 380], intensity: "low", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["novel", "relax"], novelty: "novel", components: ["手作", "创作"], description: "参加一场零基础可完成的创作体验，把半天用在专注做一件事。" }),
  plan({ id: "weekend_009", name: "室内运动 + 恢复餐", duration: [180, 300], budget: [80, 240], intensity: "medium", companions: ["solo", "partner", "friends"], environment: "indoor", moods: ["active", "treat"], novelty: "balanced", components: ["运动", "餐饮"], description: "选攀岩、羽毛球或游泳之一，结束后安排一顿恢复餐。" }),
  plan({ id: "weekend_010", name: "城市骑行 + 中途咖啡", duration: [180, 330], budget: [40, 160], intensity: "medium", companions: ["solo", "partner", "friends"], environment: "outdoor", moods: ["active", "novel"], novelty: "novel", components: ["骑行", "咖啡"], constraints: ["需要安全路线", "不适合恶劣天气"], description: "规划一条有明确折返点的城市路线，中途停一次喝咖啡。" }),
  plan({ id: "weekend_011", name: "图书馆安静半日", duration: [180, 300], budget: [0, 60], intensity: "low", companions: ["solo"], environment: "indoor", moods: ["relax", "tired"], novelty: "familiar", components: ["阅读", "独处"], description: "带一本想读的书或一个小目标，在安静环境里待半天。" }),
  plan({ id: "weekend_012", name: "朋友家下午茶 + 桌游", duration: [180, 360], budget: [50, 160], intensity: "low", companions: ["friends", "family"], environment: "indoor", moods: ["relax", "treat"], novelty: "familiar", components: ["下午茶", "桌游"], description: "每人带一份小食，选一款规则简单的桌游，轻松待一个下午。" }),
];

export const AFTERWORK_SEED_COUNT = SEED_PLANS.filter((item) => item.id.startsWith("afterwork_")).length;
export const WEEKEND_SEED_COUNT = SEED_PLANS.filter((item) => item.id.startsWith("weekend_")).length;
