"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ChevronDown, CircleAlert, RotateCcw, SlidersHorizontal, Sparkles, WandSparkles } from "lucide-react";
import { localDecisionAssistant } from "@/src/lib/assistant";
import { adjustInput, applyRelaxation, createConflictResult, getRecommendations } from "@/src/lib/recommendation";
import type { Companion, DecisionInput, DecisionMode, IndoorOutdoor, Mood, RecommendationItem, RecommendationResult, RejectionReason, RelaxSuggestion, TimePreset } from "@/src/lib/types";
import { COMPANION_LABELS, MOOD_LABELS, TIME_LABELS } from "@/src/lib/utils";
import { useApp } from "@/src/components/app-provider";
import { Onboarding } from "@/src/components/onboarding";
import { CollapsibleAlternatives, RecommendationCard } from "@/src/components/recommendation-card";

const TIME_OPTIONS: TimePreset[] = ["one-hour", "two-three-hours", "weekend-half-day", "custom"];
const MOOD_OPTIONS: Mood[] = ["tired", "relax", "treat", "novel", "active", "decide"];
const REJECTION_OPTIONS = [
  ["too_far", "太远"], ["too_expensive", "太贵"], ["too_tiring", "太累"], ["wrong_type", "不想做这类活动"], ["not_for_companion", "不适合同行人"], ["want_novel", "想更新鲜"],
] as const;

function defaultInput(city = "", region = "", companion: Companion = "solo"): DecisionInput {
  return { timePreset: "two-three-hours", mode: "direct", mood: "decide", city, region, companion, indoorOutdoor: "any", desiredActivity: "", freeText: "", parsed: { desiredTags: [], excludedTags: [], labels: [] } };
}

export function DecisionPage() {
  const app = useApp();
  const [input, setInput] = useState<DecisionInput>(() => defaultInput());
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState<RejectionReason | "">("");
  const [adjusted, setAdjusted] = useState(false);
  const [relaxed, setRelaxed] = useState(false);
  const [selectedRelaxationId, setSelectedRelaxationId] = useState("");
  const [changeSummary, setChangeSummary] = useState("");
  const [excludedPlanIds, setExcludedPlanIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<RecommendationItem | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (app.hydrated && app.state.profile.city && !input.city) {
      // Apply persisted defaults once after local state hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInput((current) => ({ ...current, city: app.state.profile.city, region: app.state.profile.defaultRegion, companion: app.state.profile.defaultCompanion }));
    }
  }, [app.hydrated, app.state.profile, input.city]);

  const liveParsed = useMemo(() => localDecisionAssistant.parseDecisionText(input.freeText), [input.freeText]);

  function update<K extends keyof DecisionInput>(key: K, value: DecisionInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
  }

  function generate() {
    const nextInput = { ...input, parsed: liveParsed };
    setLoading(true);
    window.setTimeout(() => {
      const nextResult = getRecommendations(nextInput, app.state);
      const id = app.createDecision(nextInput, nextResult);
      setInput(nextInput);
      setSessionId(id);
      setResult(nextResult);
      setExcludedPlanIds([]);
      setSelectedRelaxationId(nextResult.relaxSuggestions[0]?.id ?? "");
      setLoading(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, 420);
  }

  function choose(item: RecommendationItem, type: "main" | "alternative" | "adjusted") {
    if (!sessionId) return;
    app.completeDecision(sessionId, item, type);
    setSelected(item);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyRejection() {
    if (!sessionId || !result?.main || !rejectionReason) return;
    const adjustment = adjustInput(input, rejectionReason, result.main.plan);
    const nextInput = adjustment.input;
    const nextExcludedPlanIds = [...new Set([...excludedPlanIds, result.main.plan.id])];
    const nextResult = getRecommendations(nextInput, app.state, nextExcludedPlanIds);
    app.recordAdjustment(sessionId, rejectionReason, nextResult);
    setInput(nextInput);
    setResult(nextResult);
    setSelectedRelaxationId(nextResult.relaxSuggestions[0]?.id ?? "");
    setChangeSummary(adjustment.change.label);
    setExcludedPlanIds(nextExcludedPlanIds);
    setAdjusted(true);
    setRejecting(false);
    setRejectionReason("");
  }

  function markAdjustedRecommendationUnsuitable() {
    if (result?.main) setExcludedPlanIds((current) => [...new Set([...current, result.main!.plan.id])]);
    const conflict = createConflictResult(input, ["调整后的方案仍不满足你的需求", "本次已经完成一次局部调整"]);
    setResult(conflict);
    setSelectedRelaxationId(conflict.relaxSuggestions[0]?.id ?? "");
  }

  function relaxAndRetry(suggestion: RelaxSuggestion) {
    if (!sessionId || relaxed) return;
    const adjustment = applyRelaxation(input, suggestion);
    const nextInput = adjustment.input;
    const nextResult = getRecommendations(nextInput, app.state, excludedPlanIds);
    app.recordAdjustment(sessionId, `relax_${suggestion.key}`, nextResult);
    setInput(nextInput);
    setResult(nextResult);
    setSelectedRelaxationId(nextResult.relaxSuggestions[0]?.id ?? "");
    setChangeSummary(adjustment.change.label);
    setRelaxed(true);
  }

  function restart() {
    setInput(defaultInput(app.state.profile.city, app.state.profile.defaultRegion, app.state.profile.defaultCompanion));
    setResult(null); setSessionId(null); setAdjusted(false); setRelaxed(false); setSelectedRelaxationId(""); setChangeSummary(""); setExcludedPlanIds([]); setSelected(null); setRejecting(false);
  }

  if (selected) return <>
    <Onboarding />
    <section className="mx-auto max-w-2xl py-4 sm:py-12">
      <div className="surface overflow-hidden text-center">
        <div className="bg-[var(--forest)] px-6 py-9 text-[var(--cream)]">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-white/14"><Check size={28} /></span>
          <p className="mt-5 text-xs font-bold tracking-[.18em] text-white/70">DECISION MADE</p>
          <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">就这么定了</h1>
        </div>
        <div className="px-6 py-8 sm:px-10">
          <p className="text-sm text-[var(--muted)]">你的近期安排</p>
          <h2 className="mt-2 font-display text-2xl font-semibold">{selected.plan.name}</h2>
          <p className="mx-auto mt-3 max-w-lg body-muted">已经保存到“我的 Choice”。执行后回来标记完成，Choice AI 才能知道这次选择是否真的有效。</p>
          <div className="mt-7 grid gap-2 sm:grid-cols-2"><Link href="/my-choice" className="btn-primary">查看近期安排 <ArrowRight size={17} /></Link><button type="button" className="btn-ghost" onClick={restart}>再做一个选择</button></div>
        </div>
      </div>
    </section>
  </>;

  if (result) return <>
    <Onboarding />
    <div className="mx-auto max-w-3xl">
      <button type="button" className="mb-5 flex items-center gap-2 text-sm font-semibold text-[var(--forest)]" onClick={restart}><ArrowLeft size={16} /> 重新填写条件</button>
      {result.main ? <>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div><p className="eyebrow">{relaxed ? "已按选择放宽一个条件" : adjusted ? "已根据拒绝原因局部调整" : "一个明确结论"}</p><h1 className="mt-2 section-title">不用再继续比较了</h1>{changeSummary && <p className="mt-2 text-sm text-[var(--muted)]">本次变化：{changeSummary}</p>}</div>
          <div className="flex flex-wrap gap-1.5">{input.parsed.labels.map((label) => <span className="chip" key={label}>{label}</span>)}</div>
        </div>
        <RecommendationCard item={result.main} primary adjusted={adjusted || relaxed} onChoose={() => choose(result.main!, adjusted || relaxed ? "adjusted" : "main")} onReject={adjusted ? markAdjustedRecommendationUnsuitable : () => setRejecting(true)} rejectLabel={adjusted ? "仍不合适" : "不太合适"} />
        {input.mode === "direct"
          ? <CollapsibleAlternatives items={result.alternatives} onChoose={(item) => choose(item, "alternative")} />
          : <div className="mt-5"><div className="mb-3 flex items-end justify-between"><div><p className="eyebrow">有限备选</p><h2 className="mt-2 section-title">只看关键差异</h2></div><span className="text-xs text-[var(--muted)]">最多 2 个</span></div><div className="grid gap-3 sm:grid-cols-2">{result.alternatives.map((item) => <RecommendationCard key={item.plan.id} item={item} onChoose={() => choose(item, "alternative")} />)}</div></div>}
      </> : <ConflictPanel result={result} selectedId={selectedRelaxationId} onSelect={setSelectedRelaxationId} onRelax={relaxAndRetry} canRelax={!relaxed} onEnd={() => { if (sessionId) app.endDecision(sessionId); restart(); }} />}
    </div>
    {rejecting && <div className="fixed inset-0 z-50 grid place-items-end bg-[#1c2925]/45 p-3 backdrop-blur-sm sm:place-items-center" role="dialog" aria-modal="true" aria-labelledby="reject-title"><div className="surface w-full max-w-lg bg-[var(--paper-soft)] p-5 sm:p-7"><p className="eyebrow">只调整一次</p><h2 id="reject-title" className="mt-3 section-title">最主要的问题是什么？</h2><p className="mt-2 text-sm text-[var(--muted)]">选择一个原因，我们只修改对应条件，不让你重新填写。</p><div className="mt-5 grid grid-cols-2 gap-2">{REJECTION_OPTIONS.map(([value, label]) => <button key={value} type="button" onClick={() => setRejectionReason(value)} className={`choice-button min-h-12 ${rejectionReason === value ? "choice-button-selected" : ""}`}>{label}</button>)}</div><div className="mt-5 grid grid-cols-2 gap-2"><button type="button" className="btn-ghost" onClick={() => setRejecting(false)}>返回</button><button type="button" className="btn-primary" disabled={!rejectionReason} onClick={applyRejection}>调整推荐</button></div></div></div>}
  </>;

  return <>
    <Onboarding />
    <section className="grid items-start gap-8 lg:grid-cols-[.85fr_1.15fr] lg:gap-12">
      <div className="pt-2 lg:sticky lg:top-28 lg:pt-8">
        <p className="eyebrow">Your off-duty copilot</p>
        <h1 className="page-title mt-4">今晚，<br /><span className="text-[var(--forest)]">把选择交给我。</span></h1>
        <p className="body-muted mt-5 max-w-md text-base sm:text-lg">不是给你更多选项，而是结合时间、状态和真实候选，帮你尽快结束比较。</p>
        <div className="mt-7 hidden grid-cols-3 gap-3 lg:grid"><MiniStat value="1" label="明确主方案" /><MiniStat value="≤ 2" label="有限备选" /><MiniStat value="1 次" label="局部调整" /></div>
      </div>
      <div className="surface p-4 sm:p-7">
        <Step number="01" title="你有多少空闲时间？" hint="时间优先，先划定今晚的边界。">
          <div className="choice-grid">{TIME_OPTIONS.map((value) => <button key={value} type="button" onClick={() => update("timePreset", value)} className={`choice-button ${input.timePreset === value ? "choice-button-selected" : ""}`}><span className="block text-sm font-bold">{TIME_LABELS[value]}</span><span className="mt-1 block text-xs text-[var(--muted)]">{value === "one-hour" ? "快速恢复" : value === "two-three-hours" ? "完整晚间" : value === "weekend-half-day" ? "3–6 小时" : "自己设定"}</span></button>)}</div>
          {input.timePreset === "custom" && <label className="mt-3 block text-sm font-semibold">可用分钟数<input type="number" min={30} max={480} value={input.customMinutes ?? 120} onChange={(event) => update("customMinutes", Number(event.target.value))} className="input-field mt-2" /></label>}
        </Step>
        <div className="divider my-6" />
        <Step number="02" title="希望我怎么帮你？" hint="决定 AI 和你各自参与多少。">
          <div className="grid gap-2 sm:grid-cols-2"><ModeButton value="direct" current={input.mode} onClick={() => update("mode", "direct")} title="直接帮我选" description="给我一个结论，备选先收起来" /><ModeButton value="narrow" current={input.mode} onClick={() => update("mode", "narrow")} title="帮我缩小范围" description="一个主方案 + 两个差异化备选" /></div>
        </Step>
        <div className="divider my-6" />
        <Step number="03" title="你现在是什么状态？" hint="已有默认选项，不选也能继续。">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{MOOD_OPTIONS.map((value) => <button key={value} type="button" onClick={() => update("mood", value)} className={`choice-button min-h-14 text-sm font-semibold ${input.mood === value ? "choice-button-selected" : ""}`}>{MOOD_LABELS[value]}</button>)}</div>
        </Step>
        <div className="divider my-6" />
        <div>
          <label className="text-sm font-bold">还有一句话要求吗？<span className="ml-1 font-normal text-[var(--muted)]">选填</span><textarea value={input.freeText} onChange={(event) => update("freeText", event.target.value)} className="input-field mt-2 min-h-24 resize-none" placeholder="例如：今天下雨，不想走太远，预算 100 以内" maxLength={160} /></label>
          {!!liveParsed.labels.length && <div className="mt-3 flex flex-wrap gap-1.5">{liveParsed.labels.map((label) => <span className="chip" key={label}><WandSparkles size={12} />{label}</span>)}</div>}
        </div>
        <button type="button" className="mt-5 flex w-full items-center justify-between rounded-xl px-1 py-2 text-sm font-bold text-[var(--forest)]" onClick={() => setMoreOpen((value) => !value)}><span className="flex items-center gap-2"><SlidersHorizontal size={16} />更多条件</span><ChevronDown size={17} className={moreOpen ? "rotate-180 transition" : "transition"} /></button>
        {moreOpen && <div className="mt-3 grid gap-3 rounded-2xl bg-[var(--mint-light)] p-4 sm:grid-cols-2"><Field label="本次区域"><input value={input.region} onChange={(event) => update("region", event.target.value)} className="input-field" placeholder="如：静安寺、公司附近" /></Field><Field label="同行人"><select value={input.companion} onChange={(event) => update("companion", event.target.value as Companion)} className="input-field">{Object.entries(COMPANION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="预算上限 / 人"><input type="number" min={0} value={input.budgetMax ?? ""} onChange={(event) => update("budgetMax", event.target.value ? Number(event.target.value) : undefined)} className="input-field" placeholder="不设上限" /></Field><Field label="室内外"><select value={input.indoorOutdoor} onChange={(event) => update("indoorOutdoor", event.target.value as IndoorOutdoor)} className="input-field"><option value="any">都可以</option><option value="indoor">室内</option><option value="outdoor">户外</option></select></Field></div>}
        <button type="button" className="btn-primary mt-6 w-full min-h-14 text-base" onClick={generate} disabled={loading || !app.state.profile.city}>{loading ? <><Sparkles className="animate-pulse" size={19} /> 正在收敛选择…</> : <>直接给我一个方案 <ArrowRight size={19} /></>}</button>
        <p className="mt-3 text-center text-xs text-[var(--muted)]">不读取定位 · 不虚构具体商家 · 数据只保存在本地</p>
      </div>
    </section>
  </>;
}

function Step({ number, title, hint, children }: { number: string; title: string; hint: string; children: React.ReactNode }) { return <section><div className="mb-4 flex items-start gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--orange-soft)] text-xs font-black text-[#7a3c23]">{number}</span><div><h2 className="text-lg font-bold">{title}</h2><p className="mt-0.5 text-xs text-[var(--muted)]">{hint}</p></div></div>{children}</section>; }
function ModeButton({ value, current, onClick, title, description }: { value: DecisionMode; current: DecisionMode; onClick(): void; title: string; description: string }) { return <button type="button" onClick={onClick} className={`choice-button min-h-24 ${current === value ? "choice-button-selected" : ""}`}><span className="flex items-center gap-2 text-base font-bold">{current === value && <Check size={16} />}{title}</span><span className="mt-2 block text-xs leading-5 text-[var(--muted)]">{description}</span></button>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="text-xs font-bold text-[var(--muted)]">{label}<div className="mt-1.5">{children}</div></label>; }
function MiniStat({ value, label }: { value: string; label: string }) { return <div className="rounded-2xl border border-[var(--line)] bg-white/35 p-4"><p className="font-display text-2xl font-semibold text-[var(--forest)]">{value}</p><p className="mt-1 text-xs text-[var(--muted)]">{label}</p></div>; }
export function ConflictPanel({ result, selectedId, onSelect, onRelax, canRelax, onEnd }: {
  result: RecommendationResult;
  selectedId: string;
  onSelect(id: string): void;
  onRelax(suggestion: RelaxSuggestion): void;
  canRelax: boolean;
  onEnd(): void;
}) {
  const selected = result.relaxSuggestions.find((item) => item.id === selectedId);
  const showRelaxations = canRelax && result.relaxSuggestions.length > 0;
  return <div className="surface overflow-hidden">
    <div className="bg-[var(--orange-soft)] px-6 py-7 sm:px-8">
      <CircleAlert size={30} className="text-[var(--orange)]" />
      <p className="eyebrow mt-4">条件冲突</p>
      <h1 className="mt-2 font-display text-3xl font-semibold">这次不强行推荐</h1>
      <p className="mt-3 max-w-xl text-sm leading-6 text-[#6f4937]">当前没有同时满足所有条件的方案。Choice AI 不会用高分抵消硬冲突，也不会临时编造一个地点。</p>
    </div>
    <div className="p-6 sm:p-8">
      <div className={`grid gap-5 ${showRelaxations ? "sm:grid-cols-2" : ""}`}>
        <div>
          <p className="text-xs font-extrabold tracking-[.12em] text-[var(--muted)]">无法同时满足</p>
          <ul className="mt-3 space-y-2">{result.conflicts.map((item) => <li key={item} className="flex gap-2 text-sm"><CircleAlert size={16} className="mt-0.5 shrink-0 text-[var(--orange)]" />{item}</li>)}</ul>
        </div>
        {showRelaxations && <fieldset>
          <legend className="text-xs font-extrabold tracking-[.12em] text-[var(--muted)]">选择要放宽的一项</legend>
          <div className="mt-3 space-y-2">{result.relaxSuggestions.map((item) => <label key={item.id} className={`block cursor-pointer rounded-xl border p-3 transition ${selectedId === item.id ? "border-[var(--forest)] bg-[var(--mint-light)]" : "border-[var(--line)] bg-white/40"}`}>
            <span className="flex items-start gap-3"><input type="radio" name="relaxation" value={item.id} checked={selectedId === item.id} onChange={() => onSelect(item.id)} className="mt-1 accent-[var(--forest)]" /><span><span className="block text-sm font-bold">{item.label}</span><span className="mt-1 block text-xs leading-5 text-[var(--muted)]">{item.description}</span></span></span>
          </label>)}</div>
        </fieldset>}
      </div>
      {!canRelax && <p className="mt-5 rounded-xl bg-[var(--mint-light)] p-3 text-sm text-[var(--muted)]">本次已经放宽过一个条件，不会继续循环修改。</p>}
      <div className={`mt-7 grid gap-2 ${showRelaxations ? "sm:grid-cols-2" : ""}`}>
        {showRelaxations && <button type="button" className="btn-primary" disabled={!selected} onClick={() => selected && onRelax(selected)}><RotateCcw size={17} />{selected ? `${selected.label}并重试` : "选择一项后重试"}</button>}
        <button type="button" className="btn-ghost" onClick={onEnd}>保持条件，本次不安排</button>
      </div>
    </div>
  </div>;
}
