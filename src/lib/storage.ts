import { z } from "zod";
import { parsePreferenceText, parseRestrictionText } from "./personalization";
import { SEED_PLANS } from "./seed-plans";
import {
  SCHEMA_VERSION,
  type AppState,
  type Arrangement,
  type DecisionSession,
  type ExperienceFeedback,
  type ExecutionGuide,
  type LeisurePlan,
  type PersonalCandidate,
  type Preference,
  type PreferenceSignal,
  type Restriction,
  type RestrictionRule,
  type Schedule,
} from "./types";

export const STORAGE_KEY = "choice-ai:v0.5:state";
export const LEGACY_STORAGE_KEY = "choice-ai:v0.1:state";
export const CORRUPT_BACKUP_KEY = "choice-ai:v0.5:corrupt-backup";
export const MIGRATION_BACKUP_PREFIX = "choice-ai:v0.1:backup:";

function now() { return new Date().toISOString(); }

function categoryForPlan(plan: LeisurePlan): LeisurePlan["category"] {
  const text = [plan.name, plan.description, ...plan.components].join(" ");
  if (/公园|散步|漫游|滨水|滨江|徒步|骑行|街区/.test(text)) return "park";
  if (/运动|训练|游泳|攀岩|羽毛球|保龄球|唱歌|KTV/i.test(text)) return "generic";
  if (/餐|吃|料理|火锅|晚饭|早午餐/.test(text)) return "restaurant";
  if (/咖啡|茶|清吧|小酌/.test(text)) return "cafe";
  if (/电影|影院/.test(text)) return "cinema";
  if (/展|馆|博物/.test(text)) return "museum";
  return "generic";
}

function defaultGenericPlans() {
  return SEED_PLANS.map((plan) => ({ ...plan, category: categoryForPlan(plan), active: true, weight: 1, supportedCities: [] }));
}

export function createEmptyState(): AppState {
  return {
    schemaVersion: SCHEMA_VERSION,
    profile: { city: "", defaultRegion: "", defaultCompanion: "solo", feedbackEnabled: true, onboardingCompletedAt: null, savedPlaces: [] },
    joyProfile: { nickname: "乔伊", color: "teal", accessory: "none", voice: "relaxed", customStyle: "", motionEnabled: true },
    preferences: [], restrictions: [], candidates: [], sessions: [], recommendationSnapshots: [], choices: [],
    schedules: [], arrangements: [], feedback: [], souvenirs: [],
    roomState: { featuredSouvenirIds: [], hiddenSouvenirIds: [] },
    placeCache: [], genericPlans: defaultGenericPlans(),
    settings: { adminEnabled: false, providerMode: "mock", feedbackPausedUntil: null, feedbackSkipStreak: 0, placeBlacklist: [], placeCategoryCorrections: {}, joyDensity: "standard", joyMotionEnabled: true },
    events: [], lastFeedbackPromptAt: null,
  };
}

const envelopeSchema = z.object({ schemaVersion: z.number() }).passthrough();
const preferenceSignals = new Set<PreferenceSignal>(["quiet", "low_intensity", "novel", "indoor", "outdoor", "low_mobility", "solo", "social", "food", "exhibition", "active"]);

function migratePreference(value: unknown): Preference {
  const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const label = typeof item.label === "string" ? item.label : "未命名偏好";
  const direction = item.direction === "dislike" ? "dislike" : "like";
  const parsed = parsePreferenceText(label, direction);
  const createdAt = typeof item.createdAt === "string" ? item.createdAt : typeof item.confirmedAt === "string" ? item.confirmedAt : new Date(0).toISOString();
  return {
    id: typeof item.id === "string" ? item.id : `legacy-pref-${label}`,
    label, direction,
    strength: item.strength === 1 || item.strength === 3 ? item.strength : 2,
    source: item.source === "feedback" ? "feedback" : item.source === "behavior" ? "behavior" : "explicit",
    signal: typeof item.signal === "string" && preferenceSignals.has(item.signal as PreferenceSignal) ? item.signal as PreferenceSignal : parsed.signal,
    status: item.status === "pending" ? "pending" : "confirmed",
    scenario: item.scenario === "solo" || item.scenario === "partner" || item.scenario === "friends" || item.scenario === "worknight" || item.scenario === "weekend" ? item.scenario : "global",
    evidenceCount: typeof item.evidenceCount === "number" ? item.evidenceCount : 1,
    confirmedAt: item.status === "pending" ? null : typeof item.confirmedAt === "string" ? item.confirmedAt : createdAt,
    createdAt,
  };
}

function isRestrictionRule(value: unknown): value is RestrictionRule {
  if (!value || typeof value !== "object") return false;
  const rule = value as Record<string, unknown>;
  if (rule.kind === "avoid_long_walk") return true;
  if (rule.kind === "exclude_tag") return typeof rule.value === "string" && rule.value.length > 0;
  if (rule.kind === "max_intensity" || rule.kind === "max_mobility") return rule.value === "low" || rule.value === "medium" || rule.value === "high";
  return rule.kind === "environment" && (rule.value === "indoor" || rule.value === "outdoor");
}

function migrateRestriction(value: unknown): Restriction {
  const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const label = typeof item.label === "string" ? item.label : "未命名限制";
  const parsed = parseRestrictionText(label);
  const scope = item.scope === "food" || item.scope === "activity" || item.scope === "mobility" || item.scope === "general" ? item.scope : parsed.scope;
  return { id: typeof item.id === "string" ? item.id : `legacy-rule-${label}`, label, scope, rule: isRestrictionRule(item.rule) ? item.rule : parsed.rule, confirmedAt: typeof item.confirmedAt === "string" ? item.confirmedAt : new Date(0).toISOString() };
}

function migrateCandidate(value: unknown): PersonalCandidate {
  const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    ...item,
    id: typeof item.id === "string" ? item.id : `legacy-candidate-${String(item.name ?? "unknown")}`,
    name: typeof item.name === "string" ? item.name : "未命名候选",
    type: typeof item.type === "string" ? item.type : "活动",
    city: typeof item.city === "string" ? item.city : "",
    region: typeof item.region === "string" ? item.region : "",
    budgetMax: typeof item.budgetMax === "number" ? item.budgetMax : null,
    durationMin: typeof item.durationMin === "number" ? item.durationMin : null,
    durationMax: typeof item.durationMax === "number" ? item.durationMax : null,
    intensity: item.intensity === "low" || item.intensity === "medium" || item.intensity === "high" ? item.intensity : null,
    companions: Array.isArray(item.companions) ? item.companions as PersonalCandidate["companions"] : [],
    mobilityCost: item.mobilityCost === "low" || item.mobilityCost === "medium" || item.mobilityCost === "high" ? item.mobilityCost : null,
    repeatable: item.repeatable === true,
    detailsConfirmedAt: typeof item.detailsConfirmedAt === "string" ? item.detailsConfirmedAt : null,
    status: item.status === "visited" || item.status === "excluded" ? item.status : "want",
    source: item.source === "search" || item.source === "paste" || item.source === "recommendation" ? item.source : "manual",
    isCommon: item.isCommon === true,
    placeRef: item.placeRef && typeof item.placeRef === "object" ? item.placeRef as PersonalCandidate["placeRef"] : null,
    notes: typeof item.notes === "string" ? item.notes : "",
    moodTags: Array.isArray(item.moodTags) ? item.moodTags as PersonalCandidate["moodTags"] : [],
    indoorOutdoor: item.indoorOutdoor === "outdoor" || item.indoorOutdoor === "mixed" ? item.indoorOutdoor : "indoor",
    createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date(0).toISOString(),
    updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : new Date(0).toISOString(),
  } as PersonalCandidate;
}

function migrateSession(value: unknown): DecisionSession {
  const item = value as Record<string, unknown>;
  const input = item.input as DecisionSession["input"];
  return {
    ...(item as unknown as DecisionSession), input,
    mode: input?.mode ?? "direct", phase: item.completedAt ? "confirmed" : "result",
    endedAt: typeof item.endedAt === "string" ? item.endedAt : null,
    relaxationCount: typeof item.relaxationCount === "number" ? item.relaxationCount : 0,
    result: item.result && typeof item.result === "object" ? item.result as DecisionSession["result"] : null,
  };
}

function arrangementToSchedule(item: Arrangement, choices: AppState["choices"]): Schedule {
  const choice = choices.find((candidate) => candidate.id === item.choiceId);
  return {
    id: item.id.replace(/^arrangement/, "schedule"), choiceId: item.choiceId, sessionId: choice?.sessionId ?? "legacy",
    planSnapshot: item.plan, placeSnapshot: choice?.place ?? null, scheduledFor: item.plannedFor,
    status: item.status === "planned" ? "pending" : item.status, cancellationReason: item.cancellationReason,
    createdAt: item.createdAt, updatedAt: item.updatedAt, completedAt: item.status === "completed" ? item.updatedAt : null,
  };
}

function validExecutionGuide(value: unknown): value is ExecutionGuide {
  if (!value || typeof value !== "object") return false;
  const guide = value as Partial<ExecutionGuide>;
  return (guide.version === 1 || guide.version === 2)
    && (guide.kind === "single_place" || guide.kind === "itinerary" || guide.kind === "home" || guide.kind === "mixed")
    && (guide.status === "ready" || guide.status === "partial" || guide.status === "unavailable")
    && typeof guide.title === "string"
    && typeof guide.summary === "string"
    && Array.isArray(guide.reminders)
    && guide.reminders.every((reminder) => typeof reminder === "string")
    && Array.isArray(guide.steps)
    && guide.steps.every((step) => Boolean(
      step
      && (step.kind === "place" || step.kind === "route" || step.kind === "home")
      && typeof step.id === "string"
      && typeof step.title === "string"
      && typeof step.instruction === "string"
      && Number.isFinite(step.durationMin)
      && (step.ingredients === undefined || (Array.isArray(step.ingredients) && step.ingredients.every((ingredient) => typeof ingredient === "string")))
      && (step.actions === undefined || (Array.isArray(step.actions) && step.actions.every((action) => typeof action === "string")))
      && (step.place === undefined || step.place === null || typeof step.place === "object")
    ));
}

function normalizeState(parsed: Record<string, unknown>): AppState {
  const empty = createEmptyState();
  const profile = parsed.profile && typeof parsed.profile === "object" ? parsed.profile as Record<string, unknown> : {};
  const choices = (Array.isArray(parsed.choices) ? parsed.choices as AppState["choices"] : []).map((choice) => ({ ...choice, guide: validExecutionGuide(choice.guide) ? choice.guide : undefined }));
  const arrangements = Array.isArray(parsed.arrangements) ? parsed.arrangements as Arrangement[] : [];
  const schedules = (Array.isArray(parsed.schedules) ? parsed.schedules as Schedule[] : arrangements.map((item) => arrangementToSchedule(item, choices))).map((schedule) => ({ ...schedule, guideSnapshot: validExecutionGuide(schedule.guideSnapshot) ? schedule.guideSnapshot : undefined }));
  const rawFeedback = Array.isArray(parsed.feedback) ? parsed.feedback as Array<Record<string, unknown>> : [];
  return {
    ...empty,
    ...(parsed as Partial<AppState>),
    schemaVersion: SCHEMA_VERSION,
    profile: {
      city: typeof profile.city === "string" ? profile.city : "", defaultRegion: typeof profile.defaultRegion === "string" ? profile.defaultRegion : "",
      defaultCompanion: profile.defaultCompanion === "partner" || profile.defaultCompanion === "friends" || profile.defaultCompanion === "colleagues" || profile.defaultCompanion === "family" ? profile.defaultCompanion : "solo",
      feedbackEnabled: profile.feedbackEnabled !== false, onboardingCompletedAt: typeof profile.onboardingCompletedAt === "string" ? profile.onboardingCompletedAt : null,
      savedPlaces: Array.isArray(profile.savedPlaces) ? profile.savedPlaces as AppState["profile"]["savedPlaces"] : [],
    },
    joyProfile: { ...empty.joyProfile, ...(parsed.joyProfile && typeof parsed.joyProfile === "object" ? parsed.joyProfile as Partial<AppState["joyProfile"]> : {}) },
    preferences: (Array.isArray(parsed.preferences) ? parsed.preferences : []).map(migratePreference),
    restrictions: (Array.isArray(parsed.restrictions) ? parsed.restrictions : []).map(migrateRestriction),
    candidates: (Array.isArray(parsed.candidates) ? parsed.candidates : []).map(migrateCandidate),
    sessions: (Array.isArray(parsed.sessions) ? parsed.sessions : []).map(migrateSession),
    choices, schedules, arrangements,
    feedback: rawFeedback.map((item) => {
      const schedule = schedules.find((entry) => entry.id === item.scheduleId || entry.id.replace(/^schedule/, "arrangement") === item.arrangementId);
      return { ...item, scheduleId: schedule?.id ?? String(item.scheduleId ?? item.arrangementId ?? "legacy"), arrangementId: typeof item.arrangementId === "string" ? item.arrangementId : undefined } as ExperienceFeedback;
    }),
    genericPlans: Array.isArray(parsed.genericPlans) && parsed.genericPlans.length ? parsed.genericPlans as LeisurePlan[] : defaultGenericPlans(),
    roomState: { ...empty.roomState, ...(parsed.roomState && typeof parsed.roomState === "object" ? parsed.roomState as Partial<AppState["roomState"]> : {}) },
    settings: { ...empty.settings, ...(parsed.settings && typeof parsed.settings === "object" ? parsed.settings as Partial<AppState["settings"]> : {}) },
  };
}

export function parseStoredState(raw: string): AppState {
  const parsed = JSON.parse(raw);
  envelopeSchema.parse(parsed);
  if (parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) throw new Error("Unsupported Choice AI data version");
  return normalizeState(parsed);
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function loadState(storage: StorageLike): AppState {
  const current = storage.getItem(STORAGE_KEY);
  if (current) {
    try { return parseStoredState(current); }
    catch {
      storage.setItem(CORRUPT_BACKUP_KEY, current);
      storage.setItem(`${CORRUPT_BACKUP_KEY}:${Date.now()}`, current);
      return createEmptyState();
    }
  }
  const legacy = storage.getItem(LEGACY_STORAGE_KEY);
  if (!legacy) return createEmptyState();
  storage.setItem(`${MIGRATION_BACKUP_PREFIX}${Date.now()}`, legacy);
  try {
    const migrated = parseStoredState(legacy);
    storage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    return migrated;
  } catch {
    storage.setItem(CORRUPT_BACKUP_KEY, legacy);
    return createEmptyState();
  }
}

export function saveState(storage: Pick<Storage, "setItem">, state: AppState) {
  storage.setItem(STORAGE_KEY, JSON.stringify({ ...state, schemaVersion: SCHEMA_VERSION }));
}

export function importState(raw: string): AppState {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const candidate = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
  return parseStoredState(JSON.stringify(candidate));
}

export function exportState(state: AppState) {
  return JSON.stringify({ exportedAt: now(), app: "Choice AI", version: "1.0.1-pilot", data: state }, null, 2);
}
