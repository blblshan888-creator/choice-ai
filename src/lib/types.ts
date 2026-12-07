export const SCHEMA_VERSION = 2 as const;

export type TimePreset = "one-hour" | "two-three-hours" | "weekend-half-day" | "custom";
export type DecisionMode = "direct" | "narrow" | "compare";
export type DecisionPhase = "draft" | "collecting" | "ready" | "searching" | "result" | "adjusting" | "confirmed" | "ended" | "failed";
export type Mood = "tired" | "relax" | "treat" | "novel" | "active" | "decide";
export type Companion = "solo" | "partner" | "friends" | "colleagues" | "family";
export type PreferenceScenario = "global" | "solo" | "partner" | "friends" | "worknight" | "weekend";
export type Intensity = "low" | "medium" | "high";
export type IndoorOutdoor = "indoor" | "outdoor" | "mixed" | "any";
export type Novelty = "familiar" | "balanced" | "novel";
export type MobilityCost = "low" | "medium" | "high";
export type TransportMode = "walk" | "transit" | "drive" | "bike";
export type ComparePriority = "distance" | "budget" | "atmosphere" | "ease" | "novelty" | "none";
export interface DecisionModeDetection {
  mode: DecisionMode;
  reason: string;
  confidence: "high" | "medium" | "low";
}
export type PlaceCategory = "restaurant" | "cafe" | "cinema" | "park" | "museum" | "generic";
export type PlaceProvider = "amap" | "mock" | "personal" | "generic";
export type PreferenceSignal = "quiet" | "low_intensity" | "novel" | "indoor" | "outdoor" | "low_mobility" | "solo" | "social" | "food" | "exhibition" | "active";
export type RestrictionRule =
  | { kind: "exclude_tag"; value: string }
  | { kind: "avoid_long_walk" }
  | { kind: "max_intensity"; value: Intensity }
  | { kind: "max_mobility"; value: MobilityCost }
  | { kind: "environment"; value: Exclude<IndoorOutdoor, "any" | "mixed"> };
export type CandidateStatus = "want" | "visited" | "excluded";
export type CandidateSource = "manual" | "paste" | "search" | "recommendation";
export type PlanSource = "seed" | "personal" | "admin";
export type RejectionReason = "too_far" | "too_expensive" | "too_tiring" | "wrong_type" | "not_for_companion" | "want_novel" | "not_today" | "other";
export type RelaxationKey = "budget" | "time" | "environment" | "region" | "excluded_tag";
export type JoyColor = "teal" | "coral" | "violet";
export type JoyState = "idle" | "input" | "parse" | "search" | "result" | "conflict" | "confirm" | "error";
export type JoyVariant = "inline" | "status" | "conclusion";
export type JoySize = "xs" | "sm" | "md" | "lg";
export type JoyDensity = "standard" | "concise";
export type JoyVoice = "relaxed" | "gentle" | "direct" | "playful";

export interface GeoPoint { lat: number; lng: number }
export type LocationProvider = "amap" | "mock" | "manual";

export interface LocationResolveRequest {
  city: string;
  origin: GeoPoint;
  accuracyM?: number;
}

export interface LocationResolveResponse {
  point: GeoPoint;
  label: string;
  formattedAddress: string | null;
  city: string | null;
  district: string | null;
  adcode: string | null;
  accuracyM: number | null;
  provider: Exclude<LocationProvider, "manual">;
  coordinateSystem: "gcj02" | "wgs84";
  degraded: boolean;
  degradationReason: string | null;
}

export interface UserProfile {
  city: string;
  defaultRegion: string;
  defaultCompanion: Companion;
  feedbackEnabled: boolean;
  onboardingCompletedAt: string | null;
  savedPlaces: Array<{ id: string; label: string; city: string; point: GeoPoint }>;
}

export interface JoyProfile {
  nickname: string;
  color: JoyColor;
  accessory: "scarf" | "none";
  voice: JoyVoice;
  customStyle: string;
  motionEnabled: boolean;
}

export interface Preference {
  id: string;
  label: string;
  direction: "like" | "dislike";
  strength: 1 | 2 | 3;
  source: "explicit" | "feedback" | "behavior";
  signal: PreferenceSignal | null;
  status?: "confirmed" | "pending";
  scenario?: PreferenceScenario;
  evidenceCount?: number;
  confirmedAt: string | null;
  createdAt?: string;
}

export interface PreferenceDraft {
  label: string;
  direction: "like" | "dislike";
  strength: 1 | 2 | 3;
  source: "explicit" | "feedback";
  signal: PreferenceSignal;
  scenario?: PreferenceScenario;
}

export interface Restriction {
  id: string;
  label: string;
  scope: "food" | "activity" | "mobility" | "general";
  rule: RestrictionRule | null;
  confirmedAt: string;
}

export interface RestrictionDraft {
  label: string;
  scope: Restriction["scope"];
  rule: RestrictionRule;
}

export interface Place {
  provider: PlaceProvider;
  providerPlaceId: string;
  name: string;
  branchOrArea: string;
  category: PlaceCategory;
  address: string | null;
  location: GeoPoint | null;
  distanceM: number | null;
  travelTimeMin: number | null;
  priceText: string | null;
  openStatus: string | null;
  rating: number | null;
  reviewCount: number | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  actionUrl: string | null;
  fetchedAt: string;
  expiresAt: string;
  fieldConfidence: Record<string, "high" | "medium" | "low">;
  stale: boolean;
}

export type ExecutionGuideKind = "single_place" | "itinerary" | "home" | "mixed";
export type ExecutionGuideStatus = "ready" | "partial" | "unavailable";

export interface ExecutionGuideStep {
  id: string;
  kind: "place" | "route" | "home";
  title: string;
  instruction: string;
  durationMin: number;
  place?: Place | null;
  recipe?: boolean;
  ingredients?: string[];
  actions?: string[];
}

export interface ExecutionGuide {
  version: 1 | 2;
  replacementCount?: 0 | 1;
  kind: ExecutionGuideKind;
  status: ExecutionGuideStatus;
  title: string;
  summary: string;
  steps: ExecutionGuideStep[];
  reminders: string[];
  source: "amap" | "qwen" | "rules" | "hybrid";
  degradationReason: string | null;
  generatedAt: string;
}

export interface PersonalCandidate {
  id: string;
  name: string;
  type: string;
  city: string;
  region: string;
  budgetMax: number | null;
  durationMin: number | null;
  durationMax: number | null;
  intensity: Intensity | null;
  companions: Companion[];
  mobilityCost: MobilityCost | null;
  repeatable: boolean;
  detailsConfirmedAt: string | null;
  status: CandidateStatus;
  source?: CandidateSource;
  isCommon?: boolean;
  placeRef?: Pick<Place, "provider" | "providerPlaceId"> | null;
  notes: string;
  moodTags: Mood[];
  indoorOutdoor: Exclude<IndoorOutdoor, "any">;
  createdAt: string;
  updatedAt: string;
}

export interface LeisurePlan {
  id: string;
  name: string;
  source: PlanSource;
  candidateId?: string;
  durationMin: number;
  durationMax: number;
  budgetMin: number;
  budgetMax: number;
  budgetKind?: "range" | "ceiling";
  intensity: Intensity;
  companions: Companion[];
  indoorOutdoor: Exclude<IndoorOutdoor, "any">;
  moodTags: Mood[];
  novelty: Novelty;
  mobilityCost: MobilityCost;
  cityDependency: "weak" | "medium" | "strong";
  components: string[];
  constraints: string[];
  description: string;
  city?: string;
  region?: string;
  category?: PlaceCategory;
  active?: boolean;
  weight?: number;
  supportedCities?: string[];
}

export interface ParsedTag {
  id: string;
  label: string;
  kind: "hard" | "soft" | "context";
  confidence: "high" | "medium" | "low";
  confirmed: boolean;
}

export interface ParsedConstraints {
  budgetMax?: number;
  region?: string;
  indoorOutdoor?: Exclude<IndoorOutdoor, "any">;
  desiredTags: string[];
  excludedTags: string[];
  labels: string[];
  maxTravelMinutes?: number;
  tags?: ParsedTag[];
}

export interface DecisionInput {
  timePreset: TimePreset;
  customMinutes?: number;
  mode: DecisionMode;
  mood: Mood;
  city: string;
  region: string;
  companion: Companion;
  budgetMax?: number;
  indoorOutdoor: IndoorOutdoor;
  desiredActivity: string;
  freeText: string;
  parsed: ParsedConstraints;
  locationLabel?: string;
  locationScope?: "current" | "area" | "city";
  origin?: GeoPoint;
  locationAccuracyM?: number;
  locationAdcode?: string;
  locationProvider?: LocationProvider;
  transportMode?: TransportMode;
  maxTravelMinutes?: number;
  radiusM?: number;
  compareCandidateIds?: string[];
  comparePriority?: ComparePriority;
  maxMobilityCost?: MobilityCost;
  maxIntensity?: Intensity;
  requireCompanionMatch?: boolean;
  requiredNovelty?: Novelty;
}

/**
 * A user-editable decision before required fields are confirmed. Drafts are
 * never persisted as sessions; they become DecisionInput only after review.
 */
export type DecisionDraft = Omit<DecisionInput, "timePreset"> & {
  timePreset: TimePreset | null;
};

export interface DecisionChange { key: RejectionReason | RelaxationKey; label: string; before: string; after: string }
export interface DecisionAdjustment { input: DecisionInput; change: DecisionChange }
export interface RelaxSuggestion { id: string; key: RelaxationKey; label: string; description: string; target?: number | string }

export interface RecommendationItem {
  plan: LeisurePlan;
  place?: Place | null;
  guide?: ExecutionGuide;
  score: number;
  reasons: string[];
  tradeoffs?: string[];
  differenceLabel?: string;
  sourceLabel: string;
  confidence?: "high" | "medium" | "low";
}

export interface RecommendationResult {
  main: RecommendationItem | null;
  alternatives: RecommendationItem[];
  conflicts: string[];
  relaxSuggestions: RelaxSuggestion[];
  source?: "personal" | "cache" | "provider" | "generic";
  degradationReason?: string | null;
  generatedAt?: string;
}

export interface DecisionSession {
  id: string;
  input: DecisionInput;
  mode?: DecisionMode;
  phase?: DecisionPhase;
  startedAt: string;
  recommendationShownAt: string;
  completedAt: string | null;
  endedAt?: string | null;
  outcome: "main" | "alternative" | "adjusted" | "compared" | "none" | null;
  adjustmentCount: number;
  relaxationCount?: number;
  rejectionReason: string | null;
  valid: boolean;
  result?: RecommendationResult | null;
}

export interface RecommendationSnapshot {
  id: string;
  sessionId: string;
  version: number;
  mainPlanId: string | null;
  alternativePlanIds: string[];
  scores: Record<string, number>;
  result?: RecommendationResult;
  createdAt: string;
}

export interface ChoiceRecord {
  id: string;
  sessionId: string;
  plan: LeisurePlan;
  place?: Place | null;
  guide?: ExecutionGuide;
  selectionType: "main" | "alternative" | "adjusted" | "compared";
  selectedAt: string;
  inputSummary: string[];
}

export type ScheduleStatus = "pending" | "due" | "completed" | "cancelled";
export type CancellationReason = "plan_mismatch" | "overtime" | "companion_cancelled" | "weather" | "other";
export interface Schedule {
  id: string;
  choiceId: string;
  sessionId: string;
  planSnapshot: LeisurePlan;
  placeSnapshot: Place | null;
  guideSnapshot?: ExecutionGuide;
  scheduledFor: string;
  status: ScheduleStatus;
  cancellationReason: CancellationReason | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

// v0.1 compatibility while old routes redirect to the v0.6 information architecture.
export type ArrangementStatus = "planned" | "completed" | "cancelled";
export interface Arrangement {
  id: string; choiceId: string; plan: LeisurePlan; plannedFor: string;
  status: ArrangementStatus; cancellationReason: CancellationReason | null; createdAt: string; updatedAt: string;
}

export interface ExperienceFeedback {
  id: string;
  scheduleId: string;
  arrangementId?: string;
  satisfaction: "satisfied" | "neutral" | "dissatisfied" | "skip";
  reasons: string[];
  rememberPreference: boolean;
  rememberedPreferenceSignal?: PreferenceSignal;
  createdAt: string;
}

export interface Souvenir {
  id: string;
  scheduleId: string;
  choiceId: string;
  category: "food" | "coffee" | "culture" | "nature" | "movie";
  itemKey: string;
  title: string;
  visible: boolean;
  featured: boolean;
  createdAt: string;
}
export interface RoomState { featuredSouvenirIds: string[]; hiddenSouvenirIds: string[] }
export interface PlaceCacheEntry { key: string; queryLabel: string; places: Place[]; fetchedAt: string; expiresAt: string; invalidated: boolean }
export interface AppSetting { adminEnabled: boolean; providerMode: "mock" | "amap"; feedbackPausedUntil: string | null; feedbackSkipStreak: number; placeBlacklist: string[]; placeCategoryCorrections: Record<string, PlaceCategory>; joyDensity: JoyDensity; joyMotionEnabled: boolean }
export type AnalyticsEventName =
  | "decision_started" | "strategy_detected" | "recommendation_shown" | "recommendation_rejected"
  | "decision_completed" | "arrangement_completed" | "fallback_used" | "error_shown"
  // Legacy v0.5/v0.6 event names remain readable in schemaVersion 2 backups.
  | "session_started" | "recommendation_generated" | "decision_confirmed" | "schedule_created"
  | "schedule_failed" | "provider_error" | "provider_no_result" | "joy_asset_error";
export interface AnalyticsEvent { id: string; name: AnalyticsEventName; sessionId?: string; createdAt: string }

export interface PilotSession {
  inviteId: string;
  issuedAt: number;
  expiresAt: number;
  policyVersion: string;
}

export interface AssistantParseRequest { text: string }
export interface AssistantParseResponse {
  parsed: ParsedConstraints;
  provider: "qwen" | "local";
  degraded: boolean;
  degradationReason: string | null;
}

export interface AssistantExplainRequest {
  plan: Pick<LeisurePlan, "name" | "description" | "durationMin" | "durationMax" | "budgetMin" | "budgetMax" | "intensity" | "indoorOutdoor" | "components">;
  input: Pick<DecisionInput, "timePreset" | "mood" | "companion" | "budgetMax" | "indoorOutdoor" | "desiredActivity"> & { parsed: ParsedConstraints };
  groundedReasons: string[];
}
export interface AssistantExplainResponse {
  reasons: string[];
  provider: "qwen" | "local";
  degraded: boolean;
  degradationReason: string | null;
}

export interface AssistantGuideRequest {
  plan: Pick<LeisurePlan, "name" | "description" | "durationMin" | "durationMax" | "budgetMin" | "budgetMax" | "components">;
  context: Pick<DecisionInput, "mood" | "companion"> & { excludedTags: string[] };
  previousTitle?: string;
}
export interface AssistantGuideResponse {
  available: boolean;
  title: string;
  ingredients: string[];
  actions: string[];
  reminders: string[];
  durationMin: number;
  provider: "qwen" | "rules";
  degraded: boolean;
  degradationReason: string | null;
}

export interface TelemetryEvent {
  eventId: string;
  deviceId: string;
  name: Extract<AnalyticsEventName,
    | "decision_started" | "strategy_detected" | "recommendation_shown" | "recommendation_rejected"
    | "decision_completed" | "arrangement_completed" | "fallback_used" | "error_shown">;
  createdAt: string;
  sessionId?: string;
  durationMs?: number;
  outcome?: "accepted" | "rejected" | "ended";
  degradation?: "ai" | "amap" | "location" | "generic";
  errorCode?: string;
}
export interface TelemetryEventBatch { events: TelemetryEvent[] }

export interface PilotFeedback {
  sessionId: string;
  rating: "satisfied" | "neutral" | "dissatisfied";
  categories: Array<"place" | "distance" | "budget" | "reason" | "interaction" | "error" | "other">;
  comment?: string;
  createdAt: string;
}

export interface ServiceHealth {
  ok: boolean;
  version: string;
  environment: "development" | "pilot" | "production";
  maintenance: boolean;
  services: { amap: boolean; qwen: boolean; telemetry: boolean; inviteAccess: boolean };
}

export interface AppState {
  schemaVersion: typeof SCHEMA_VERSION;
  profile: UserProfile;
  joyProfile: JoyProfile;
  preferences: Preference[];
  restrictions: Restriction[];
  candidates: PersonalCandidate[];
  sessions: DecisionSession[];
  recommendationSnapshots: RecommendationSnapshot[];
  choices: ChoiceRecord[];
  schedules: Schedule[];
  arrangements: Arrangement[];
  feedback: ExperienceFeedback[];
  souvenirs: Souvenir[];
  roomState: RoomState;
  placeCache: PlaceCacheEntry[];
  genericPlans: LeisurePlan[];
  settings: AppSetting;
  events: AnalyticsEvent[];
  lastFeedbackPromptAt: string | null;
}

export interface CandidateDraft {
  name: string; type: string; city: string; region: string; budgetMax: number | null;
  durationMin: number | null; durationMax: number | null; intensity: Intensity | null;
  companions: Companion[]; mobilityCost: MobilityCost | null; repeatable: boolean; notes: string;
  moodTags: Mood[]; indoorOutdoor: Exclude<IndoorOutdoor, "any">;
  source?: CandidateSource; placeRef?: PersonalCandidate["placeRef"];
  isCommon?: boolean;
}

export interface DecisionAssistant {
  parseDecisionText(text: string): ParsedConstraints;
  structureCandidate(text: string, profile: UserProfile): CandidateDraft;
  explainRecommendation(plan: LeisurePlan, input: DecisionInput, score: number): string[];
}

export interface PlaceSearchRequest {
  city: string; query?: string; category?: PlaceCategory; origin?: GeoPoint;
  adcode?: string; radiusM?: number; transportMode?: TransportMode; limit?: number;
}
export interface PlaceSearchResponse {
  places: Place[]; provider: "mock" | "amap"; fetchedAt: string; expiresAt: string;
  stale: boolean; degradationReason: string | null; realOnly?: boolean;
}
