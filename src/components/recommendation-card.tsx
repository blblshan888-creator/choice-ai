"use client";

import { ArrowRight, BookmarkCheck, ChevronDown, ChevronUp, Clock3, Coins, Gauge, MapPin } from "lucide-react";
import { useState } from "react";
import type { RecommendationItem } from "@/src/lib/types";
import { formatDuration, formatMoney } from "@/src/lib/utils";

const INTENSITY_LABEL = { low: "低强度", medium: "中等强度", high: "高强度" };

export function RecommendationCard({ item, primary = false, onChoose, onReject, adjusted = false, rejectLabel = "不太合适" }: { item: RecommendationItem; primary?: boolean; onChoose(): void; onReject?: () => void; adjusted?: boolean; rejectLabel?: string }) {
  return (
    <article className={`${primary ? "surface overflow-hidden" : "surface-flat"}`}>
      {primary && <div className="flex items-center justify-between bg-[var(--forest)] px-5 py-3 text-[var(--cream)] sm:px-7"><span className="text-xs font-bold tracking-[.16em]">{adjusted ? "调整后的推荐" : "今晚最推荐"}</span><span className="text-xs opacity-75">关键条件已核对</span></div>}
      <div className={primary ? "p-5 sm:p-7" : "p-4 sm:p-5"}>
        <div className="flex items-start justify-between gap-4">
          <div>
            {!primary && item.differenceLabel && <span className="chip chip-orange mb-2">{item.differenceLabel}</span>}
            <h2 className={`${primary ? "text-2xl sm:text-3xl" : "text-lg"} font-display font-semibold leading-tight`}>{item.plan.name}</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{item.plan.description}</p>
          </div>
          <span className="shrink-0 rounded-full bg-[var(--mint)] p-2 text-[var(--forest)]">{item.plan.source === "personal" ? <BookmarkCheck size={18} /> : <ArrowRight size={18} />}</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Info icon={Clock3} label="预计时间" value={formatDuration(item.plan.durationMin, item.plan.durationMax)} />
          <Info icon={Coins} label="预计预算" value={item.plan.budgetKind === "ceiling" ? `≤ ¥${item.plan.budgetMax} / 人` : formatMoney(item.plan.budgetMin, item.plan.budgetMax)} />
          <Info icon={Gauge} label="活动强度" value={INTENSITY_LABEL[item.plan.intensity]} />
          <Info icon={MapPin} label="方案来源" value={item.sourceLabel} />
        </div>
        {primary && <div className="mt-5 rounded-2xl bg-[var(--mint-light)] p-4">
          <p className="text-xs font-extrabold tracking-[.13em] text-[var(--forest)]">为什么是它</p>
          <ul className="mt-2 space-y-2 text-sm leading-6">{item.reasons.map((reason) => <li key={reason} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-[var(--orange)]" />{reason}</li>)}</ul>
        </div>}
        <div className={`mt-5 flex ${primary ? "flex-col sm:flex-row" : ""} gap-2`}>
          <button type="button" className="btn-primary flex-1" onClick={onChoose}>就选这个 <ArrowRight size={17} /></button>
          {primary && onReject && <button type="button" className="btn-ghost flex-1" onClick={onReject}>{rejectLabel}</button>}
        </div>
      </div>
    </article>
  );
}

function Info({ icon: Icon, label, value }: { icon: typeof Clock3; label: string; value: string }) {
  return <div className="rounded-xl border border-[var(--line)] bg-white/45 p-3"><Icon size={15} className="text-[var(--orange)]" /><p className="mt-2 text-[10px] font-semibold text-[var(--muted)]">{label}</p><p className="mt-0.5 text-xs font-bold leading-5">{value}</p></div>;
}

export function CollapsibleAlternatives({ items, onChoose }: { items: RecommendationItem[]; onChoose(item: RecommendationItem): void }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return <div className="mt-4">
    <button type="button" onClick={() => setOpen((value) => !value)} className="btn-ghost w-full">{open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}{open ? "收起备选" : `看看 ${items.length} 个备选`}</button>
    {open && <div className="mt-3 grid gap-3 sm:grid-cols-2">{items.map((item) => <RecommendationCard key={item.plan.id} item={item} onChoose={() => onChoose(item)} />)}</div>}
  </div>;
}
