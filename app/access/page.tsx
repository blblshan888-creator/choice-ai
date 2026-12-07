"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { JoyContextBlock } from "@/src/components/joy-companion";
import { PixelButton, PixelPanel } from "@/src/components/pixel-ui";

export default function AccessPage() { return <Suspense fallback={<section className="mx-auto max-w-xl py-12 text-center"><p className="body-muted">正在载入试运行入口…</p></section>}><AccessForm/></Suspense>; }

function AccessForm() {
  const params = useSearchParams();
  const [code, setCode] = useState(""), [accepted, setAccepted] = useState(false), [error, setError] = useState(""), [loading, setLoading] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setLoading(true);
    try {
      const response = await fetch("/api/pilot/access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, accepted }) });
      const data = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error || "暂时无法验证邀请码。");
      const requested = params.get("next") || "/choose";
      window.location.assign(requested.startsWith("/") && !requested.startsWith("//") ? requested : "/choose");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "暂时无法验证邀请码。"); setLoading(false); }
  }
  return <section className="mx-auto max-w-xl py-6 sm:py-12">
    <JoyContextBlock state="input" variant="status" title="欢迎参加 Choice AI v1.0 封闭试运行"/>
    <PixelPanel hudTitle="PILOT ACCESS" hudMeta="3 TESTERS" className="mt-5">
      <form className="p-5 sm:p-7" onSubmit={submit}>
        <p className="eyebrow">PRIVATE BETA</p><h1 className="page-title mt-2">输入你的独立邀请码</h1>
        <p className="body-muted mt-3">本轮只有三名测试用户。你的选择数据主要保存在当前浏览器，不会跨设备同步。</p>
        <label className="mt-6 block"><span className="mb-2 flex items-center gap-2 text-sm font-extrabold"><KeyRound size={17}/>邀请码</span><input className="input-field" autoComplete="one-time-code" maxLength={128} value={code} onChange={(event) => setCode(event.target.value)} placeholder="例如：JOY-XXXX-XXXX"/></label>
        <label className="radio-row mt-4 items-start"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)}/><span><b>我已阅读并同意试运行说明</b><small>包括<Link className="text-link" href="/terms">测试条款</Link>和<Link className="text-link" href="/privacy">隐私政策</Link>。</small></span></label>
        {error && <div className="degrade-banner mt-4" role="alert"><ShieldCheck size={18}/><span><b>暂时无法进入</b><small>{error}</small></span></div>}
        <PixelButton className="mt-5 w-full" variant="primary" type="submit" disabled={loading || !code.trim() || !accepted}>{loading ? "正在验证…" : "进入 Choice AI"}<Sparkles size={17}/></PixelButton>
        <p className="mt-4 text-center text-xs text-[var(--muted)]">遇到问题可前往<Link className="text-link" href="/support">试运行支持</Link>。</p>
      </form>
    </PixelPanel>
  </section>;
}
