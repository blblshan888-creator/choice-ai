"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, BellPlus, CalendarCheck, Check, ChevronDown, ExternalLink, MapPin, Navigation, RefreshCw, ShieldAlert, X } from "lucide-react";
import { useApp } from "@/src/components/app-provider";
import { JoyContextBlock } from "@/src/components/joy-companion";
import { PixelButton, PixelDialog } from "@/src/components/pixel-ui";
import { PilotFeedbackCard } from "@/src/components/pilot-feedback";
import { adjustInput, applyRelaxation, createConflictResult, getGenericFallback, getRecommendations } from "@/src/lib/recommendation";
import { anchorRecommendations } from "@/src/lib/place-client";
import { enrichHomeGuide, groundExecutionGuides, replaceExecutionGuide, requiresExecutionGuide } from "@/src/lib/execution-guide";
import type { DecisionInput, DecisionSession, ExecutionGuide, RecommendationItem, RecommendationResult, RejectionReason, RelaxSuggestion } from "@/src/lib/types";
import { formatDuration } from "@/src/lib/utils";
import { DECISION_REJECTIONS } from "@/src/lib/decision-form";

const REJECTIONS = DECISION_REJECTIONS;
function inputWithTransientOrigin(session: DecisionSession) {
  try {
    const raw = window.sessionStorage.getItem(`choice-ai:origin:${session.id}`);
    if (!raw) return session.input;
    const transient = JSON.parse(raw) as { lat: number; lng: number; locationLabel?: string; locationAccuracyM?: number; locationAdcode?: string; locationProvider?: "amap" | "mock" | "manual" };
    return {
      ...session.input,
      origin: { lat: transient.lat, lng: transient.lng },
      locationLabel: transient.locationLabel ?? session.input.locationLabel,
      locationAccuracyM: transient.locationAccuracyM,
      locationAdcode: transient.locationAdcode,
      locationProvider: transient.locationProvider,
    };
  } catch { return session.input; }
}

async function prepareRecommendationResult(result: RecommendationResult, input: DecisionInput, state: ReturnType<typeof useApp>["state"]) {
  const generated = [result.main, ...result.alternatives].filter(Boolean).some((item) => requiresExecutionGuide(item!, input.mode));
  return generated ? groundExecutionGuides(result, input, state) : anchorRecommendations(result, input, state);
}

export function ResultPage({ sessionId }: { sessionId: string }) {
  const app = useApp(), router = useRouter(), params = useSearchParams();
  const session = app.state.sessions.find((item) => item.id === sessionId);
  const [result, setResult] = useState<RecommendationResult | null>(null), [searchStage, setSearchStage] = useState(0), [working, setWorking] = useState(true), [guideWorking, setGuideWorking] = useState(false), [guideMessage, setGuideMessage] = useState(""), [rejecting, setRejecting] = useState(false), [reason, setReason] = useState<RejectionReason | "">(""), [change, setChange] = useState(""), [confirmed, setConfirmed] = useState<RecommendationItem | null>(null), [commitError, setCommitError] = useState(""), [alternativesOpen, setAlternativesOpen] = useState(false);
  const anchored = useRef<string | null>(null);

  useEffect(() => { if (!session || anchored.current === session.id) return; const active = session; anchored.current = active.id; setResult(active.result ?? null); setWorking(true); const timers = [window.setTimeout(() => setSearchStage(1), 260), window.setTimeout(() => setSearchStage(2), 560)];
    async function run() {
      if (!active.result) { setWorking(false); return; }
      if (active.mode === "compare") { window.setTimeout(() => setWorking(false), 720); return; }
      const activeInput = inputWithTransientOrigin(active);
      const generated = [active.result.main, ...active.result.alternatives].filter(Boolean).some((item) => requiresExecutionGuide(item!, activeInput.mode));
      if (!generated && active.result.main?.place) { window.setTimeout(() => setWorking(false), 720); return; }
      const next = await prepareRecommendationResult(active.result, activeInput, app.state);
      next.cacheEntries.forEach(app.recordPlaceCache); setResult(next.result); app.updateSessionResult(active.id, next.result, next.result.main ? "result" : "failed"); window.setTimeout(() => setWorking(false), 720);
    }
    run(); return () => timers.forEach(clearTimeout);
  // The session id is the lifecycle boundary; state writes from anchoring must not restart provider search.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  if (!app.hydrated) return <Loading stage={0}/>;
  if (!session) return <section className="mx-auto max-w-xl game-panel p-8 text-center"><ShieldAlert className="mx-auto text-[var(--coral)]"/><h1 className="section-title mt-3">这次选择不存在</h1><p className="body-muted mt-2">它可能已被清理，或链接来自另一台设备。</p><Link href="/choose" className="btn-primary mt-5">重新发起选择</Link></section>;
  const activeSession = session;
  const activeInput = inputWithTransientOrigin(activeSession);
  if (working) return <Loading stage={searchStage}/>;
  if (confirmed) return <Confirmed item={confirmed}/>;
  const visible = result ?? session.result;
  if (!visible?.main) { const fallback = getGenericFallback(activeInput, app.state); return <Conflict session={activeSession} result={visible ?? createConflictResult(activeInput)} fallback={fallback} onFallback={async (item) => { const raw: RecommendationResult = { main: item, alternatives: [], conflicts: [], relaxSuggestions: [], source: "generic", degradationReason: "保持原条件，只展示能够继续执行的通用方案", generatedAt: new Date().toISOString() }; const next = await prepareRecommendationResult(raw, activeInput, app.state); next.cacheEntries.forEach(app.recordPlaceCache); setResult(next.result); app.updateSessionResult(activeSession.id, next.result, next.result.main ? "result" : "failed"); }} onRelax={async (suggestion) => { if ((activeSession.relaxationCount ?? 0) >= 1) return; const adjustment = applyRelaxation(activeInput, suggestion); const generic = getRecommendations(adjustment.input, app.state); const anchoredResult = generic.main ? await prepareRecommendationResult(generic, adjustment.input, app.state) : { result: generic, cacheEntries: [] }; anchoredResult.cacheEntries.forEach(app.recordPlaceCache); setResult(anchoredResult.result); app.recordAdjustment(activeSession.id, suggestion.label, anchoredResult.result, adjustment.input, true); setChange(adjustment.change.label); }} onEnd={() => { app.endDecision(activeSession.id); router.push("/choose"); }}/>; }
  const readyResult: RecommendationResult = visible;

  async function prepare(nextResult: RecommendationResult, nextInput: DecisionInput) {
    return prepareRecommendationResult(nextResult, nextInput, app.state);
  }
  async function reject() {
    if (!reason || !readyResult.main || activeSession.adjustmentCount >= 1) return;
    const adjustment = adjustInput(activeInput, reason, readyResult.main.plan); setWorking(true); setSearchStage(1);
    const generic = getRecommendations(adjustment.input, app.state, [readyResult.main.plan.id]);
    const next = generic.main ? await prepare(generic, adjustment.input) : { result: generic, cacheEntries: [] };
    next.cacheEntries.forEach(app.recordPlaceCache); setResult(next.result); app.recordAdjustment(activeSession.id, reason, next.result, adjustment.input); setChange(adjustment.change.label); setRejecting(false); setReason(""); setWorking(false);
  }
  function choose(item: RecommendationItem, type: "main" | "alternative" | "adjusted" | "compared") { const outcome = app.completeDecision(activeSession.id, item, type); if (outcome.ok) { setCommitError(""); setConfirmed(item); } else setCommitError(outcome.error ?? "安排暂时没能保存，请重试。"); }

  const guideId = params.get("guide");
  const guideItem = guideId ? [readyResult.main, ...readyResult.alternatives].find((item) => item?.plan.id === guideId) ?? null : null;
  function replaceItem(nextItem: RecommendationItem) {
    const next: RecommendationResult = { ...readyResult, main: readyResult.main?.plan.id === nextItem.plan.id ? nextItem : readyResult.main, alternatives: readyResult.alternatives.map((item) => item.plan.id === nextItem.plan.id ? nextItem : item) };
    setResult(next); app.updateSessionResult(activeSession.id, next);
  }
  async function openGuide(item: RecommendationItem) {
    router.push(`/choose/result/${activeSession.id}?guide=${encodeURIComponent(item.plan.id)}`);
    if (!item.guide?.steps.some((step) => step.kind === "home" && step.recipe !== false && !step.ingredients?.length)) return;
    setGuideWorking(true);
    try { replaceItem(await enrichHomeGuide(item, activeInput)); } finally { setGuideWorking(false); }
  }
  async function swapGuide(item: RecommendationItem) {
    if (!item.guide || (item.guide.replacementCount ?? 0) >= 1 || guideWorking) return;
    setGuideWorking(true); setGuideMessage("");
    try {
      const otherPlaces = [readyResult.main, ...readyResult.alternatives].flatMap(other =>
        !other || other.plan.id === item.plan.id ? [] : other.guide?.steps.flatMap(step => step.place ? [step.place] : []) ?? (other.place ? [other.place] : []));
      const replacement = await replaceExecutionGuide(item, activeInput, app.state, otherPlaces);
      replacement.cacheEntries.forEach(app.recordPlaceCache);
      if (replacement.changed) replaceItem(replacement.item);
      setGuideMessage(replacement.message);
    } finally { setGuideWorking(false); }
  }

  if (guideItem?.guide) return <MissionBriefing item={guideItem} working={guideWorking} message={guideMessage} onBack={() => router.back()} onSwap={() => swapGuide(guideItem)} onChoose={() => choose(guideItem, guideItem.plan.id === readyResult.main?.plan.id ? activeSession.adjustmentCount ? "adjusted" : "main" : "alternative")}/>;

  const mainItem = readyResult.main!;
  const providerError = Boolean(readyResult.degradationReason?.includes("地点服务不可用"));
  return <><section className="mx-auto max-w-5xl"><Link href="/choose" className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--teal)]"><ArrowLeft size={16}/>返回修改条件</Link>{readyResult.degradationReason && <div className="degrade-banner mt-4"><ShieldAlert size={18}/><span><b>{readyResult.source === "generic" ? "当前为降级结果" : "地点信息提示"}</b><small>{readyResult.degradationReason}</small></span></div>}{change && <div className="change-banner mt-4"><Check size={17}/>本次只调整了一个条件：{change}</div>}{commitError && <div className="degrade-banner mt-4" role="alert"><ShieldAlert size={18}/><span><b>安排尚未保存</b><small>{commitError}</small></span></div>}
    <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="eyebrow">{session.mode === "compare" ? "COMPARE RESULT" : "TONIGHT'S CHOICE"}</p><h1 className="page-title mt-2">{session.mode === "compare" ? "乔伊帮你把纠结排好了" : "今晚就这样"}</h1></div><JoyContextBlock state={providerError || commitError ? "error" : "result"} variant={providerError || commitError ? "status" : "conclusion"} size={session.mode === "compare" ? "sm" : undefined}/><span className="source-badge">{mainItem.sourceLabel}</span></div>
    {session.mode === "compare" ? <CompareResult result={readyResult} onChoose={(item) => choose(item, "compared")}/> : <><RecommendationActionCard item={mainItem} primary onChoose={() => mainItem.guide ? openGuide(mainItem) : choose(mainItem, session.adjustmentCount ? "adjusted" : "main")}/>{readyResult.alternatives.length > 0 && <section className="mt-4"><button className="collapse-bar" aria-expanded={alternativesOpen} aria-controls="alternative-results" onClick={() => setAlternativesOpen(!alternativesOpen)}><span><b>再看不同方向</b><small>{session.mode === "narrow" ? "主方案已收敛，备选仅供确认取舍" : "只展示通过执行性预检的方向"}</small><span className="alternative-summaries">{readyResult.alternatives.slice(0, 2).map((item) => <em key={item.plan.id}>{item.differenceLabel || item.tradeoffs?.[0] || item.plan.name}</em>)}</span></span><ChevronDown className={alternativesOpen ? "rotate-180" : ""}/></button>{alternativesOpen && <div id="alternative-results" className="mt-3 grid gap-3 md:grid-cols-2">{readyResult.alternatives.slice(0, 2).map((item) => <RecommendationActionCard key={item.plan.id} item={item} onChoose={() => item.guide ? openGuide(item) : choose(item, "alternative")}/>)}</div>}</section>}</>}
    <PilotFeedbackCard sessionId={session.id}/><div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-5"><p className="text-sm text-[var(--muted)]">不合适时只调整一个因素一次，不会暗中扩大范围。</p>{session.adjustmentCount < 1 ? <button className="btn-ghost" onClick={() => setRejecting(true)}><X size={16}/>这次不合适</button> : <button className="btn-ghost" onClick={() => { app.endDecision(session.id); router.push(`/choose?resume=${session.id}`); }}>仍不合适，换个模式</button>}</div>
  </section>{rejecting && <PixelDialog labelledBy="reject-title" hudTitle="LOCAL ADJUSTMENT" hudMeta="1 CHANCE" className="max-w-md" onClose={() => setRejecting(false)} actionsClassName="grid grid-cols-2 gap-2" actions={<><PixelButton variant="ghost" onClick={() => setRejecting(false)}>返回</PixelButton><PixelButton variant="primary" disabled={!reason} onClick={reject}>只调整这一项</PixelButton></>}><div className="p-5"><JoyContextBlock state="conflict" variant="status" size="sm"/><h2 id="reject-title" className="section-title mt-4">只告诉我一个原因</h2><p className="body-muted mt-1">乔伊只会改动对应条件一次。</p><div className="mt-4 space-y-2">{REJECTIONS.map((item) => <label className={`radio-row ${reason === item.value ? "selected" : ""}`} key={item.value}><input type="radio" name="reason" value={item.value} checked={reason === item.value} onChange={() => setReason(item.value)}/><span>{item.label}</span></label>)}</div></div></PixelDialog>}</>;
}

function Loading({ stage }: { stage: number }) { const copy = ["理解条件", "寻找靠谱地点", "收敛到一个选择"]; const state = stage === 0 ? "parse" as const : "search" as const; return <section className="mx-auto grid min-h-[65vh] max-w-2xl place-items-center"><div className="game-panel search-console w-full p-5 sm:p-7"><div className="pixel-panel-title"><span>JOY SEARCH PROCESS</span><span>0{stage + 1} / 03</span></div><JoyContextBlock state={state} variant="status" statusText={copy[stage]} className="mt-5"/><ol className="pixel-progress mt-5" aria-label={`当前进度：${copy[stage]}`}>{copy.map((item, index) => <li key={item} className={index < stage ? "done" : index === stage ? "active" : ""}><span>{index < stage ? "✓" : `0${index + 1}`}</span><b>{item}</b></li>)}</ol><p className="mt-5 text-center text-xs text-[var(--muted)]">只展示产品动作，不展示模型思维过程</p></div></section>; }
function Fact({ label, value }: { label: string; value: string | null | undefined }) { return <div><dt>{label}</dt><dd>{value || "未知，出发前确认"}</dd></div>; }
function RecommendationActionCard({ item, primary = false, onChoose }: { item: RecommendationItem; primary?: boolean; onChoose(): void }) {
  const place = item.place;
  const directionOnly = Boolean(item.guide);
  return <article className={`result-card mission-result mt-4 ${primary ? "primary" : ""}`}><div className="pixel-panel-title"><span>{primary ? "MISSION DIRECTION" : "ALTERNATIVE ROUTE"}</span><span>{primary ? "01 / PICK" : "OPTION"}</span></div>{item.differenceLabel && <span className="difference-badge">{item.differenceLabel}</span>}<div className="flex items-start justify-between gap-3"><div><p className="text-xs font-extrabold text-[var(--teal)]">{directionOnly ? "先选做什么" : place?.branchOrArea || "地点范围待确认"}</p><h2 className="section-title mt-1">{directionOnly ? item.plan.name : place?.name || item.plan.name}</h2><p className="body-muted mt-2">{item.plan.description}</p></div><span className={`confidence ${item.confidence ?? "low"}`}>{directionOnly ? item.guide?.status === "partial" ? "需核实" : "可执行" : item.confidence === "high" ? "高可信" : item.confidence === "medium" ? "已确认" : "需核实"}</span></div>{directionOnly ? <dl className="fact-grid direction-facts mt-5"><Fact label="建议时长" value={formatDuration(item.plan.durationMin, item.plan.durationMax)}/><Fact label="方案预算" value={item.plan.budgetMax > 0 ? `¥${item.plan.budgetMin}–${item.plan.budgetMax} / 人` : "无额外预算"}/><Fact label="活动强度" value={item.plan.intensity === "high" ? "较高" : item.plan.intensity === "medium" ? "适中" : "轻量"}/><Fact label="环境" value={item.plan.indoorOutdoor === "indoor" ? "室内" : item.plan.indoorOutdoor === "outdoor" ? "户外" : "室内外组合"}/></dl> : <dl className="fact-grid mt-5"><Fact label="地址" value={place?.address}/><Fact label="路程" value={place?.travelTimeMin ? `约 ${place.travelTimeMin} 分钟` : place?.distanceM ? `约 ${Math.round(place.distanceM / 100) / 10} 公里` : null}/><Fact label="预算" value={place?.priceText || (item.plan.budgetMax > 0 ? `方案预算 ¥${item.plan.budgetMin}–${item.plan.budgetMax}` : null)}/><Fact label="建议时长" value={formatDuration(item.plan.durationMin, item.plan.durationMax)}/><Fact label="营业信息" value={place?.openStatus}/><Fact label="数据时间" value={place?.fetchedAt ? new Date(place.fetchedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : null}/></dl>}<div className="reason-box mt-4"><b>{directionOnly ? "为什么适合这次" : "满足本次关键条件"}</b><ul>{item.reasons.slice(0, 3).map((reason) => <li key={reason}>{reason}</li>)}</ul></div><div className="mt-5 flex flex-wrap gap-2"><button className="btn-primary flex-1" onClick={onChoose}>{directionOnly ? <><MapPin size={17}/>查看具体指引</> : <><CalendarCheck size={17}/>就选这个</>}</button>{!directionOnly && place?.sourceUrl && <a className="btn-ghost" href={place.sourceUrl} target="_blank" rel="noreferrer"><MapPin size={16}/>查看地点<ExternalLink size={13}/></a>}</div><p className="mt-3 text-xs text-[var(--muted)]">{directionOnly ? "具体地点、路线与步骤将在下一层展示" : <>来源：{item.sourceLabel}{place?.stale ? " · 缓存已过期" : ""}</>}</p></article>;
}

function MissionBriefing({ item, working, message, onBack, onSwap, onChoose }: { item: RecommendationItem; working: boolean; message: string; onBack(): void; onSwap(): void; onChoose(): void }) {
  const guide = item.guide as ExecutionGuide;
  const hasMockPlace = guide.steps.some((step) => step.place?.provider === "mock");
  const hasPlace = guide.steps.some((step) => Boolean(step.place));
  const homeTitle = guide.steps.find((step) => step.kind === "home")?.title;
  const swapLabel = guide.kind === "home" ? "换一道" : guide.kind === "single_place" ? "换一家" : "换一套具体方案";
  return <section className="mission-briefing mx-auto max-w-4xl"><button type="button" className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--teal)]" onClick={onBack}><ArrowLeft size={16}/>返回方向列表</button><div className="game-panel mt-4 overflow-hidden"><div className="pixel-panel-title"><span>MISSION BRIEFING</span><span>{(guide.replacementCount ?? 0) >= 1 ? "REPLACED" : "02 / GUIDE"}</span></div><div className="p-5 sm:p-7"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start"><div><p className="eyebrow">具体执行指引</p><h1 className="page-title mt-2">{guide.title}</h1><p className="body-muted mt-2">{guide.summary}</p></div><span className={`confidence ${guide.status === "ready" ? "high" : "medium"}`}>{guide.status === "ready" ? "可执行" : guide.status === "unavailable" ? "暂不可用" : "部分待核实"}</span></div>{guide.degradationReason && <div className="degrade-banner mt-4"><ShieldAlert size={17}/><span><b>出发前再确认</b><small>{guide.degradationReason}</small></span></div>}<ol className="guide-steps mt-6">{guide.steps.map((step, index) => { const place = step.place; return <li className="guide-step" key={step.id}><span className="guide-step-number">{String(index + 1).padStart(2, "0")}</span><div className="guide-step-body"><p className="pixel-kicker">{step.kind === "place" ? "PLACE STOP" : "HOME ACTION"}</p><h2 className="section-title mt-1">{step.title}</h2><p className="body-muted mt-2">{step.instruction}</p>{place && <><dl className="fact-grid mt-4"><Fact label="地址" value={place.address}/><Fact label="预计移动" value={place.travelTimeMin ? `约 ${place.travelTimeMin} 分钟` : place.distanceM ? `约 ${Math.round(place.distanceM / 100) / 10} 公里` : null}/><Fact label="参考人均" value={place.priceText || "价格待核实"}/><Fact label="建议停留" value={`约 ${step.durationMin} 分钟`}/><Fact label="营业信息" value={place.openStatus}/><Fact label="数据来源" value={place.provider === "amap" ? "高德地点服务" : "Mock 演示地点"}/></dl><div className="mt-3 flex flex-wrap gap-2">{place.sourceUrl && <a className="btn-ghost" href={place.sourceUrl} target="_blank" rel="noreferrer"><MapPin size={15}/>查看地点<ExternalLink size={12}/></a>}{place.actionUrl && <a className="btn-ghost" href={place.actionUrl} target="_blank" rel="noreferrer"><Navigation size={15}/>开始导航</a>}</div></>}{step.kind === "home" && <><dl className="fact-grid mt-4"><Fact label="具体内容" value={homeTitle}/><Fact label="预计用时" value={`约 ${step.durationMin} 分钟`}/></dl>{step.ingredients && step.ingredients.length > 0 && <div className="guide-list mt-4"><b>准备材料</b><ul>{step.ingredients.map((ingredient) => <li key={ingredient}>{ingredient}</li>)}</ul></div>}<div className="guide-list mt-4"><b>执行步骤</b><ol>{step.actions?.map((action, actionIndex) => <li key={action}><span>{actionIndex + 1}</span>{action}</li>)}</ol></div></>}</div></li>; })}</ol>{guide.reminders.length > 0 && <div className="reason-box mt-5"><b>出发前提醒</b><ul>{guide.reminders.map((reminder) => <li key={reminder}>{reminder}</li>)}</ul></div>}{message && <div className="change-banner mt-4" role="status">{message}</div>}<p className="mt-4 text-xs text-[var(--muted)]">{hasMockPlace ? "当前为 Mock 演示地点；正式试运行只使用高德真实地点。" : hasPlace ? "地点事实来自高德；" : ""}{guide.steps.some((step) => step.kind === "home") ? `居家步骤来自${guide.source === "qwen" || guide.source === "hybrid" ? "通义千问或规则校验" : "本地规则"}。` : ""}</p></div></div><div className="guide-action-dock"><button className="btn-ghost" disabled={(guide.replacementCount ?? 0) >= 1 || working || guide.status === "unavailable"} onClick={onSwap}><RefreshCw className={working ? "animate-spin" : ""} size={16}/>{(guide.replacementCount ?? 0) >= 1 ? "已使用更换机会" : working ? "正在生成" : swapLabel}</button><button className="btn-primary" disabled={working || guide.status === "unavailable"} onClick={onChoose}><CalendarCheck size={17}/>就按这个执行</button></div></section>;
}
function ComparisonWinner({ winner, onChoose }: { winner: RecommendationItem; onChoose(): void }) {
  return <article className="compare-winner"><span className="winner-tag">乔伊推荐</span><p className="pixel-kicker">A · WINNER</p><h2 className="section-title mt-1">{winner.place?.name ?? winner.plan.name}</h2><p className="body-muted mt-2">{winner.reasons.slice(0, 2).join("；")}</p><p className="mt-2 text-sm font-bold">{winner.tradeoffs?.slice(0, 2).join(" · ")}</p><button className="btn-primary mt-4" onClick={onChoose}><CalendarCheck size={17}/>就选它</button></article>;
}
function CompareResult({ result, onChoose }: { result: RecommendationResult; onChoose(item: RecommendationItem): void }) {
  const [matrixOpen, setMatrixOpen] = useState(false), router = useRouter();
  const items = [result.main, ...result.alternatives].filter(Boolean) as RecommendationItem[], winner = items[0];
  function reselect() { const sessionId = window.location.pathname.split("/").filter(Boolean).pop(); router.push(sessionId ? `/choose?resume=${sessionId}` : "/choose"); }
  return <section className="mt-4"><ComparisonWinner winner={winner} onChoose={() => onChoose(winner)}/><div className="mt-3 grid gap-2">{items.slice(1).map((item, index) => <article className="compare-choice" key={item.plan.id}><span className="candidate-letter">{String.fromCharCode(66 + index)}</span><div className="flex-1"><b>{item.place?.name ?? item.plan.name}</b><p>{item.tradeoffs?.slice(0, 2).join(" · ") || "详细信息仍需确认"}</p></div></article>)}</div><button className="collapse-bar mt-4" aria-expanded={matrixOpen} aria-controls="compare-matrix" onClick={() => setMatrixOpen(!matrixOpen)}><span><b>查看完整四维比较</b><small>地点、路程、预算和执行判断</small></span><ChevronDown className={matrixOpen ? "rotate-180" : ""}/></button>{matrixOpen && <div id="compare-matrix" className="mt-3 overflow-x-auto"><table className="compare-table"><thead><tr><th>候选</th><th>区域/地址</th><th>路程</th><th>预算</th><th>执行判断</th></tr></thead><tbody>{items.map((item, index) => <tr key={item.plan.id} className={index === 0 ? "winner" : ""}><th>{String.fromCharCode(65 + index)} · {item.place?.name ?? item.plan.name}</th><td>{item.place?.address ?? "未知"}</td><td>{item.place?.travelTimeMin ? `${item.place.travelTimeMin} 分钟` : item.place?.distanceM ? `${Math.round(item.place.distanceM / 100) / 10} km` : "未知"}</td><td>{item.place?.priceText ?? "未知"}</td><td>{item.reasons[0]}</td></tr>)}</tbody></table></div>}<button type="button" onClick={reselect} className="btn-ghost mt-4">重选候选</button></section>;
}
function Conflict({ session, result, fallback, onFallback, onRelax, onEnd }: { session: DecisionSession; result: RecommendationResult; fallback: RecommendationItem | null; onFallback(item: RecommendationItem): void; onRelax(s: RelaxSuggestion): void; onEnd(): void }) { const suggestion = result.relaxSuggestions[0]; return <section className="mx-auto max-w-2xl"><JoyContextBlock state="conflict" variant="status"/><div className="game-panel conflict-console mt-4 p-6 sm:p-8"><div className="pixel-panel-title"><span>CONDITION CONFLICT</span><span>WARNING</span></div><h1 className="page-title mt-5">这些条件暂时碰不到一起</h1><p className="body-muted mt-3">系统不会偷偷扩大地点或预算。你可以接受唯一建议，或者保持条件结束。</p><ul className="conflict-list mt-5">{result.conflicts.map((item) => <li key={item}>{item}</li>)}</ul>{(session.relaxationCount ?? 0) < 1 && suggestion ? <div className="mt-5"><div className="radio-row selected"><span><b>{suggestion.label}</b><small>{suggestion.description}</small></span></div><button className="btn-primary mt-4 w-full" onClick={() => onRelax(suggestion)}>确认只放宽：{suggestion.label}</button></div> : <div className="degrade-banner mt-5"><ShieldAlert/><span><b>本次不再继续放宽</b><small>已经调整过一次，或当前没有可安全放宽的条件。</small></span></div>}{fallback && <button className="btn-secondary mt-3 w-full" onClick={() => onFallback(fallback)}>保持条件，查看通用方案</button>}<button className="btn-ghost mt-3 w-full" onClick={onEnd}>保持条件，本次不安排</button></div></section>; }
function Confirmed({ item }: { item: RecommendationItem }) { const title = item.place?.name ?? item.plan.name; const reminderHref = `data:text/calendar;charset=utf-8,${encodeURIComponent(["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", `SUMMARY:${title}`, `DESCRIPTION:Choice AI 已确认：${title}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n"))}`; const mapUrl = item.place?.actionUrl ?? item.place?.sourceUrl; return <section className="mx-auto max-w-2xl"><JoyContextBlock state="confirm" variant="conclusion"/><div className="game-panel confirm-console mt-4 p-7 text-center sm:p-10"><div className="pixel-panel-title"><span>DECISION CONFIRMED</span><span>SAVED</span></div><span className="success-burst mt-6"><Check/></span><h1 className="page-title mt-5">安排好了</h1><p className="body-muted mt-3">“{title}”已进入近期安排。执行反馈会帮助下一次推荐更准确。</p><div className="mt-6 grid gap-2 sm:grid-cols-2">{mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" className="btn-primary"><MapPin size={17}/>打开地图</a>}<a href={reminderHref} download="choice-ai-reminder.ics" className={mapUrl ? "btn-secondary" : "btn-primary"}><BellPlus size={17}/>添加提醒</a><Link href="/me?tab=schedule" className="btn-ghost">查看近期安排</Link><Link href="/choose" className="btn-ghost">再做一个选择</Link></div></div></section>; }
