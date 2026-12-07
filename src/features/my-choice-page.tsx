"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Check, ChevronRight, Download, History, MapPin, Settings2, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { useApp } from "@/src/components/app-provider";
import { Onboarding } from "@/src/components/onboarding";
import { PreferenceRules, RestrictionRules } from "@/src/components/personalization-rules";
import { calculateMetrics, feedbackIsEligible } from "@/src/lib/metrics";
import { PREFERENCE_SIGNAL_LABELS, preferenceSuggestionsForPlan } from "@/src/lib/personalization";
import { exportState } from "@/src/lib/storage";
import type { Arrangement, CancellationReason, ExperienceFeedback, PreferenceDraft, PreferenceSignal } from "@/src/lib/types";
import { formatDuration, formatMoney } from "@/src/lib/utils";

type Tab = "arrangements" | "choices" | "personalization";
const TABS: Array<{ id: Tab; label: string; icon: typeof CalendarCheck }> = [
  { id: "arrangements", label: "近期安排", icon: CalendarCheck },
  { id: "choices", label: "我的选择", icon: History },
  { id: "personalization", label: "个性化", icon: Settings2 },
];

const CANCEL_REASONS: Array<[CancellationReason, string]> = [
  ["plan_mismatch", "方案不匹配"], ["overtime", "临时加班"], ["companion_cancelled", "同行人取消"], ["weather", "天气突变"], ["other", "其他原因"],
];

export function MyChoicePage() {
  const app = useApp();
  const [tab, setTab] = useState<Tab>("arrangements");
  const [cancelTarget, setCancelTarget] = useState<Arrangement | null>(null);
  const [feedbackTarget, setFeedbackTarget] = useState<Arrangement | null>(null);
  const metrics = useMemo(() => calculateMetrics(app.state), [app.state]);
  const feedbackEligible = feedbackIsEligible(app.state);
  const feedbackIds = new Set(app.state.feedback.map((item) => item.arrangementId));

  function downloadBackup() {
    const blob = new Blob([exportState(app.state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `choice-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return <>
    <Onboarding />
    <section className="mx-auto max-w-5xl">
      <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end">
        <div><p className="eyebrow">Your decision trail</p><h1 className="page-title mt-3">我的 Choice</h1><p className="body-muted mt-3 max-w-2xl">只保留你真正做出的选择，以及能帮助下一次推荐更准确的信息。</p></div>
        <div className="grid grid-cols-3 gap-2"><MetricMini value={`${metrics.completionRate}%`} label="决策完成" /><MetricMini value={`${metrics.medianDecisionMinutes}m`} label="中位耗时" /><MetricMini value={`${metrics.activeDays}`} label="活跃天数" /></div>
      </div>

      <div className="mt-7 flex overflow-x-auto rounded-2xl border border-[var(--line)] bg-white/45 p-1.5 sm:w-fit">{TABS.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`flex min-h-11 min-w-fit items-center gap-2 rounded-xl px-4 text-sm font-bold ${tab === item.id ? "bg-[var(--forest)] text-white shadow-sm" : "text-[var(--muted)]"}`}><Icon size={16} />{item.label}</button>; })}</div>

      {tab === "arrangements" && <div className="mt-6">
        {feedbackEligible && <FeedbackPrompt arrangements={app.state.arrangements.filter((item) => item.status === "completed" && !feedbackIds.has(item.id))} onFeedback={(item) => setFeedbackTarget(item)} onSkip={app.markFeedbackPrompted} />}
        <div className="grid gap-4 lg:grid-cols-[1.35fr_.65fr]">
          <div><div className="mb-3 flex items-end justify-between"><div><p className="eyebrow">Next up</p><h2 className="section-title mt-2">近期安排</h2></div><span className="text-xs text-[var(--muted)]">{app.state.arrangements.length} 条</span></div>
            {app.state.arrangements.length ? <div className="space-y-3">{[...app.state.arrangements].reverse().map((item) => <ArrangementCard key={item.id} item={item} feedbackAdded={feedbackIds.has(item.id)} onComplete={() => app.updateArrangement(item.id, "completed")} onCancel={() => setCancelTarget(item)} onFeedback={() => setFeedbackTarget(item)} onTime={(value) => app.updateArrangementTime(item.id, value)} onDelete={() => { if (window.confirm("删除这条安排及其反馈？")) app.deleteArrangement(item.id); }} />)}</div> : <EmptyState title="还没有近期安排" description="完成一次真实决策后，采用的方案会自动出现在这里。" />}
          </div>
          <aside><p className="eyebrow">Internal test</p><h2 className="section-title mt-2">验证进度</h2><div className="surface-flat mt-3 p-5"><Progress label="有效决策" value={metrics.validDecisions} target={12} suffix="次" /><Progress label="决策完成率" value={metrics.completionRate} target={70} suffix="%" /><Progress label="实际执行率" value={metrics.executionRate} target={60} suffix="%" /><Progress label="主动使用日期" value={metrics.activeDays} target={6} suffix="天" /><p className="mt-5 rounded-xl bg-[var(--mint-light)] p-3 text-xs leading-5 text-[var(--muted)]">建议连续使用 14–21 天。指标用来复盘推荐质量，不代表外部用户需求已经成立。</p></div></aside>
        </div>
      </div>}

      {tab === "choices" && <div className="mt-6"><div><p className="eyebrow">Decisions, not impressions</p><h2 className="section-title mt-2">真正做出的选择</h2><p className="mt-2 text-sm text-[var(--muted)]">这里不会展示所有浏览过的推荐。</p></div>{app.state.choices.length ? <div className="mt-4 grid gap-3 md:grid-cols-2">{[...app.state.choices].reverse().map((item) => <article key={item.id} className="surface-flat p-5"><div className="flex items-start justify-between gap-3"><div><span className="chip">{item.selectionType === "main" ? "主推荐" : item.selectionType === "alternative" ? "备选" : "调整后方案"}</span><h3 className="mt-3 font-display text-xl font-semibold">{item.plan.name}</h3></div><button type="button" className="btn-danger !min-h-10 !px-3" aria-label={`删除 ${item.plan.name} 选择记录`} onClick={() => { if (window.confirm("删除这条选择记录和关联安排？")) app.deleteChoice(item.id); }}><Trash2 size={15} /></button></div><div className="mt-4 flex flex-wrap gap-1.5">{item.inputSummary.map((label) => <span className="chip !bg-white" key={label}>{label}</span>)}</div><div className="mt-4 flex items-center justify-between text-xs text-[var(--muted)]"><span>{item.plan.source === "personal" ? "来自你的候选" : "通用方案"}</span><time>{new Date(item.selectedAt).toLocaleDateString("zh-CN")}</time></div></article>)}</div> : <EmptyState title="还没有选择记录" description="只有你明确采用的方案才会保存在这里。" />}</div>}

      {tab === "personalization" && <Personalization metrics={metrics} onDownload={downloadBackup} />}
    </section>

    {cancelTarget && <CancelModal onClose={() => setCancelTarget(null)} onConfirm={(reason) => { app.updateArrangement(cancelTarget.id, "cancelled", reason); setCancelTarget(null); }} />}
    {feedbackTarget && <FeedbackModal item={feedbackTarget} onClose={() => setFeedbackTarget(null)} onSave={(satisfaction, reasons, preference) => { app.addFeedback(feedbackTarget.id, satisfaction, reasons, preference); setFeedbackTarget(null); }} />}
  </>;
}

function ArrangementCard({ item, feedbackAdded, onComplete, onCancel, onFeedback, onTime, onDelete }: { item: Arrangement; feedbackAdded: boolean; onComplete(): void; onCancel(): void; onFeedback(): void; onTime(value: string): void; onDelete(): void }) {
  const status = item.status === "planned" ? "待执行" : item.status === "completed" ? "已完成" : "已取消";
  return <article className="surface-flat overflow-hidden"><div className="flex items-center justify-between border-b border-[var(--line)] bg-white/35 px-5 py-3"><span className={`chip ${item.status === "completed" ? "" : item.status === "cancelled" ? "!bg-[#eee8e5] !text-[var(--danger)]" : "chip-orange"}`}>{status}</span><button type="button" className="text-[var(--muted)] hover:text-[var(--danger)]" onClick={onDelete} aria-label={`删除 ${item.plan.name}`}><Trash2 size={15} /></button></div><div className="p-5"><h3 className="font-display text-2xl font-semibold">{item.plan.name}</h3><div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--muted)]"><span>{formatDuration(item.plan.durationMin, item.plan.durationMax)}</span><span>{formatMoney(item.plan.budgetMin, item.plan.budgetMax)}</span><span>{item.plan.source === "personal" ? "你的候选" : "通用方案"}</span></div><label className="mt-4 flex items-center gap-2 rounded-xl bg-[var(--mint-light)] px-3 py-2 text-xs font-bold text-[var(--forest)]"><CalendarCheck size={15} /><input aria-label={`${item.plan.name} 计划时间`} value={item.plannedFor} onChange={(event) => onTime(event.target.value)} className="min-w-0 flex-1 bg-transparent outline-none" /></label>{item.status === "planned" && <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" className="btn-primary" onClick={onComplete}><Check size={16} />标记完成</button><button type="button" className="btn-ghost" onClick={onCancel}>取消安排</button></div>}{item.status === "completed" && <button type="button" className={`mt-4 w-full ${feedbackAdded ? "btn-ghost opacity-60" : "btn-secondary"}`} onClick={onFeedback} disabled={feedbackAdded}>{feedbackAdded ? "已记录体验反馈" : "这次体验怎么样？"}</button>}{item.status === "cancelled" && <p className="mt-4 rounded-xl bg-[#eee8e5] p-3 text-xs text-[var(--muted)]">取消原因：{CANCEL_REASONS.find(([reason]) => reason === item.cancellationReason)?.[1] ?? "未记录"}</p>}</div></article>;
}

function FeedbackPrompt({ arrangements, onFeedback, onSkip }: { arrangements: Arrangement[]; onFeedback(item: Arrangement): void; onSkip(): void }) {
  const latest = arrangements.at(-1);
  if (!latest) return null;
  return <div className="mb-5 flex flex-col gap-4 rounded-2xl bg-[var(--forest)] p-5 text-[var(--cream)] sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-bold tracking-[.15em] text-white/65">LOW-FREQUENCY CHECK-IN</p><h2 className="mt-2 font-display text-xl font-semibold">近期的安排你觉得如何？</h2><p className="mt-1 text-sm text-white/72">{latest.plan.name}</p></div><div className="flex gap-2"><button type="button" className="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[var(--forest)]" onClick={() => onFeedback(latest)}>现在评价</button><button type="button" className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold" onClick={onSkip}>暂不评价</button></div></div>;
}

function Personalization({ metrics, onDownload }: { metrics: ReturnType<typeof calculateMetrics>; onDownload(): void }) {
  const app = useApp();
  return <div className="mt-6 grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
    <div className="space-y-5">
      <section className="surface-flat p-5 sm:p-6"><p className="eyebrow">基本信息</p><h2 className="section-title mt-2">默认设置</h2><div className="mt-5 grid gap-3 sm:grid-cols-2"><SmallField label="常驻城市"><input className="input-field" value={app.state.profile.city} onChange={(event) => app.updateProfile({ city: event.target.value })} /></SmallField><SmallField label="默认区域"><input className="input-field" value={app.state.profile.defaultRegion} onChange={(event) => app.updateProfile({ defaultRegion: event.target.value })} placeholder="如：静安寺" /></SmallField></div><label className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-[var(--mint-light)] p-3 text-sm font-semibold"><span><span className="block">低频体验反馈提醒</span><span className="mt-1 block text-xs font-normal text-[var(--muted)]">至少 2 次安排后，最多每 7 天一次</span></span><input type="checkbox" checked={app.state.profile.feedbackEnabled} onChange={(event) => app.updateProfile({ feedbackEnabled: event.target.checked })} className="size-5 accent-[var(--forest)]" /></label></section>
      <PreferenceRules />
      <RestrictionRules />
    </div>
    <aside className="space-y-5">
      <section className="surface overflow-hidden"><div className="bg-[var(--forest)] p-5 text-white"><ShieldCheck size={23} /><h2 className="mt-4 font-display text-xl font-semibold">本地数据控制</h2><p className="mt-2 text-xs leading-5 text-white/70">清理浏览器数据或更换设备会导致数据丢失。</p></div><div className="p-5"><button type="button" className="btn-ghost w-full" onClick={onDownload}><Download size={16} />导出 JSON 备份</button><button type="button" className="btn-danger mt-2 w-full" onClick={() => { if (window.confirm("确定清空 Choice AI 的全部本地数据？此操作不可撤销。")) app.resetAll(); }}><Trash2 size={16} />清空全部本地数据</button></div></section>
      <section className="surface-flat p-5"><p className="eyebrow">数据快照</p><div className="mt-4 space-y-3"><DataRow label="有效决策" value={`${metrics.validDecisions} 次`} /><DataRow label="完成率" value={`${metrics.completionRate}%`} /><DataRow label="中位耗时" value={`${metrics.medianDecisionMinutes} 分钟`} /><DataRow label="实际执行率" value={`${metrics.executionRate}%`} /><DataRow label="主动使用" value={`${metrics.activeDays} 天`} /></div></section>
      <div className="rounded-2xl border border-[var(--line)] bg-white/35 p-4 text-xs leading-5 text-[var(--muted)]"><MapPin size={16} className="mb-2 text-[var(--forest)]" />Choice AI 不读取 GPS，不保存家庭或公司精确地址，也不声称掌握实时营业、价格、距离、票务或天气。</div>
    </aside>
  </div>;
}

function CancelModal({ onClose, onConfirm }: { onClose(): void; onConfirm(reason: CancellationReason): void }) { const [reason, setReason] = useState<CancellationReason | null>(null); return <div className="fixed inset-0 z-50 grid place-items-end bg-[#1c2925]/45 p-3 backdrop-blur-sm sm:place-items-center" role="dialog" aria-modal="true" aria-labelledby="cancel-title"><div className="surface w-full max-w-md bg-[var(--paper-soft)] p-5 sm:p-7"><p className="eyebrow">取消安排</p><h2 id="cancel-title" className="section-title mt-2">发生了什么？</h2><p className="mt-2 text-sm text-[var(--muted)]">区分推荐问题和外部原因，才能正确判断实际执行率。</p><div className="mt-5 space-y-2">{CANCEL_REASONS.map(([value, label]) => <button key={value} type="button" onClick={() => setReason(value)} className={`choice-button min-h-12 w-full ${reason === value ? "choice-button-selected" : ""}`}>{label}</button>)}</div><div className="mt-5 grid grid-cols-2 gap-2"><button type="button" className="btn-ghost" onClick={onClose}>返回</button><button type="button" className="btn-primary" disabled={!reason} onClick={() => reason && onConfirm(reason)}>确认取消</button></div></div></div>; }

function FeedbackModal({ item, onClose, onSave }: { item: Arrangement; onClose(): void; onSave(satisfaction: ExperienceFeedback["satisfaction"], reasons: string[], preference?: PreferenceDraft | null): void }) {
  const [satisfaction, setSatisfaction] = useState<ExperienceFeedback["satisfaction"] | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [remember, setRemember] = useState(false);
  const [selectedSignal, setSelectedSignal] = useState<PreferenceSignal | null>(null);
  const options = ["太远", "太贵", "太累", "不够新鲜", "不适合同行人", "符合当时状态", "推荐很准"];
  const signals = preferenceSuggestionsForPlan(item.plan);
  const preference = remember && selectedSignal ? { label: PREFERENCE_SIGNAL_LABELS[selectedSignal], direction: "like" as const, strength: 2 as const, source: "feedback" as const, signal: selectedSignal } : null;
  return <div className="fixed inset-0 z-50 grid place-items-end bg-[#1c2925]/45 p-3 backdrop-blur-sm sm:place-items-center" role="dialog" aria-modal="true" aria-labelledby="feedback-title"><div className="surface w-full max-w-lg bg-[var(--paper-soft)] p-5 sm:p-7"><div className="flex items-start justify-between"><div><p className="eyebrow">体验反馈</p><h2 id="feedback-title" className="section-title mt-2">近期的安排你觉得如何？</h2><p className="mt-1 text-sm text-[var(--muted)]">{item.plan.name}</p></div><button type="button" className="btn-ghost !min-h-10 !px-3" onClick={onClose} aria-label="关闭"><X size={16} /></button></div><div className="mt-5 grid grid-cols-4 gap-2">{(["satisfied", "neutral", "dissatisfied", "skip"] as const).map((value) => <button key={value} type="button" onClick={() => setSatisfaction(value)} className={`choice-button min-h-14 px-2 text-center text-xs font-bold ${satisfaction === value ? "choice-button-selected" : ""}`}>{value === "satisfied" ? "满意" : value === "neutral" ? "一般" : value === "dissatisfied" ? "不满意" : "暂不评价"}</button>)}</div>{satisfaction && satisfaction !== "skip" && <><p className="mt-5 text-xs font-bold text-[var(--muted)]">原因（可多选）</p><div className="mt-2 flex flex-wrap gap-2">{options.map((option) => <button type="button" key={option} onClick={() => setReasons((current) => current.includes(option) ? current.filter((item) => item !== option) : [...current, option])} className={`chip ${reasons.includes(option) ? "!bg-[var(--forest)] !text-white" : ""}`}>{option}</button>)}</div><label className="mt-5 flex items-start gap-3 rounded-xl bg-[var(--mint-light)] p-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--forest)]" checked={remember} onChange={(event) => { setRemember(event.target.checked); if (!event.target.checked) setSelectedSignal(null); }} /><span><span className="font-bold">以后也可以这样推荐</span><span className="mt-1 block text-xs text-[var(--muted)]">需要从这次方案的可验证特征中明确选一项。</span></span></label>{remember && <div className="mt-3 rounded-xl border border-[var(--line)] p-3"><p className="text-xs font-bold text-[var(--muted)]">选择要记住的具体偏好</p><div className="mt-2 flex flex-wrap gap-2">{signals.map((signal) => <button key={signal} type="button" className={`chip ${selectedSignal === signal ? "!bg-[var(--forest)] !text-white" : ""}`} onClick={() => setSelectedSignal(signal)}>{PREFERENCE_SIGNAL_LABELS[signal]}</button>)}</div>{!selectedSignal && <p className="mt-2 text-xs text-[var(--danger)]">未选择时只保存本次反馈，不写入长期偏好。</p>}</div>}</>}<button type="button" className="btn-primary mt-5 w-full" disabled={!satisfaction} onClick={() => satisfaction && onSave(satisfaction, reasons, preference)}>保存反馈</button></div></div>;
}

function MetricMini({ value, label }: { value: string; label: string }) { return <div className="surface-flat min-w-20 px-3 py-2.5 text-center"><p className="font-display text-xl font-semibold text-[var(--forest)]">{value}</p><p className="mt-1 text-[10px] text-[var(--muted)]">{label}</p></div>; }
function Progress({ label, value, target, suffix }: { label: string; value: number; target: number; suffix: string }) { const progress = Math.min(100, (value / target) * 100); return <div className="mb-4 last:mb-0"><div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-bold">{label}</span><span className="text-[var(--muted)]">{value}{suffix} / {target}{suffix}</span></div><div className="h-2 overflow-hidden rounded-full bg-[var(--line)]"><div className="h-full rounded-full bg-[var(--forest)]" style={{ width: `${progress}%` }} /></div></div>; }
function EmptyState({ title, description }: { title: string; description: string }) { return <div className="surface-flat mt-4 grid min-h-56 place-items-center p-8 text-center"><div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--mint)] text-[var(--forest)]"><Sparkles size={23} /></span><h3 className="mt-4 font-display text-xl font-semibold">{title}</h3><p className="mt-2 text-sm text-[var(--muted)]">{description}</p><Link href="/" className="btn-primary mt-5">发起一次选择 <ChevronRight size={16} /></Link></div></div>; }
function SmallField({ label, children }: { label: string; children: React.ReactNode }) { return <label className="text-xs font-bold text-[var(--muted)]">{label}<div className="mt-1.5">{children}</div></label>; }
function DataRow({ label, value }: { label: string; value: string }) { return <div className="flex items-center justify-between border-b border-[var(--line)] pb-3 text-sm last:border-0 last:pb-0"><span className="text-[var(--muted)]">{label}</span><span className="font-bold">{value}</span></div>; }
