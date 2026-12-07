"use client";

import { Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import { useApp } from "./app-provider";
import {
  PREFERENCE_SIGNAL_LABELS,
  PREFERENCE_SIGNALS,
  QUICK_RESTRICTIONS,
  defaultRestrictionRule as defaultRule,
  restrictionScope as scopeForRule,
  restrictionDescription,
  parsePreferenceText,
  parseRestrictionText,
  type ParsedPreferenceDraft,
  type ParsedRestrictionDraft,
} from "@/src/lib/personalization";
import type { Preference, PreferenceDraft, PreferenceSignal, Restriction, RestrictionDraft, RestrictionRule } from "@/src/lib/types";

export function PersonalizationRules() {
  return <div className="space-y-4"><PreferenceRules/><RestrictionRules/></div>;
}

export function PreferenceRules() {
  const app = useApp();
  const [text, setText] = useState("");
  const [direction, setDirection] = useState<PreferenceDraft["direction"]>("like");
  const [pending, setPending] = useState<ParsedPreferenceDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const confirmedPreferences = app.state.preferences.filter((item) => item.status !== "pending");

  function startTextConfirmation() {
    if (!text.trim()) return;
    setPending(parsePreferenceText(text, direction));
    setEditingId(null);
  }

  function savePending() {
    if (!pending?.signal || !pending.label.trim()) return;
    const draft = pending as PreferenceDraft;
    if (editingId) app.updatePreference(editingId, draft);
    else app.addPreference(draft);
    setPending(null);
    setEditingId(null);
    setText("");
  }

  function edit(item: Preference) {
    setEditingId(item.id);
    setPending({ label: item.label, direction: item.direction, strength: item.strength, source: item.source === "feedback" ? "feedback" : "explicit", signal: item.signal });
  }

  return <section className="surface-flat p-5 sm:p-6">
    <p className="eyebrow">明确偏好</p>
    <h2 className="section-title mt-2">只有你确认的，才会影响排序</h2>
    <div className="mt-4 flex gap-2" role="group" aria-label="偏好方向">
      {(["like", "dislike"] as const).map((value) => <button key={value} type="button" className={`choice-button min-h-10 px-4 text-sm ${direction === value ? "choice-button-selected" : ""}`} onClick={() => setDirection(value)}>{value === "like" ? "喜欢" : "不喜欢"}</button>)}
    </div>
    <p className="mt-4 text-xs font-bold text-[var(--muted)]">快捷标签</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {PREFERENCE_SIGNALS.map((signal) => <button key={signal} type="button" className="chip" aria-label={`添加${PREFERENCE_SIGNAL_LABELS[signal]}${direction === "like" ? "喜欢" : "不喜欢"}偏好`} onClick={() => app.addPreference({ label: PREFERENCE_SIGNAL_LABELS[signal], direction, signal, strength: 2, source: "explicit" })}><Plus size={13} />{PREFERENCE_SIGNAL_LABELS[signal]}</button>)}
    </div>
    <div className="mt-4 flex gap-2">
      <input className="input-field" value={text} onChange={(event) => setText(event.target.value)} placeholder="例如：喜欢看展、想要安静一点" onKeyDown={(event) => { if (event.key === "Enter") startTextConfirmation(); }} />
      <button type="button" className="btn-primary !px-4" aria-label="解析偏好" onClick={startTextConfirmation}><Plus size={17} /></button>
    </div>
    {pending && <PreferenceConfirmation draft={pending} onChange={setPending} onCancel={() => { setPending(null); setEditingId(null); }} onSave={savePending} editing={Boolean(editingId)} />}
    <div className="mt-4 space-y-2">
      {confirmedPreferences.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-white/45 px-3 py-2.5 text-sm">
        <div><span className={`font-bold ${item.direction === "dislike" ? "text-[var(--danger)]" : "text-[var(--forest)]"}`}>{item.direction === "like" ? "喜欢" : "不喜欢"} · {item.label}</span><span className="mt-0.5 block text-xs text-[var(--muted)]">{item.signal ? `已确认：${PREFERENCE_SIGNAL_LABELS[item.signal]}` : "待确认：暂不影响推荐"}</span></div>
        <div className="flex gap-1"><button type="button" className="btn-ghost !min-h-9 !px-2" aria-label={`编辑偏好 ${item.label}`} onClick={() => edit(item)}><Pencil size={14} /></button><button type="button" className="btn-ghost !min-h-9 !px-2" aria-label={`删除偏好 ${item.label}`} onClick={() => app.removePreference(item.id)}><X size={14} /></button></div>
      </div>)}
      {!confirmedPreferences.length && <p className="text-sm text-[var(--muted)]">还没有已确认的长期偏好</p>}
    </div>
  </section>;
}

function PreferenceConfirmation({ draft, onChange, onCancel, onSave, editing }: { draft: ParsedPreferenceDraft; onChange(draft: ParsedPreferenceDraft): void; onCancel(): void; onSave(): void; editing: boolean }) {
  return <div className="mt-4 rounded-xl border border-[var(--forest)]/20 bg-[var(--mint-light)] p-4" aria-label="偏好结构化确认">
    <p className="text-sm font-bold">{editing ? "编辑偏好" : "确认系统理解"}</p>
    {!draft.signal && <p className="mt-1 text-xs text-[var(--danger)]">这句话无法可靠识别，请选择一个类型后再激活。</p>}
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      <input aria-label="偏好名称" className="input-field" value={draft.label} onChange={(event) => onChange({ ...draft, label: event.target.value })} />
      <select aria-label="喜欢或不喜欢" className="input-field" value={draft.direction} onChange={(event) => onChange({ ...draft, direction: event.target.value as PreferenceDraft["direction"] })}><option value="like">喜欢</option><option value="dislike">不喜欢</option></select>
      <select aria-label="偏好类型" className="input-field" value={draft.signal ?? ""} onChange={(event) => onChange({ ...draft, signal: event.target.value as PreferenceSignal })}><option value="">请选择类型</option>{PREFERENCE_SIGNALS.map((signal) => <option key={signal} value={signal}>{PREFERENCE_SIGNAL_LABELS[signal]}</option>)}</select>
    </div>
    <div className="mt-3 flex justify-end gap-2"><button type="button" className="btn-ghost !min-h-10" onClick={onCancel}>取消</button><button type="button" className="btn-primary !min-h-10" disabled={!draft.signal || !draft.label.trim()} onClick={onSave}>确认并启用</button></div>
  </div>;
}


export function RestrictionRules() {
  const app = useApp();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<ParsedRestrictionDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  function startTextConfirmation() {
    if (!text.trim()) return;
    setPending(parseRestrictionText(text));
    setEditingId(null);
  }

  function savePending() {
    if (!pending?.rule || !pending.label.trim()) return;
    const draft = pending as RestrictionDraft;
    if (editingId) app.updateRestriction(editingId, draft);
    else app.addRestriction(draft);
    setPending(null);
    setEditingId(null);
    setText("");
  }

  function edit(item: Restriction) {
    setEditingId(item.id);
    setPending({ label: item.label, scope: item.scope, rule: item.rule });
  }

  return <section className="surface-flat p-5 sm:p-6">
    <p className="eyebrow">明确限制</p>
    <h2 className="section-title mt-2">硬条件不会被高分抵消</h2>
    <p className="mt-4 text-xs font-bold text-[var(--muted)]">快捷规则</p>
    <div className="mt-2 flex flex-wrap gap-2">{QUICK_RESTRICTIONS.map((draft) => <button key={draft.label} type="button" className="chip !bg-[var(--orange-soft)] !text-[#743b25]" aria-label={`添加限制 ${draft.label}`} onClick={() => app.addRestriction(draft)}><Plus size={13} />{draft.label}</button>)}</div>
    <div className="mt-4 flex gap-2"><input className="input-field" value={text} onChange={(event) => setText(event.target.value)} placeholder="例如：不喝酒、不能长时间步行" onKeyDown={(event) => { if (event.key === "Enter") startTextConfirmation(); }} /><button type="button" className="btn-primary !px-4" aria-label="解析限制" onClick={startTextConfirmation}><Plus size={17} /></button></div>
    {pending && <RestrictionConfirmation draft={pending} onChange={setPending} onCancel={() => { setPending(null); setEditingId(null); }} onSave={savePending} editing={Boolean(editingId)} />}
    <div className="mt-4 space-y-2">{app.state.restrictions.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-white/45 px-3 py-2.5 text-sm"><div><span className="font-bold text-[#743b25]">{item.label}</span><span className="mt-0.5 block text-xs text-[var(--muted)]">{item.rule ? `已启用：${restrictionDescription(item.rule)}` : "待确认：暂不参与过滤"}</span></div><div className="flex gap-1"><button type="button" className="btn-ghost !min-h-9 !px-2" aria-label={`编辑限制 ${item.label}`} onClick={() => edit(item)}><Pencil size={14} /></button><button type="button" className="btn-ghost !min-h-9 !px-2" aria-label={`删除限制 ${item.label}`} onClick={() => app.removeRestriction(item.id)}><X size={14} /></button></div></div>)}{!app.state.restrictions.length && <p className="text-sm text-[var(--muted)]">还没有明确限制</p>}</div>
  </section>;
}

function RestrictionConfirmation({ draft, onChange, onCancel, onSave, editing }: { draft: ParsedRestrictionDraft; onChange(draft: ParsedRestrictionDraft): void; onCancel(): void; onSave(): void; editing: boolean }) {
  const kind = draft.rule?.kind ?? "";
  const invalid = !draft.rule || !draft.label.trim() || (draft.rule.kind === "exclude_tag" && !draft.rule.value.trim());
  function setRule(rule: RestrictionRule) { onChange({ ...draft, rule, scope: scopeForRule(rule) }); }
  return <div className="mt-4 rounded-xl border border-[var(--orange)]/30 bg-[var(--orange-soft)] p-4" aria-label="限制结构化确认"><p className="text-sm font-bold">{editing ? "编辑限制" : "确认系统理解"}</p>{!draft.rule && <p className="mt-1 text-xs text-[var(--danger)]">无法可靠识别，请选择具体规则后再激活。</p>}<div className="mt-3 grid gap-3 sm:grid-cols-2"><input aria-label="限制名称" className="input-field" value={draft.label} onChange={(event) => onChange({ ...draft, label: event.target.value })} /><select aria-label="限制类型" className="input-field" value={kind} onChange={(event) => setRule(defaultRule(event.target.value as RestrictionRule["kind"]))}><option value="">请选择规则</option><option value="exclude_tag">排除活动或饮食标签</option><option value="avoid_long_walk">避免长距离步行</option><option value="max_intensity">最大强度</option><option value="max_mobility">最大移动成本</option><option value="environment">必须室内或户外</option></select></div>{draft.rule?.kind === "exclude_tag" && <input aria-label="排除标签" className="input-field mt-3" value={draft.rule.value} placeholder="例如：酒、辣、唱歌" onChange={(event) => setRule({ kind: "exclude_tag", value: event.target.value })} />}{draft.rule?.kind === "max_intensity" && <select aria-label="最大强度" className="input-field mt-3" value={draft.rule.value} onChange={(event) => setRule({ kind: "max_intensity", value: event.target.value as "low" | "medium" | "high" })}><option value="low">低强度</option><option value="medium">中等强度</option><option value="high">高强度</option></select>}{draft.rule?.kind === "max_mobility" && <select aria-label="最大移动成本" className="input-field mt-3" value={draft.rule.value} onChange={(event) => setRule({ kind: "max_mobility", value: event.target.value as "low" | "medium" | "high" })}><option value="low">低移动</option><option value="medium">中移动</option><option value="high">高移动</option></select>}{draft.rule?.kind === "environment" && <select aria-label="必须环境" className="input-field mt-3" value={draft.rule.value} onChange={(event) => setRule({ kind: "environment", value: event.target.value as "indoor" | "outdoor" })}><option value="indoor">必须室内</option><option value="outdoor">必须户外</option></select>}<div className="mt-3 flex justify-end gap-2"><button type="button" className="btn-ghost !min-h-10" onClick={onCancel}>取消</button><button type="button" className="btn-primary !min-h-10" disabled={invalid} onClick={onSave}>确认并启用</button></div></div>;
}

