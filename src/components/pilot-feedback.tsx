"use client";
import { useState } from "react";
import { MessageSquareText, Send } from "lucide-react";
import type { PilotFeedback } from "@/src/lib/types";
import { PixelButton } from "./pixel-ui";

const RATINGS: Array<{ value: PilotFeedback["rating"]; label: string }> = [{ value: "satisfied", label: "满意" }, { value: "neutral", label: "一般" }, { value: "dissatisfied", label: "不满意" }];
const CATEGORIES: Array<{ value: PilotFeedback["categories"][number]; label: string }> = [{ value: "place", label: "地点" }, { value: "distance", label: "路程" }, { value: "budget", label: "预算" }, { value: "reason", label: "理由" }, { value: "interaction", label: "操作" }, { value: "error", label: "故障" }, { value: "other", label: "其他" }];

export function PilotFeedbackCard({ sessionId }: { sessionId: string }) {
  const [rating, setRating] = useState<PilotFeedback["rating"] | null>(null), [categories, setCategories] = useState<PilotFeedback["categories"]>([]), [comment, setComment] = useState(""), [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  function toggle(value: PilotFeedback["categories"][number]) { setCategories((current) => current.includes(value) ? current.filter((item) => item !== value) : current.length < 5 ? [...current, value] : current); }
  async function submit() {
    if (!rating) return; setStatus("sending");
    try {
      const response = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, rating, categories, comment: comment.trim() || undefined, createdAt: new Date().toISOString() }) });
      if (!response.ok) throw new Error(); setStatus("sent");
    } catch { setStatus("error"); }
  }
  if (status === "sent") return <section className="pilot-feedback mt-5" aria-live="polite"><MessageSquareText/><span><b>反馈已收到</b><small>谢谢你帮助乔伊完成这轮三人试运行。</small></span></section>;
  return <section className="pilot-feedback mt-5"><div className="flex items-center gap-2"><MessageSquareText size={19}/><b>这次推荐对你有帮助吗？</b></div><div className="mt-3 flex flex-wrap gap-2">{RATINGS.map((item) => <button type="button" className={`pill-choice ${rating === item.value ? "selected" : ""}`} aria-pressed={rating === item.value} onClick={() => setRating(item.value)} key={item.value}>{item.label}</button>)}</div>{rating && <><p className="mt-4 text-xs font-extrabold text-[var(--muted)]">主要是哪方面？可多选</p><div className="mt-2 flex flex-wrap gap-2">{CATEGORIES.map((item) => <button type="button" className={`pill-choice ${categories.includes(item.value) ? "selected" : ""}`} aria-pressed={categories.includes(item.value)} onClick={() => toggle(item.value)} key={item.value}>{item.label}</button>)}</div><textarea className="input-field mt-3 min-h-20 resize-none" maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="可选：告诉我们哪里需要改进。请不要填写身份证、银行卡或精确住址。"/><div className="mt-3 flex items-center justify-between gap-3"><small className="text-[var(--muted)]">{comment.length} / 500</small><PixelButton variant="secondary" disabled={status === "sending"} onClick={submit}>{status === "sending" ? "正在提交…" : "提交反馈"}<Send size={15}/></PixelButton></div>{status === "error" && <p className="mt-2 text-sm font-bold text-[var(--coral)]" role="alert">反馈暂时未提交，请稍后重试。</p>}</>}</section>;
}
