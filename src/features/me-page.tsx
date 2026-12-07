"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Check, ChevronDown, Clock3, Download, ExternalLink, HeartHandshake, MapPin, Navigation, RotateCcw, Sparkles, Star, Trash2, Upload, X } from "lucide-react";
import { useApp } from "@/src/components/app-provider";
import { JoyContextBlock } from "@/src/components/joy-companion";
import { PixelButton, PixelChoiceTile, PixelDialog } from "@/src/components/pixel-ui";
import { CandidatesPage } from "./candidates-page";
import { PersonalizationRules } from "@/src/components/personalization-rules";
import { exportState } from "@/src/lib/storage";
import type { CancellationReason, ExperienceFeedback, PreferenceSignal, Schedule } from "@/src/lib/types";
import { PREFERENCE_SIGNAL_LABELS } from "@/src/lib/personalization";
import { feedbackIsEligible } from "@/src/lib/metrics";
import { filterSchedules } from "@/src/lib/schedule-state";

type Tab = "schedule" | "candidate" | "preference";
const TABS: Array<{ value: Tab; label: string; icon: typeof CalendarDays }> = [{ value: "schedule", label: "安排", icon: CalendarDays }, { value: "candidate", label: "候选", icon: Star }, { value: "preference", label: "偏好", icon: HeartHandshake }];
const LAST_TAB_KEY = "choice-ai:v0.6:last-me-tab";
const STATUS_LABELS = { pending: "待执行", due: "等你确认", completed: "已执行", cancelled: "已取消" } as const;

export function MePage() {
  const params = useSearchParams(), router = useRouter(), app = useApp();
  const requested = params.get("tab");
  const explicitTab: Tab | null = requested === "rapport" ? "preference" : requested === "schedule" || requested === "candidate" || requested === "preference" ? requested : null;
  const rememberedTab = useSyncExternalStore(() => () => undefined, () => { const value = window.localStorage.getItem(LAST_TAB_KEY); return value === "schedule" || value === "candidate" || value === "preference" ? value : "schedule"; }, () => "schedule" as Tab);
  const actionable = app.state.schedules.some((item) => item.status === "pending" || item.status === "due");
  const pendingPreference = app.state.preferences.some((item) => item.status === "pending");
  const tab: Tab = explicitTab ?? (actionable ? "schedule" : pendingPreference ? "preference" : rememberedTab);
  const legacyNotice = params.get("notice") === "joy-space-integrated";
  useEffect(() => { if (!app.hydrated) return; if (requested === "rapport" || (!requested && !legacyNotice)) router.replace(`/me?tab=${tab}`); }, [app.hydrated, legacyNotice, requested, router, tab]);
  function changeTab(next: Tab) { window.localStorage.setItem(LAST_TAB_KEY, next); router.replace(`/me?tab=${next}`); }
  return <section><div className="joy-page-hero"><div><p className="eyebrow">MY CHOICE</p><h1 className="page-title mt-2">我的生活选择</h1><p className="body-muted mt-2">只保存真正采用过的方案，以及你明确确认的长期设置。</p></div><JoyContextBlock state="idle" variant="inline"/></div>{legacyNotice && <div className="change-banner mt-4" role="status"><Check size={17}/>乔伊空间已整合进“我的”，原有数据仍保留在本机备份中。</div>}<nav className="tab-bar mt-6" aria-label="我的 Choice 分类">{TABS.map((item) => { const Icon = item.icon; return <button key={item.value} className={tab === item.value ? "active" : ""} onClick={() => changeTab(item.value)}><Icon size={17}/>{item.label}</button>; })}</nav>{tab === "schedule" ? <><FeedbackNudge/><Schedules/></> : tab === "candidate" ? <div className="mt-6"><CandidatesPage/></div> : <Preferences/>}</section>;
}

function FeedbackNudge() {
  const app = useApp(); const [selected, setSelected] = useState<Schedule | null>(null), [dismissed, setDismissed] = useState(false);
  const schedule = app.state.schedules.find((item) => item.status === "completed" && !app.state.feedback.some((feedback) => feedback.scheduleId === item.id));
  const pending = app.state.schedules.find((item) => item.status === "pending" || item.status === "due");
  const showPrompt = !dismissed && schedule && feedbackIsEligible(app.state);
  return <>{pending && <div className="change-banner mt-5"><CalendarDays size={18}/><span className="flex-1">最近安排时间</span><input aria-label="修改最近安排日期" type="date" className="rounded-lg border border-[var(--line)] bg-white px-3 py-2" value={/^\d{4}-\d{2}-\d{2}$/.test(pending.scheduledFor) ? pending.scheduledFor : new Date().toISOString().slice(0, 10)} onChange={(event) => app.updateScheduleTime(pending.id, event.target.value)}/></div>}{showPrompt && <div className="degrade-banner mt-3"><Sparkles/><span className="flex-1"><b>乔伊想问问：最近一次体验怎么样？</b><small>最多按当前节奏提示一次；可以直接暂不评价。</small></span><button className="btn-primary" onClick={() => { app.markFeedbackPrompted(); setSelected(schedule); }}>去评价</button><button className="icon-button" aria-label="本周期暂不评价" onClick={() => { app.markFeedbackPrompted(); setDismissed(true); }}><X/></button></div>}{selected && <FeedbackModal schedule={selected} close={() => setSelected(null)}/>}</>;
}

function Schedules() {
  const app = useApp(); const [filter, setFilter] = useState<"pending" | "due" | "recent" | "all">("pending"), [feedback, setFeedback] = useState<Schedule | null>(null), [cancel, setCancel] = useState<Schedule | null>(null);
  const list = filterSchedules(app.state.schedules, filter);
  return <div className="mt-6"><div className="flex gap-2 overflow-x-auto">{(["pending", "due", "recent", "all"] as const).map((value) => <button className={`pill-choice whitespace-nowrap ${filter === value ? "selected" : ""}`} key={value} onClick={() => setFilter(value)}>{value === "pending" ? "近期安排" : value === "due" ? "等我确认" : value === "recent" ? "最近完成" : "全部"}</button>)}</div>{list.length ? <div className="mt-4 grid gap-3 lg:grid-cols-2">{list.map((item) => {
    const place = item.placeSnapshot;
    const route = place?.travelTimeMin ? `约 ${place.travelTimeMin} 分钟` : place?.distanceM ? `约 ${Math.round(place.distanceM / 100) / 10} 公里` : "路程未知";
    const source = place?.provider === "amap" ? "高德地点服务" : place?.provider === "mock" ? "演示地点 · 非真实商户" : place?.provider === "personal" ? "个人候选" : "通用方案";
    return <article className="schedule-card" key={item.id}><div className="flex items-start justify-between gap-3"><div><span className={`status-label ${item.status}`}>{STATUS_LABELS[item.status]}</span><h2 className="section-title mt-2">{place?.name ?? item.planSnapshot.name}</h2><p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--muted)]"><MapPin size={14}/>{place?.address ?? (item.guideSnapshot ? "完整指引已保存" : "具体地点待确认")}</p></div><CalendarDays className="text-[var(--blue)]"/></div><div className="mt-4 grid grid-cols-2 gap-2 text-sm"><div className="mini-fact"><span>计划时间</span><b>{item.scheduledFor}</b></div><div className="mini-fact"><span>预计路程</span><b>{route}</b></div><div className="mini-fact"><span>地点来源</span><b>{source}</b></div><div className="mini-fact"><span>创建于</span><b>{new Date(item.createdAt).toLocaleDateString("zh-CN")}</b></div></div>{(place?.actionUrl || place?.sourceUrl) && <div className="mt-3 flex flex-wrap gap-2">{place.sourceUrl && <a className="btn-ghost" href={place.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={15}/>查看地点</a>}{place.actionUrl && <a className="btn-ghost" href={place.actionUrl} target="_blank" rel="noreferrer"><Navigation size={15}/>开始导航</a>}</div>}{item.guideSnapshot && <ScheduleGuide schedule={item}/>}<div className="mt-4 flex flex-wrap gap-2">{item.status === "pending" && <><button className="btn-primary" onClick={() => app.updateSchedule(item.id, "completed")}><Check size={16}/>我去了</button><button className="btn-ghost" onClick={() => app.updateSchedule(item.id, "due")}><Clock3 size={16}/>之后确认</button><button className="btn-ghost" onClick={() => setCancel(item)}>没执行</button></>}{item.status === "due" && <><button className="btn-primary" onClick={() => app.updateSchedule(item.id, "completed")}>确认已执行</button><button className="btn-ghost" onClick={() => setCancel(item)}>确认未执行</button></>}{item.status === "completed" && <><button className="btn-secondary" onClick={() => setFeedback(item)}><Sparkles size={16}/>体验反馈</button><button className="btn-ghost" onClick={() => app.addCommonChoice(item.id)}><Star size={16}/>加入常用选择</button><Link className="btn-ghost" href={`/choose?prefill=${item.choiceId}`}><RotateCcw size={16}/>再来一次</Link></>}{item.status === "cancelled" && <Link className="btn-ghost" href={`/choose?prefill=${item.choiceId}`}><RotateCcw size={16}/>换个时候再选</Link>}</div></article>;
  })}</div> : <Empty title="这里暂时没有安排" desc="采用一次推荐后，它会出现在这里。"/>}{feedback && <FeedbackModal schedule={feedback} close={() => setFeedback(null)}/>} {cancel && <CancelModal schedule={cancel} close={() => setCancel(null)}/>}</div>;
}

function ScheduleGuide({ schedule }: { schedule: Schedule }) {
  const [open, setOpen] = useState(false); const guide = schedule.guideSnapshot!;
  return <div className="mt-3 border-2 border-[var(--teal)] bg-[var(--cream)]"><button className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm font-extrabold" aria-expanded={open} onClick={() => setOpen(!open)}><span>执行指引 · {guide.steps.length} 个步骤</span><ChevronDown className={open ? "rotate-180" : ""} size={17}/></button>{open && <ol className="border-t-2 border-[var(--teal)] p-3">{guide.steps.map((step, index) => <li className="mb-4 last:mb-0" key={step.id}><p className="pixel-kicker">{String(index + 1).padStart(2, "0")} · {step.kind === "place" ? "PLACE" : "HOME"}</p><b className="mt-1 block">{step.title}</b><p className="mt-1 text-sm text-[var(--muted)]">{step.instruction}</p>{step.actions?.length ? <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{step.actions.map((action) => <li key={action}>{action}</li>)}</ol> : null}{step.place && <div className="mt-2 flex flex-wrap gap-2">{step.place.sourceUrl && <a className="btn-ghost" href={step.place.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={14}/>查看地点</a>}{step.place.actionUrl && <a className="btn-ghost" href={step.place.actionUrl} target="_blank" rel="noreferrer"><Navigation size={14}/>开始导航</a>}</div>}</li>)}</ol>}</div>;
}

function CancelModal({ schedule, close }: { schedule: Schedule; close(): void }) {
  const app = useApp();
  const [reason, setReason] = useState<CancellationReason>("plan_mismatch");
  return <PixelDialog labelledBy="cancel-schedule-title" hudTitle="EXECUTION CHECK" hudMeta="ONE REASON" className="max-w-md" onClose={close} actionsClassName="grid grid-cols-2 gap-2" actions={<><PixelButton onClick={close}>返回</PixelButton><PixelButton variant="primary" onClick={() => { app.updateSchedule(schedule.id, "cancelled", reason); close(); }}>确认未执行</PixelButton></>}>
    <div className="p-5 sm:p-6">
      <JoyContextBlock state="conflict" variant="status" size="sm" title="这次没有执行。" />
      <h2 id="cancel-schedule-title" className="section-title mt-4">这次为什么没执行？</h2>
      <p className="body-muted mt-1">只记录一个原因，方案问题和外部原因会分开处理。</p>
      <select aria-label="未执行原因" className="input-field mt-4" value={reason} onChange={(event) => setReason(event.target.value as CancellationReason)}><option value="plan_mismatch">方案本身不匹配</option><option value="overtime">临时加班或没时间</option><option value="companion_cancelled">同行人取消</option><option value="weather">天气原因</option><option value="other">其他外部原因</option></select>
    </div>
  </PixelDialog>;
}

function FeedbackModal({ schedule, close }: { schedule: Schedule; close(): void }) {
  const app = useApp();
  const [satisfaction, setSatisfaction] = useState<ExperienceFeedback["satisfaction"] | "">("");
  const [remember, setRemember] = useState(false), [signal, setSignal] = useState<PreferenceSignal | "">("");
  const [saved, setSaved] = useState(false), [error, setError] = useState("");
  const options: Array<[ExperienceFeedback["satisfaction"], string]> = [["satisfied", "很满意"], ["neutral", "还可以"], ["dissatisfied", "不太满意"], ["skip", "暂不评价"]];
  const save = () => {
    const outcome = app.addFeedback(schedule.id, satisfaction as ExperienceFeedback["satisfaction"], [], remember && signal ? { label: PREFERENCE_SIGNAL_LABELS[signal], signal, direction: "like", strength: 2, source: "feedback" } : null);
    if (outcome.ok) setSaved(true); else setError(outcome.error ?? "反馈暂时没能保存。");
  };
  return <PixelDialog labelledBy="experience-feedback-title" hudTitle="EXPERIENCE LOG" hudMeta={saved ? "SAVED" : "OPTIONAL"} className="max-w-lg" onClose={close} actionsClassName="grid grid-cols-2 gap-2" actions={saved ? <PixelButton variant="primary" className="col-span-2" onClick={close}>知道了</PixelButton> : <><PixelButton onClick={close}>暂不填写</PixelButton><PixelButton variant="primary" disabled={!satisfaction || (remember && !signal)} onClick={save}>保存反馈</PixelButton></>}>
    <div className="p-5 sm:p-6">
      <JoyContextBlock state={saved ? "confirm" : "input"} variant="status" size="sm" title={saved ? "反馈已保存。" : "这次体验怎么样？"} />
      {saved ? <div className="mt-4 text-center" role="status"><Check className="mx-auto text-[var(--green)]"/><h2 id="experience-feedback-title" className="section-title mt-3">反馈已保存</h2><p className="body-muted mt-2">收到。下次遇到类似情况，我会选得更准。</p></div> : <><h2 id="experience-feedback-title" className="section-title mt-4">这次体验怎么样？</h2><p className="body-muted mt-1">反馈默认不会变成长期偏好。</p><div className="mt-4 grid grid-cols-2 gap-2">{options.map(([value, label]) => <PixelChoiceTile className="text-center" selected={satisfaction === value} key={value} onClick={() => setSatisfaction(value)}>{label}</PixelChoiceTile>)}</div>{satisfaction && satisfaction !== "skip" && <label className="mt-4 flex gap-3 bg-[var(--navy-soft)] p-3 text-sm"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)}/><span><b>以后也可以这样推荐</b><small className="block text-[var(--muted)]">需要再明确选择一个可验证特征。</small></span></label>}{remember && <select className="input-field mt-3" value={signal} onChange={(event) => setSignal(event.target.value as PreferenceSignal)}><option value="">选择具体偏好</option>{Object.entries(PREFERENCE_SIGNAL_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>}{error && <p className="mt-3 text-sm text-[var(--coral)]" role="alert">{error}</p>}</>}
    </div>
  </PixelDialog>;
}

function Preferences() {
  const app = useApp();
  const [dataOpen, setDataOpen] = useState(false), [backupMessage, setBackupMessage] = useState("");
  const [dangerAction, setDangerAction] = useState<"history" | "all" | null>(null);
  const pending = app.state.preferences.filter((item) => item.status === "pending");
  function download() { const blob = new Blob([exportState(app.state)], { type: "application/json" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `choice-ai-backup-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(url); }
  async function upload(file: File | undefined) { if (!file) return; const outcome = app.importBackup(await file.text()); setBackupMessage(outcome.ok ? "备份已恢复。旧角色和历史字段已保留，但不会改变官方乔伊。" : outcome.error ?? "备份恢复失败。"); }
  return <><div className="mt-6">
    <div className="mb-4"><p className="eyebrow">JOY REMEMBERS</p><h2 className="section-title mt-2">乔伊已经记住的</h2><p className="body-muted mt-1">已确认规则会影响推荐；待确认信号不会提前生效。</p></div>
    <div className="grid gap-5 lg:grid-cols-[1fr_.8fr]"><div><PersonalizationRules/>{pending.length > 0 && <section className="game-panel mt-4 p-5"><p className="eyebrow">待确认</p><h2 className="section-title mt-2">待你确认的信号</h2><div className="mt-3 space-y-2">{pending.map((item) => <div className="pending-row" key={item.id}><span><b>{item.label}</b><small>{item.evidenceCount} 条有效证据 · {item.scenario}</small></span><div className="flex gap-2"><button className="btn-primary" onClick={() => app.confirmPreference(item.id)}>确认</button><button className="btn-ghost" onClick={() => app.removePreference(item.id)}>忽略</button></div></div>)}</div></section>}</div>
      <div className="space-y-4"><section className="game-panel p-5"><h2 className="section-title">信息呈现</h2><p className="body-muted mt-1">只调整信息密度与动效，官方乔伊形象保持固定。</p><fieldset className="mt-4"><legend className="field-label">表达密度</legend><div className="mt-2 grid grid-cols-2 gap-2"><button className={`option-card text-center ${app.state.settings.joyDensity === "standard" ? "selected" : ""}`} onClick={() => app.updateJoySettings({ joyDensity: "standard" })}>标准表达</button><button className={`option-card text-center ${app.state.settings.joyDensity === "concise" ? "selected" : ""}`} onClick={() => app.updateJoySettings({ joyDensity: "concise" })}>更简洁</button></div></fieldset><label className="mt-4 flex items-center justify-between text-sm font-bold"><span>允许轻微动画</span><input type="checkbox" checked={app.state.settings.joyMotionEnabled} onChange={(event) => app.updateJoySettings({ joyMotionEnabled: event.target.checked })}/></label></section>
        <section className="game-panel p-5"><button className="flex w-full items-center justify-between text-left" onClick={() => setDataOpen(!dataOpen)}><span><b>地点与数据</b><small className="block text-[var(--muted)]">位置、反馈、本地备份、恢复和清空</small></span><Download/></button>{dataOpen && <div className="mt-4 space-y-2 border-t border-[var(--line)] pt-4"><button className="btn-ghost w-full" onClick={download}><Download size={16}/>导出 JSON 备份</button><label className="btn-ghost w-full cursor-pointer"><Upload size={16}/>导入 JSON 备份<input className="sr-only" type="file" accept="application/json,.json" onChange={(event) => upload(event.target.files?.[0])}/></label>{backupMessage && <p className="bg-[var(--navy-soft)] p-3 text-sm" role="status">{backupMessage}</p>}<label className="flex items-center justify-between bg-[var(--navy-soft)] p-3 text-sm"><span>允许体验反馈提示</span><input type="checkbox" checked={app.state.profile.feedbackEnabled} onChange={(event) => app.updateProfile({ feedbackEnabled: event.target.checked })}/></label><button className="btn-ghost w-full" onClick={() => setDangerAction("history")}><Trash2 size={16}/>清空选择历史</button><button className="btn-danger w-full" onClick={() => setDangerAction("all")}><Trash2 size={16}/>清空全部数据</button></div>}</section></div>
    </div>
  </div>{dangerAction && <PixelDialog labelledBy="clear-data-title" hudTitle="LOCAL DATA" hudMeta="DANGER" className="max-w-md" onClose={() => setDangerAction(null)} actionsClassName="grid grid-cols-2 gap-2" actions={<><PixelButton onClick={() => setDangerAction(null)}>返回</PixelButton><PixelButton variant="danger" onClick={() => { const action = dangerAction; setDangerAction(null); if (action === "history") app.clearHistory(); else app.resetAll(); }}>{dangerAction === "history" ? "确认清空历史" : "确认清空全部"}</PixelButton></>}><div className="p-5 sm:p-6"><JoyContextBlock state="error" variant="status" size="sm" title="这是不可撤销的数据操作。"/><h2 id="clear-data-title" className="section-title mt-4">{dangerAction === "history" ? "清空选择历史？" : "清空全部本地数据？"}</h2><p className="body-muted mt-2">{dangerAction === "history" ? "决策、安排和反馈会被删除；候选与偏好继续保留。" : "Choice AI 的全部本地数据会被删除，并重新进入城市初始化。此操作无法撤销。"}</p></div></PixelDialog>}</>;
}
function Empty({ title, desc }: { title: string; desc: string }) { return <div className="game-panel mt-4 grid min-h-56 place-items-center p-7 text-center"><div><CalendarDays className="mx-auto text-[var(--blue)]"/><h2 className="section-title mt-3">{title}</h2><p className="body-muted mt-2">{desc}</p><Link href="/choose" className="btn-primary mt-4">开始一次选择</Link></div></div>; }
