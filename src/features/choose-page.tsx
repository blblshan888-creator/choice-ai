"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, LocateFixed, Map, MapPin, Search, Sparkles, Users } from "lucide-react";
import { Onboarding } from "@/src/components/onboarding";
import { JoyContextBlock } from "@/src/components/joy-companion";
import { PixelButton, PixelChoiceTile, PixelDialog, PixelPanel } from "@/src/components/pixel-ui";
import { useApp } from "@/src/components/app-provider";
import { detectDecisionMode, extractDecisionCandidates, localDecisionAssistant } from "@/src/lib/assistant";
import { getRecommendations } from "@/src/lib/recommendation";
import { defaultDecisionDraft } from "@/src/lib/decision-form";
import { buildComparisonResult, COMPARISON_PRIORITIES, parseComparisonNames } from "@/src/lib/comparison";
import type { AssistantParseResponse, Companion, ComparePriority, DecisionDraft, DecisionInput, DecisionMode, IndoorOutdoor, LocationResolveResponse, Mood, Place, RecommendationResult, TimePreset, TransportMode } from "@/src/lib/types";
import { COMPANION_LABELS, MOOD_LABELS, TIME_LABELS } from "@/src/lib/utils";

const MODE_LABELS: Record<DecisionMode, string> = { direct: "直接给出一个结论", narrow: "先筛出几个方向", compare: "比较 2–4 个候选" };
const MOODS: Mood[] = ["tired", "relax", "treat", "novel", "active", "decide"];
const COMPANIONS: Companion[] = ["solo", "partner", "friends", "colleagues", "family"];
const TIMES: TimePreset[] = ["one-hour", "two-three-hours", "weekend-half-day", "custom"];
const PRIORITIES = COMPARISON_PRIORITIES;

function accuracyLabel(accuracy?: number) { return Number.isFinite(accuracy) ? `浏览器报告约 ±${Math.max(1, Math.round(accuracy!))} 米` : "浏览器未返回精度范围"; }
function geolocationErrorMessage(error: GeolocationPositionError) {
  if (error.code === error.PERMISSION_DENIED) return "没有获得定位权限。请在浏览器设置中允许位置访问，或输入商圈。";
  if (error.code === error.TIMEOUT) return "获取高精度位置超时。请到开阔处重试，或输入商圈。";
  return "当前无法获取设备位置。请检查系统定位服务，或输入商圈。";
}

const defaultDraft = defaultDecisionDraft;

export function ChoosePage() {
  const app = useApp(), router = useRouter(), params = useSearchParams();
  const [input, setInput] = useState<DecisionDraft>(() => defaultDraft());
  const [more, setMore] = useState(false), [mapOpen, setMapOpen] = useState(false), [locating, setLocating] = useState(false), [locationError, setLocationError] = useState("");
  const [searchText, setSearchText] = useState(""), [placeResults, setPlaceResults] = useState<Place[]>([]), [searchingPlaces, setSearchingPlaces] = useState(false), [pasteText, setPasteText] = useState("");
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]), [selectedPlaces, setSelectedPlaces] = useState<Place[]>([]), [loading, setLoading] = useState(false);
  const [confirmedLowTags, setConfirmedLowTags] = useState<string[]>([]);
  const [locationPrompt, setLocationPrompt] = useState(false), [areaDraft, setAreaDraft] = useState("");
  const [modeOverride, setModeOverride] = useState<DecisionMode | null>(null);
  const [missingMessage, setMissingMessage] = useState("");
  const [parseNotice, setParseNotice] = useState("");
  const [reviewInput, setReviewInput] = useState<DecisionInput | null>(null);

  useEffect(() => { if (!app.hydrated || input.city) return; const choice = app.state.choices.find((item) => item.id === params.get("prefill")); const session = app.state.sessions.find((item) => item.id === params.get("resume")) ?? (choice ? app.state.sessions.find((item) => item.id === choice.sessionId) : null);
    // Apply persisted defaults once after local state hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInput((current) => session ? { ...session.input, parsed: { ...session.input.parsed, tags: session.input.parsed.tags ?? [] } } : { ...defaultDraft(app.state.profile.city, app.state.profile.defaultRegion, app.state.profile.defaultCompanion), mode: current.mode, timePreset: current.timePreset, customMinutes: current.customMinutes, mood: current.mood, freeText: current.freeText }); if (session) setModeOverride(session.mode ?? session.input.mode); }, [app.hydrated, app.state, input.city, params]);
  const parsed = useMemo(() => localDecisionAssistant.parseDecisionText(input.freeText), [input.freeText]);
  const pastedNames = useMemo(() => pasteText.trim() ? parseComparisonNames(pasteText) : extractDecisionCandidates(input.freeText), [pasteText, input.freeText]);
  const compareCount = selectedCandidates.length + selectedPlaces.length + pastedNames.length;
  const modeDetection = useMemo(() => detectDecisionMode(input, compareCount), [input, compareCount]);
  const effectiveMode = modeOverride ?? modeDetection.mode;
  const update = <K extends keyof DecisionDraft>(key: K, value: DecisionDraft[K]) => setInput((current) => ({ ...current, [key]: value }));

  function locate(onLocated?: ((next: DecisionDraft) => void) | React.MouseEvent<HTMLButtonElement>) {
    const callback = typeof onLocated === "function" ? onLocated : undefined;
    setLocating(true); setLocationError("");
    if (!navigator.geolocation) { setLocationError("当前浏览器不支持定位，请输入地标。"); setLocating(false); return; }
    const localHostname = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    if (window.isSecureContext === false && !localHostname) { setLocationError("手机定位需要 HTTPS 安全链接。请改用 HTTPS 测试地址，或输入商圈。"); setLocating(false); return; }
    navigator.geolocation.getCurrentPosition((position) => {
      void (async () => {
        try {
          const response = await fetch("/api/location/resolve", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ city: input.city, origin: { lat: position.coords.latitude, lng: position.coords.longitude }, accuracyM: position.coords.accuracy }),
          });
          const data = await response.json() as LocationResolveResponse & { error?: string };
          if (!response.ok) throw new Error(data.error || "定位坐标校准失败");
          const next: DecisionDraft = {
            ...input,
            origin: data.point,
            region: data.district || input.region,
            locationLabel: data.label,
            locationScope: "current",
            locationAccuracyM: data.accuracyM ?? undefined,
            locationAdcode: data.adcode ?? undefined,
            locationProvider: data.provider,
          };
          setInput(next); setMapOpen(!callback); setLocationPrompt(false); callback?.(next);
        } catch (error) {
          setLocationError(error instanceof Error ? error.message : "定位坐标校准失败，请输入商圈。");
        } finally { setLocating(false); }
      })();
    }, (error) => { setLocationError(geolocationErrorMessage(error)); setLocating(false); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }

  async function searchPlaces() {
    if (!searchText.trim()) return; setSearchingPlaces(true);
    try { const response = await fetch("/api/places/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city: input.city, adcode: input.locationAdcode, query: searchText, origin: input.origin, radiusM: input.radiusM, limit: 6 }) }); const data = await response.json(); setPlaceResults(data.places ?? []); }
    catch { setPlaceResults([]); } finally { setSearchingPlaces(false); }
  }

  function toggleCandidate(id: string) { setSelectedCandidates((current) => current.includes(id) ? current.filter((item) => item !== id) : compareCount < 4 ? [...current, id] : current); }
  function togglePlace(place: Place) { setSelectedPlaces((current) => current.some((item) => item.providerPlaceId === place.providerPlaceId) ? current.filter((item) => item.providerPlaceId !== place.providerPlaceId) : compareCount < 4 ? [...current, place] : current); }

  function compareResult(nextInput: DecisionInput): RecommendationResult {
    return buildComparisonResult(nextInput, app.state, { candidateIds: selectedCandidates, places: selectedPlaces, names: pastedNames });
  }

  async function prepareReview(base: DecisionDraft) {
    if (!base.timePreset) return;
    setLoading(true); setParseNotice("");
    let resolved = parsed;
    if (base.freeText.trim()) {
      try {
        const response = await fetch("/api/assistant/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: base.freeText.slice(0, 500) }) });
        if (response.ok) { const data = await response.json() as AssistantParseResponse; resolved = data.parsed; if (data.degraded && data.degradationReason) setParseNotice(data.degradationReason); }
        else setParseNotice("AI 解析暂时不可用，已使用本地规则整理条件。");
      } catch { setParseNotice("AI 解析暂时不可用，已使用本地规则整理条件。"); }
    }
    const nextInput: DecisionInput = { ...base, timePreset: base.timePreset, mode: effectiveMode, parsed: { ...resolved, tags: (resolved.tags ?? []).map((tag) => ({ ...tag, confirmed: tag.confidence !== "low" || confirmedLowTags.includes(tag.id) })) }, compareCandidateIds: selectedCandidates };
    if (nextInput.mode === "compare" && (compareCount < 2 || compareCount > 4)) { setLoading(false); return; }
    setReviewInput(nextInput); setLoading(false);
  }

  function confirmReview() {
    if (!reviewInput) return;
    try { setLoading(true); const result = reviewInput.mode === "compare" ? compareResult(reviewInput) : getRecommendations(reviewInput, app.state); const id = app.createDecision(reviewInput, result); router.push(`/choose/result/${id}`); }
    catch (error) { setMissingMessage(error instanceof Error ? error.message : "请检查比较候选。"); setReviewInput(null); setLoading(false); }
  }

  function submit() {
    if (!input.timePreset || (input.timePreset === "custom" && (!input.customMinutes || input.customMinutes < 30))) { setMissingMessage("先选择可用时间；自定义时间至少 30 分钟。"); return; }
    setMissingMessage("");
    if (effectiveMode === "compare") { prepareReview({ ...input, mode: effectiveMode }); return; }
    if (input.origin) { prepareReview({ ...input, locationScope: "current" }); return; }
    if (input.locationScope) { prepareReview(input); return; }
    if ((input.locationLabel ?? input.region).trim()) { const next = { ...input, locationScope: "area" as const, region: input.region || input.locationLabel || "" }; setInput(next); prepareReview(next); return; }
    setAreaDraft(""); setLocationError(""); setLocationPrompt(true);
  }

  const joyState = parsed.labels.length || (parsed.tags?.length ?? 0) > 0 ? "parse" as const : "input" as const;
  return <><Onboarding/><section className="mx-auto max-w-5xl"><div className="hero-strip joy-page-hero"><div><p className="eyebrow">RIGHT NOW</p><h1 className="page-title mt-2">这次想怎么选？</h1><p className="body-muted mt-2">条件可以慢慢补，乔伊最多只追问必要的信息。</p><p className="mt-3 text-xs font-bold text-[var(--muted)]"><span className="status-dot"/> 数据保存在本机</p></div><JoyContextBlock state={joyState} variant={joyState === "parse" ? "status" : "inline"}/></div>
    <DecisionComposer><div className="grid gap-5 lg:grid-cols-2"><div><label className="field-label">这次有多少时间？</label><div className="mt-2 grid grid-cols-2 gap-2">{TIMES.map((time) => <PixelChoiceTile selected={input.timePreset === time} key={time} onClick={() => { update("timePreset", time); setMissingMessage(""); }}>{TIME_LABELS[time]}</PixelChoiceTile>)}</div>{input.timePreset === "custom" && <input className="input-field mt-2" type="number" min={30} value={input.customMinutes ?? ""} onChange={(e) => update("customMinutes", Number(e.target.value))} placeholder="分钟"/>}</div><div><label className="field-label">现在是什么状态？</label><div className="mt-2 flex flex-wrap gap-2">{MOODS.map((mood) => <button type="button" aria-pressed={input.mood === mood} key={mood} className={`pill-choice ${input.mood === mood ? "selected" : ""}`} onClick={() => update("mood", mood)}>{MOOD_LABELS[mood]}</button>)}</div><label className="field-label mt-5 block">一句话告诉乔伊更多<textarea className="input-field mt-2 min-h-24 resize-none" value={input.freeText} onChange={(e) => update("freeText", e.target.value)} placeholder="例如：今天有点累，想在静安寺附近找个安静的室内活动，人均 100 以内" maxLength={300}/></label>{parsed.labels.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{parsed.labels.map((label) => <span className="tag hard" key={label}>{label}</span>)}</div>}<div className="decision-strategy mt-3" data-testid="detected-mode"><span>乔伊将采用</span><b>{MODE_LABELS[effectiveMode]}</b><small>{modeOverride ? "你已手动指定决定方式" : modeDetection.reason}</small></div></div></div>
      <button type="button" className="mt-5 flex w-full items-center justify-between rounded-xl bg-[var(--navy-soft)] px-4 py-3 text-sm font-bold" onClick={() => setMore(!more)}>地点、同行人与更多条件<ChevronDown size={17} className={more ? "rotate-180" : ""}/></button>{more && <div className="mt-4 grid gap-4 border-t border-[var(--line)] pt-4 sm:grid-cols-2"><Field label="从哪里出发"><div className="flex gap-2"><input className="input-field" value={input.locationLabel ?? input.region} onChange={(e) => { const value = e.target.value; setInput((current) => ({ ...current, locationLabel: value, region: value, origin: undefined, locationScope: value.trim() ? "area" : undefined, locationAccuracyM: undefined, locationAdcode: undefined, locationProvider: undefined })); }} placeholder="地标、商圈或区域"/><button type="button" className="btn-ghost shrink-0 px-3" onClick={locate} disabled={locating} aria-label="使用本次定位"><LocateFixed size={17}/></button><button type="button" className="btn-ghost shrink-0 px-3" onClick={() => setMapOpen(!mapOpen)} aria-label="地图选点"><Map size={17}/></button></div>{input.origin && <LocationStatus input={input}/>} {locationError && <p className="mt-1 text-xs text-[var(--coral)]" role="alert">{locationError}</p>}</Field><Field label="和谁一起"><select className="input-field" value={input.companion} onChange={(e) => update("companion", e.target.value as Companion)}>{COMPANIONS.map((item) => <option key={item} value={item}>{COMPANION_LABELS[item]}</option>)}</select></Field><Field label="人均预算上限"><input className="input-field" type="number" min={0} value={input.budgetMax ?? ""} onChange={(e) => update("budgetMax", e.target.value ? Number(e.target.value) : undefined)} placeholder="不限定"/></Field><Field label="交通方式与最长时间"><div className="grid grid-cols-2 gap-2"><select className="input-field" value={input.transportMode} onChange={(e) => update("transportMode", e.target.value as TransportMode)}><option value="walk">步行</option><option value="transit">公交/地铁</option><option value="drive">驾车</option><option value="bike">骑行</option></select><input className="input-field" type="number" min={5} value={input.maxTravelMinutes ?? ""} onChange={(e) => update("maxTravelMinutes", Number(e.target.value))}/></div></Field><Field label="室内外"><select className="input-field" value={input.indoorOutdoor} onChange={(e) => update("indoorOutdoor", e.target.value as IndoorOutdoor)}><option value="any">不限</option><option value="indoor">必须室内</option><option value="outdoor">必须户外</option><option value="mixed">室内外组合</option></select></Field><Field label="想做的活动"><input className="input-field" value={input.desiredActivity} onChange={(e) => update("desiredActivity", e.target.value)} placeholder="餐饮、咖啡、电影、公园、展览…"/></Field><Field label="决定方式"><select className="input-field" value={modeOverride ?? "auto"} onChange={(e) => setModeOverride(e.target.value === "auto" ? null : e.target.value as DecisionMode)}><option value="auto">由乔伊自动判断</option><option value="direct">直接给出一个结论</option><option value="narrow">先筛出几个方向</option><option value="compare">比较 2–4 个候选</option></select></Field>{mapOpen && <div className="sm:col-span-2"><MapPicker point={input.origin} onPick={(point) => setInput((current) => ({ ...current, origin: point, locationLabel: "地图选点", locationScope: "current", locationAccuracyM: undefined, locationAdcode: undefined, locationProvider: "manual" }))}/></div>}</div>}
    </DecisionComposer>
    {effectiveMode === "compare" && <CompareBuilder candidates={app.state.candidates} selectedCandidates={selectedCandidates} toggleCandidate={toggleCandidate} searchText={searchText} setSearchText={setSearchText} searchPlaces={searchPlaces} searching={searchingPlaces} placeResults={placeResults} selectedPlaces={selectedPlaces} togglePlace={togglePlace} pasteText={pasteText || pastedNames.join("\n")} setPasteText={setPasteText} count={compareCount} priority={input.comparePriority ?? "none"} setPriority={(value) => update("comparePriority", value)}/>} 
    {effectiveMode !== "compare" && (parsed.tags ?? []).some((tag) => tag.confidence === "low") && <div className="degrade-banner mt-3"><Sparkles size={18}/><span className="flex-1"><b>这句话我不太确定</b><small>请选择是否把它作为本次情境，不确认就不会影响推荐。</small></span>{(parsed.tags ?? []).filter((tag) => tag.confidence === "low").map((tag) => <button key={tag.id} className={`pill-choice ${confirmedLowTags.includes(tag.id) ? "selected" : ""}`} aria-pressed={confirmedLowTags.includes(tag.id)} onClick={() => setConfirmedLowTags((current) => current.includes(tag.id) ? current.filter((id) => id !== tag.id) : [...current, tag.id])}>{tag.label}</button>)}</div>}
    {missingMessage && <div className="degrade-banner mt-3" role="alert"><Sparkles size={18}/><span><b>还差一个关键条件</b><small>{missingMessage}</small></span></div>}
    {parseNotice && <div className="degrade-banner mt-3" role="status"><Sparkles size={18}/><span><b>已启用稳定回退</b><small>{parseNotice}</small></span></div>}
    <div className="sticky-action"><div><b>{effectiveMode === "compare" ? `已识别 ${compareCount} / 4 项` : "下一步：确认条件"}</b><small>{effectiveMode === "compare" ? "至少 2 项，最多 4 项" : "确认后才会搜索，不会暗中放宽"}</small></div><button className="btn-primary" onClick={submit} disabled={loading || !input.city || (effectiveMode === "compare" && (compareCount < 2 || compareCount > 4))}>{loading ? "正在整理…" : effectiveMode === "compare" ? "确认比较条件" : "让乔伊帮我选"}<Sparkles size={17}/></button></div>
  </section>{locationPrompt && <LocationPrompt city={input.city} area={areaDraft} setArea={setAreaDraft} locating={locating} error={locationError} close={() => setLocationPrompt(false)} useCurrent={() => locate(prepareReview)} useArea={() => { const region = areaDraft.trim(); if (!region) return; const next = { ...input, origin: undefined, region, locationLabel: region, locationScope: "area" as const }; setInput(next); setLocationPrompt(false); prepareReview(next); }} useCity={() => { const next = { ...input, origin: undefined, region: "", locationLabel: undefined, locationScope: "city" as const }; setInput(next); setLocationPrompt(false); prepareReview(next); }}/>} {reviewInput && <ConstraintReview input={reviewInput} close={() => setReviewInput(null)} confirm={confirmReview} loading={loading}/>}</>;
}

function DecisionComposer({ children }: { children: React.ReactNode }) {
  return <PixelPanel hudTitle="MISSION INPUT" hudMeta="01 / 03" className="mission-panel mt-5 p-4 sm:p-6">{children}</PixelPanel>;
}

function ConstraintSummary({ hard, soft }: { hard: string[]; soft: string[] }) {
  return <div className="constraint-grid mt-4"><section><h3>HARD // 必须满足</h3><div>{hard.map((item, index) => <span className="tag hard" key={`hard-${index}`}>{item}</span>)}</div></section><section><h3>SOFT // 优先考虑</h3><div>{soft.map((item, index) => <span className="tag soft" key={`soft-${index}`}>{item}</span>)}</div></section></div>;
}

function ConstraintReview({ input, close, confirm, loading }: { input: DecisionInput; close(): void; confirm(): void; loading: boolean }) {
  const location = input.locationScope === "current" ? input.locationLabel || "本次定位点" : input.locationScope === "city" ? `${input.city}全城（路程未知）` : input.locationLabel || input.region || input.city;
  const hard = [
    `时间 · ${input.timePreset === "custom" ? `${input.customMinutes} 分钟` : TIME_LABELS[input.timePreset]}`,
    `地点 · ${location}`,
    input.locationScope === "current" && input.locationAccuracyM !== undefined ? `定位精度 · ${accuracyLabel(input.locationAccuracyM)}` : null,
    input.budgetMax ? `预算 · 人均不超过 ¥${input.budgetMax}` : "预算 · 不设上限",
    input.maxTravelMinutes ? `通勤 · ${input.maxTravelMinutes} 分钟内` : null,
    input.indoorOutdoor !== "any" ? `环境 · ${input.indoorOutdoor === "indoor" ? "必须室内" : input.indoorOutdoor === "outdoor" ? "必须户外" : "室内外均可"}` : null,
    ...(input.parsed.tags ?? []).filter((tag) => tag.kind === "hard" && tag.confirmed).map((tag) => tag.label),
  ].filter(Boolean) as string[];
  const soft = [
    `状态 · ${MOOD_LABELS[input.mood]}`,
    `同行 · ${COMPANION_LABELS[input.companion]}`,
    input.desiredActivity ? `想做 · ${input.desiredActivity}` : null,
    ...(input.parsed.tags ?? []).filter((tag) => tag.kind !== "hard" && tag.confirmed).map((tag) => tag.label),
  ].filter(Boolean) as string[];
  return <PixelDialog labelledBy="review-title" hudTitle="CONSTRAINT CHECK" hudMeta="02 / 03" className="max-w-2xl" onClose={loading ? undefined : close} actionsClassName="grid grid-cols-2 gap-3" actions={<><PixelButton variant="ghost" onClick={close} disabled={loading}>返回修改</PixelButton><PixelButton variant="primary" onClick={confirm} disabled={loading}>{loading ? "正在建立会话…" : "确认条件，开始搜索"}<Sparkles size={17}/></PixelButton></>}>
    <div className="p-5 sm:p-6"><JoyContextBlock state="parse" variant="status" title="我按这些条件理解。" description="确认后才会搜索；硬条件不会被自动放宽。"/>
      <h2 id="review-title" className="section-title mt-5">确认本次决策条件</h2>
      <ConstraintSummary hard={hard} soft={soft}/>
      <div className="decision-strategy mt-4"><span>本次策略</span><b>{MODE_LABELS[input.mode]}</b><small>策略只改变输出结构，不会清空以上条件。</small></div>
    </div>
  </PixelDialog>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="field-label">{label}<div className="mt-1.5">{children}</div></label>; }
function LocationStatus({ input }: { input: DecisionDraft }) {
  const calibration = input.locationProvider === "amap" ? "已校准为高德坐标" : input.locationProvider === "manual" ? "地图选点，不含 GPS 精度" : "演示模式，尚未做高德坐标校准";
  return <p className="mt-2 text-xs font-bold leading-5 text-[var(--teal)]" data-testid="location-precision">{accuracyLabel(input.locationAccuracyM)} · {calibration}</p>;
}
function LocationPrompt({ city, area, setArea, locating, error, close, useCurrent, useArea, useCity }: { city: string; area: string; setArea(v: string): void; locating: boolean; error: string; close(): void; useCurrent(): void; useArea(): void; useCity(): void }) {
  return <PixelDialog labelledBy="location-title" hudTitle="LOCATION INPUT" hudMeta="REQUIRED" className="max-w-lg" onClose={close}><div className="p-5"><JoyContextBlock state="input" variant="status" size="sm" title="先补一个关键条件。"/><h2 id="location-title" className="section-title mt-4">这次从哪里出发？</h2><p className="body-muted mt-2">位置只用于本次地点和路线计算，不会保存为常用地点。手机端需要 HTTPS 和系统位置权限。</p><PixelButton variant="primary" className="mt-5 w-full" disabled={locating} onClick={useCurrent}><LocateFixed size={17}/>{locating ? "正在获取高精度位置…" : "使用本次当前位置"}</PixelButton>{error && <p className="mt-2 text-sm text-[var(--coral)]" role="alert">{error}</p>}<div className="mt-4 border-t border-[var(--line)] pt-4"><label className="field-label">输入商圈或地标<input className="input-field mt-2" value={area} onChange={(event) => setArea(event.target.value)} placeholder="例如：静安寺、五角场" autoFocus/></label><PixelButton variant="secondary" className="mt-2 w-full" disabled={!area.trim()} onClick={useArea}>按这个区域搜索</PixelButton></div><PixelButton variant="ghost" className="mt-3 w-full" onClick={useCity}>仅按{city}搜索（不计算准确路程）</PixelButton><button className="mt-3 w-full text-sm font-bold text-[var(--muted)]" onClick={close}>返回修改条件</button></div></PixelDialog>;
}
function MapPicker({ point, onPick }: { point?: { lat: number; lng: number }; onPick(point: { lat: number; lng: number }): void }) {
  const center = point ?? { lng: 121.4737, lat: 31.2304 };
  function click(e: React.MouseEvent<HTMLButtonElement>) { const rect = e.currentTarget.getBoundingClientRect(); const lng = center.lng + ((e.clientX - rect.left) / rect.width - .5) * .04; const lat = center.lat - ((e.clientY - rect.top) / rect.height - .5) * .025; onPick({ lng: Number(lng.toFixed(6)), lat: Number(lat.toFixed(6)) }); }
  return <div><button type="button" onClick={click} className="map-picker" aria-label="点击地图选择本次出发点"><img src={`/api/maps/static?center=${center.lng},${center.lat}&zoom=13`} alt="地点选择地图"/><span className="map-cross"><MapPin size={24}/></span></button><p className="mt-2 text-xs text-[var(--muted)]">地图点只用于本次决策，不会保存为常用地点。当前坐标：{center.lng.toFixed(4)}, {center.lat.toFixed(4)}</p></div>;
}
function CompareBuilder(props: { candidates: ReturnType<typeof useApp>["state"]["candidates"]; selectedCandidates: string[]; toggleCandidate(id: string): void; searchText: string; setSearchText(v: string): void; searchPlaces(): void; searching: boolean; placeResults: Place[]; selectedPlaces: Place[]; togglePlace(place: Place): void; pasteText: string; setPasteText(v: string): void; count: number; priority: ComparePriority; setPriority(v: ComparePriority): void }) {
  return <section className="game-panel mt-5 p-4 sm:p-6"><div className="flex items-center justify-between"><div><h2 className="section-title">把纠结项放进来</h2><p className="body-muted mt-1">个人候选、真实搜索和粘贴名称可以混合选择。</p></div><span className="count-badge">{props.count} / 4</span></div><div className="mt-5 grid gap-5 lg:grid-cols-3"><div><h3 className="field-label flex items-center gap-1.5"><Users size={15}/>个人候选</h3><div className="mt-2 space-y-2">{props.candidates.length ? props.candidates.map((item) => <button key={item.id} onClick={() => props.toggleCandidate(item.id)} className={`compare-option ${props.selectedCandidates.includes(item.id) ? "selected" : ""}`}><span><b>{item.name}</b><small>{item.region || "区域未知"} · {item.budgetMax ? `≤ ¥${item.budgetMax}` : "预算未知"}</small></span>{props.selectedCandidates.includes(item.id) && <Check size={17}/>}</button>) : <p className="empty-mini">还没有个人候选</p>}</div></div><div><h3 className="field-label flex items-center gap-1.5"><Search size={15}/>地点搜索</h3><div className="mt-2 flex gap-2"><input className="input-field" value={props.searchText} onChange={(e) => props.setSearchText(e.target.value)} placeholder="输入地点名"/><button className="btn-ghost px-3" onClick={props.searchPlaces}>{props.searching ? "…" : <Search size={17}/>}</button></div><div className="mt-2 space-y-2">{props.placeResults.slice(0, 4).map((place) => <button key={place.providerPlaceId} onClick={() => props.togglePlace(place)} className={`compare-option ${props.selectedPlaces.some((item) => item.providerPlaceId === place.providerPlaceId) ? "selected" : ""}`}><span><b>{place.name}</b><small>{place.address ?? "地址未知"}</small></span></button>)}</div></div><div><h3 className="field-label">粘贴名称</h3><textarea className="input-field mt-2 min-h-32 resize-none" value={props.pasteText} onChange={(e) => props.setPasteText(e.target.value)} placeholder="每行一个，例如：\n候选餐厅 A\n候选展览 B"/><p className="mt-2 text-xs text-[var(--muted)]">只有名称会被确认，预算、路程等未知字段不会猜测。</p></div></div><fieldset className="mt-5 border-t border-[var(--line)] pt-4"><legend className="field-label">这次最看重什么？</legend><div className="mt-2 flex flex-wrap gap-2">{PRIORITIES.map((item) => <button className={`pill-choice ${props.priority === item.value ? "selected" : ""}`} key={item.value} onClick={() => props.setPriority(item.value)}>{item.label}</button>)}</div></fieldset></section>;
}
