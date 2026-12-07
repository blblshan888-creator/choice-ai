"use client";

import { useMemo, useState } from "react";
import { Bookmark, Check, ChevronDown, Edit3, MapPin, Plus, Sparkles, Trash2 } from "lucide-react";
import { localDecisionAssistant } from "@/src/lib/assistant";
import { candidateCanParticipate, candidateIsRecommendationReady } from "@/src/lib/recommendation";
import { filterPersonalCandidates } from "@/src/lib/candidate-state";
import type { CandidateDraft, CandidateStatus, Companion, Intensity, MobilityCost, Mood, PersonalCandidate } from "@/src/lib/types";
import { COMPANION_LABELS, MOOD_LABELS, formatDuration } from "@/src/lib/utils";
import { useApp } from "@/src/components/app-provider";
import { Onboarding } from "@/src/components/onboarding";
import { PixelButton, PixelChoiceTile, PixelDialog, PixelPanel } from "@/src/components/pixel-ui";

const STATUS_LABELS: Record<CandidateStatus, string> = { want: "想去", visited: "去过", excluded: "不考虑" };
const INTENSITY_LABELS: Record<Intensity, string> = { low: "低强度", medium: "中等强度", high: "高强度" };
const MOBILITY_LABELS: Record<MobilityCost, string> = { low: "低 · 附近即可", medium: "中 · 市内移动", high: "高 · 需要专程前往" };
const FILTERS: Array<CandidateStatus | "all"> = ["all", "want", "visited", "excluded"];
const MOODS: Mood[] = ["tired", "relax", "treat", "novel", "active", "decide"];
const COMPANIONS: Companion[] = ["solo", "partner", "friends", "colleagues", "family"];

type CandidateForm = CandidateDraft & { status: CandidateStatus };

function formIsValid(form: Pick<CandidateForm, "name" | "durationMin" | "durationMax">) {
  return form.name.trim() && (form.durationMin === null || form.durationMax === null || form.durationMax >= form.durationMin);
}

function normalizeCandidateForm(item: PersonalCandidate): PersonalCandidate {
  return {
    ...item,
    durationMin: item.durationMin ?? null,
    durationMax: item.durationMax ?? null,
    intensity: item.intensity ?? null,
    companions: item.companions ?? [],
    mobilityCost: item.mobilityCost ?? null,
    repeatable: item.repeatable === true,
    detailsConfirmedAt: item.detailsConfirmedAt ?? null,
  };
}

export function CandidatesPage() {
  const app = useApp();
  const [raw, setRaw] = useState("");
  const [draft, setDraft] = useState<CandidateForm | null>(null);
  const [filter, setFilter] = useState<CandidateStatus | "all">("all");
  const [typeFilter, setTypeFilter] = useState("all"), [regionFilter, setRegionFilter] = useState("all"), [sort, setSort] = useState<"recent" | "common" | "want">("recent");
  const [editing, setEditing] = useState<PersonalCandidate | null>(null);
  const [deleting, setDeleting] = useState<PersonalCandidate | null>(null);

  const types = useMemo(() => [...new Set(app.state.candidates.map((item) => item.type).filter(Boolean))].sort(), [app.state.candidates]);
  const regions = useMemo(() => [...new Set(app.state.candidates.map((item) => item.region).filter(Boolean))].sort(), [app.state.candidates]);
  const filtered = useMemo(() => filterPersonalCandidates(app.state.candidates, { status: filter, type: typeFilter, region: regionFilter, sort }), [app.state.candidates, filter, regionFilter, sort, typeFilter]);

  function parse() {
    if (!raw.trim()) return;
    setDraft({ ...localDecisionAssistant.structureCandidate(raw, app.state.profile), status: "want" });
  }

  function saveDraft() {
    if (!draft || !formIsValid(draft)) return;
    app.addCandidate(draft);
    setRaw("");
    setDraft(null);
  }

  return <>
    <Onboarding />
    <section className="mx-auto max-w-4xl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="eyebrow">你的真实供给</p><h1 className="page-title mt-3">我的候选</h1><p className="body-muted mt-3 max-w-2xl">把朋友推荐、收藏过的餐厅或想去的活动放进来。只有你确认过执行信息的候选，才会进入后续推荐。</p></div>
        <PixelPanel hudTitle="LOCAL POOL" hudMeta={String(app.state.candidates.length)} className="min-w-44"><div className="flex items-center gap-3 px-4 py-3"><span className="grid size-10 place-items-center border-2 border-[var(--forest)] bg-[var(--mint)] text-[var(--forest)]"><Bookmark size={19} /></span><div><p className="text-xl font-black">{app.state.candidates.length}</p><p className="text-xs text-[var(--muted)]">个真实候选</p></div></div></PixelPanel>
      </div>

      <PixelPanel hudTitle="CANDIDATE INPUT" hudMeta="LOCAL DATA" className="mt-7 overflow-hidden">
        <div className="grid gap-0 lg:grid-cols-[.75fr_1.25fr]">
          <div className="bg-[var(--forest)] p-6 text-[var(--cream)] sm:p-8">
            <span className="grid size-11 place-items-center border-2 border-white/50 bg-white/12"><Plus size={22} /></span>
            <h2 className="mt-5 font-display text-2xl font-semibold">添加一个候选</h2>
            <p className="mt-3 text-sm leading-6 text-white/72">先从原文提取已知信息，再由你确认时长、预算、强度和适用同行人。未知字段不会由系统偷偷补齐。</p>
            <div className="mt-6 flex flex-wrap gap-2">{["名称 / 类型", "城市 / 区域", "时长 / 预算", "强度 / 同行人"].map((item) => <span key={item} className="border border-white/45 bg-white/10 px-3 py-1.5 text-xs">{item}</span>)}</div>
          </div>
          <div className="p-5 sm:p-8">
            {!draft ? <>
              <label className="text-sm font-bold">名称或推荐文字<textarea value={raw} onChange={(event) => setRaw(event.target.value)} className="input-field mt-2 min-h-32 resize-none" placeholder="例如：朋友推荐的咖啡馆，在静安寺附近，人均 80，适合朋友聊天…" maxLength={500} /></label>
              <button type="button" className="btn-primary mt-4 w-full" disabled={!raw.trim()} onClick={parse}><Sparkles size={17} />帮我整理一下</button>
            </> : <CandidateDraftForm draft={draft} setDraft={setDraft} onCancel={() => setDraft(null)} onSave={saveDraft} />}
          </div>
        </div>
      </PixelPanel>

      <section className="mt-9">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><p className="eyebrow">Candidate pool</p><h2 className="section-title mt-2">已保存的选择</h2></div><div className="grid grid-cols-4 gap-2">{FILTERS.map((item) => <PixelChoiceTile key={item} selected={filter === item} onClick={() => setFilter(item)} className="min-h-10 whitespace-nowrap px-3 py-2 text-center text-xs">{item === "all" ? "全部" : STATUS_LABELS[item]}</PixelChoiceTile>)}</div></div><div className="mt-3 grid gap-2 sm:grid-cols-3"><label className="field-label">排序<select className="input-field mt-1" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="recent">近期适合</option><option value="common">常用优先</option><option value="want">想去优先</option></select></label><label className="field-label">类型<select className="input-field mt-1" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="all">全部类型</option>{types.map((type) => <option key={type} value={type}>{type}</option>)}</select></label><label className="field-label">区域<select className="input-field mt-1" value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}><option value="all">全部区域</option>{regions.map((region) => <option key={region} value={region}>{region}</option>)}</select></label></div>
        {filtered.length ? <div className="mt-4 grid gap-3 md:grid-cols-2">{filtered.map((item) => <CandidateCard key={item.id} item={item} onEdit={() => setEditing(normalizeCandidateForm(item))} onStatus={(status) => app.updateCandidate(item.id, { status, ...(status !== "visited" ? { repeatable: false } : {}) })} onDelete={() => setDeleting(item)} />)}</div>
          : <PixelPanel hudTitle="EMPTY POOL" hudMeta="0 ITEMS" className="mt-4 grid min-h-60 place-items-center p-8 text-center"><div><span className="mx-auto grid size-14 place-items-center border-2 border-[var(--forest)] bg-[var(--mint)] text-[var(--forest)]"><Bookmark size={24} /></span><h3 className="mt-4 font-display text-xl font-semibold">这里还没有候选</h3><p className="mt-2 text-sm text-[var(--muted)]">从一个真实想去的地方开始，不需要一次整理很多。</p></div></PixelPanel>}
      </section>
    </section>

    {editing && <EditCandidateModal item={editing} onClose={() => setEditing(null)} onSave={(patch) => { app.updateCandidate(editing.id, patch); setEditing(null); }} />}
    {deleting && <PixelDialog labelledBy="delete-candidate-title" hudTitle="CANDIDATE DATA" hudMeta="DELETE" className="max-w-md" onClose={() => setDeleting(null)} actionsClassName="grid grid-cols-2 gap-2" actions={<><PixelButton onClick={() => setDeleting(null)}>返回</PixelButton><PixelButton variant="danger" onClick={() => { app.deleteCandidate(deleting.id); setDeleting(null); }}>确认删除</PixelButton></>}><div className="p-5 sm:p-6"><p className="eyebrow">不可撤销</p><h2 id="delete-candidate-title" className="section-title mt-3">删除这个候选？</h2><p className="body-muted mt-2">“{deleting.name}”会从本机候选清单中删除，不会影响已经生成的历史安排。</p></div></PixelDialog>}
  </>;
}

function CandidateDraftForm({ draft, setDraft, onCancel, onSave }: { draft: CandidateForm; setDraft(value: CandidateForm): void; onCancel(): void; onSave(): void }) {
  const ready = candidateIsRecommendationReady({ ...draft, id: "draft", createdAt: "", updatedAt: "", detailsConfirmedAt: null });
  return <div>
    <div className="mb-4 flex items-center gap-2 text-sm font-bold text-[var(--forest)]"><Check size={17} />已提取，请确认真实信息</div>
    <CandidateFields form={draft} setForm={setDraft} />
    <div className={`mt-4 rounded-xl p-3 text-sm ${ready ? "bg-[var(--mint-light)] text-[var(--forest)]" : "bg-[var(--orange-soft)] text-[#6f4937]"}`}>{ready ? "信息完整，保存后可以参与推荐。" : "仍可保存，但补齐时长、预算、强度、移动成本和同行人后才会参与推荐。"}</div>
    <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" className="btn-ghost" onClick={onCancel}>返回原文</button><button type="button" className="btn-primary" onClick={onSave} disabled={!formIsValid(draft)}>确认保存</button></div>
  </div>;
}

function CandidateFields<T extends CandidateForm>({ form, setForm }: { form: T; setForm(value: T): void }) {
  const toggleCompanion = (value: Companion) => setForm({ ...form, companions: form.companions.includes(value) ? form.companions.filter((item) => item !== value) : [...form.companions, value] });
  const toggleMood = (value: Mood) => setForm({ ...form, moodTags: form.moodTags.includes(value) ? form.moodTags.filter((item) => item !== value) : [...form.moodTags, value] });
  return <div className="grid gap-3 sm:grid-cols-2">
    <MiniField label="名称"><input className="input-field" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></MiniField>
    <MiniField label="类型"><input className="input-field" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} /></MiniField>
    <MiniField label="城市"><input className="input-field" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></MiniField>
    <MiniField label="区域"><input className="input-field" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} placeholder="选填" /></MiniField>
    <MiniField label="预算上限 / 人"><input className="input-field" type="number" min={0} value={form.budgetMax ?? ""} onChange={(event) => setForm({ ...form, budgetMax: event.target.value ? Number(event.target.value) : null })} placeholder="需确认" /></MiniField>
    <MiniField label="状态"><select className="input-field" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as CandidateStatus, repeatable: event.target.value === "visited" ? form.repeatable : false })}>{Object.entries(STATUS_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></MiniField>
    <MiniField label="最短时长 / 分钟"><input className="input-field" type="number" min={15} value={form.durationMin ?? ""} onChange={(event) => setForm({ ...form, durationMin: event.target.value ? Number(event.target.value) : null })} placeholder="需确认" /></MiniField>
    <MiniField label="最长时长 / 分钟"><input className="input-field" type="number" min={15} value={form.durationMax ?? ""} onChange={(event) => setForm({ ...form, durationMax: event.target.value ? Number(event.target.value) : null })} placeholder="需确认" /></MiniField>
    <MiniField label="活动强度"><select className="input-field" value={form.intensity ?? ""} onChange={(event) => setForm({ ...form, intensity: event.target.value ? event.target.value as Intensity : null })}><option value="">需确认</option>{Object.entries(INTENSITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></MiniField>
    <MiniField label="移动成本"><select className="input-field" value={form.mobilityCost ?? ""} onChange={(event) => setForm({ ...form, mobilityCost: event.target.value ? event.target.value as MobilityCost : null })}><option value="">需确认</option>{Object.entries(MOBILITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></MiniField>
    <MiniField label="室内外"><select className="input-field" value={form.indoorOutdoor} onChange={(event) => setForm({ ...form, indoorOutdoor: event.target.value as "indoor" | "outdoor" | "mixed" })}><option value="indoor">室内</option><option value="outdoor">户外</option><option value="mixed">组合</option></select></MiniField>
    <div className="sm:col-span-2"><fieldset><legend className="text-xs font-bold text-[var(--muted)]">适合同行人（至少选择一项）</legend><div className="mt-2 flex flex-wrap gap-2">{COMPANIONS.map((value) => <button key={value} type="button" aria-pressed={form.companions.includes(value)} onClick={() => toggleCompanion(value)} className={`chip border ${form.companions.includes(value) ? "border-[var(--forest)] bg-[var(--mint)]" : "border-[var(--line)] bg-white/50 text-[var(--muted)]"}`}>{COMPANION_LABELS[value]}</button>)}</div></fieldset></div>
    <div className="sm:col-span-2"><fieldset><legend className="text-xs font-bold text-[var(--muted)]">适合状态</legend><div className="mt-2 flex flex-wrap gap-2">{MOODS.map((value) => <button key={value} type="button" aria-pressed={form.moodTags.includes(value)} onClick={() => toggleMood(value)} className={`chip border ${form.moodTags.includes(value) ? "border-[var(--forest)] bg-[var(--mint)]" : "border-[var(--line)] bg-white/50 text-[var(--muted)]"}`}>{MOOD_LABELS[value]}</button>)}</div></fieldset></div>
    {form.status === "visited" && <label className="sm:col-span-2 flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--line)] bg-white/45 p-3 text-sm"><input type="checkbox" className="mt-1 accent-[var(--forest)]" checked={form.repeatable} onChange={(event) => setForm({ ...form, repeatable: event.target.checked })} /><span><span className="font-bold">以后还愿意再去</span><span className="mt-1 block text-xs text-[var(--muted)]">只有勾选后，去过的候选才会再次进入推荐。</span></span></label>}
    <label className="sm:col-span-2 flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--peach)] bg-[var(--coral-soft)] p-3 text-sm"><input type="checkbox" className="mt-1 accent-[var(--coral-action)]" checked={form.isCommon === true} onChange={(event) => setForm({ ...form, isCommon: event.target.checked })}/><span><span className="font-bold">这是常用选择</span><span className="mt-1 block text-xs text-[var(--muted)]">常用是软标签，不改变“想去 / 去过 / 不考虑”状态。</span></span></label>
    <label className="sm:col-span-2 text-xs font-bold text-[var(--muted)]">原始备注<textarea className="input-field mt-1.5 min-h-24 resize-none" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
  </div>;
}

function CandidateCard({ item, onEdit, onStatus, onDelete }: { item: PersonalCandidate; onEdit(): void; onStatus(status: CandidateStatus): void; onDelete(): void }) {
  const ready = candidateIsRecommendationReady(item);
  const participates = candidateCanParticipate(item);
  const participationLabel = participates ? "参与推荐" : !ready ? "待补充推荐信息" : item.status === "visited" && !item.repeatable ? "去过 · 暂不重复" : "不参与推荐";
  return <article className="game-panel p-5">
    <div className="flex items-start justify-between gap-3"><div><div className="flex flex-wrap gap-1.5"><span className={`chip ${item.status === "excluded" ? "!bg-[#eee8e5] !text-[var(--danger)]" : item.status === "visited" ? "chip-orange" : ""}`}>{STATUS_LABELS[item.status]}</span><span className={`chip ${participates ? "" : "!bg-white/60 !text-[var(--muted)]"}`}>{participationLabel}</span></div><h3 className="mt-3 font-display text-xl font-semibold">{item.name}</h3><p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--muted)]"><MapPin size={13} />{[item.city, item.region].filter(Boolean).join(" · ") || "区域待补充"}</p></div><span className="chip bg-[var(--mint-light)]">{item.type}</span></div>
    {ready ? <div className="mt-4 flex flex-wrap gap-1.5"><span className="chip">≤ ¥{item.budgetMax} / 人</span><span className="chip">{formatDuration(item.durationMin!, item.durationMax!)}</span><span className="chip">{INTENSITY_LABELS[item.intensity!]}</span><span className="chip">{item.companions.map((value) => COMPANION_LABELS[value]).join("、")}</span></div> : <p className="mt-4 rounded-xl bg-[var(--orange-soft)] p-3 text-xs leading-5 text-[#6f4937]">编辑并补齐真实执行信息后，这条候选才会被推荐。</p>}
    <p className="mt-4 line-clamp-2 text-sm leading-6 text-[var(--muted)]">{item.notes || "没有备注"}</p>
    <div className="mt-4 flex items-center gap-2"><div className="relative flex-1"><select aria-label={`修改 ${item.name} 状态`} className="input-field appearance-none pr-9 text-sm" value={item.status} onChange={(event) => onStatus(event.target.value as CandidateStatus)}>{Object.entries(STATUS_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select><ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /></div><button type="button" className="btn-ghost !px-3" onClick={onEdit} aria-label={`编辑 ${item.name}`}><Edit3 size={16} /></button><button type="button" className="btn-danger !px-3" onClick={onDelete} aria-label={`删除 ${item.name}`}><Trash2 size={16} /></button></div>
  </article>;
}

function EditCandidateModal({ item, onClose, onSave }: { item: PersonalCandidate; onClose(): void; onSave(patch: Partial<PersonalCandidate>): void }) {
  const [form, setForm] = useState(item);
  const ready = candidateIsRecommendationReady(form);
  return <PixelDialog labelledBy="edit-candidate-title" hudTitle="CANDIDATE EDIT" hudMeta="LOCAL DATA" className="max-h-[calc(100vh-1.5rem)] max-w-2xl" onClose={onClose} actionsClassName="grid grid-cols-2 gap-2" actions={<><PixelButton onClick={onClose}>返回</PixelButton><PixelButton variant="primary" disabled={!formIsValid(form)} onClick={() => onSave(form)}>保存修改</PixelButton></>}><div className="candidate-edit-scroll max-h-[calc(100vh-10rem)] overflow-y-auto p-5 sm:p-7"><p className="eyebrow">编辑候选</p><h2 id="edit-candidate-title" className="section-title mt-2">{item.name}</h2><div className="mt-5"><CandidateFields form={form} setForm={(value) => setForm(value as PersonalCandidate)} /></div><p className={`mt-4 p-3 text-sm ${ready ? "bg-[var(--mint-light)] text-[var(--forest)]" : "bg-[var(--orange-soft)] text-[#6f4937]"}`}>{ready ? "信息完整，可以参与推荐。" : "信息尚不完整，保存后暂不参与推荐。"}</p></div></PixelDialog>;
}

function MiniField({ label, children }: { label: string; children: React.ReactNode }) { return <label className="text-xs font-bold text-[var(--muted)]">{label}<div className="mt-1.5">{children}</div></label>; }
