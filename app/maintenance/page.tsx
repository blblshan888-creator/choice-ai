import Link from "next/link";
import { Wrench } from "lucide-react";
export default function MaintenancePage() { return <section className="mx-auto max-w-xl game-panel p-7 text-center sm:p-10"><Wrench className="mx-auto text-[var(--coral)]" size={34}/><p className="eyebrow mt-5">SYSTEM MAINTENANCE</p><h1 className="page-title mt-2">乔伊正在短暂维护</h1><p className="body-muted mt-3">试运行服务暂时不可用。你的浏览器本地数据不会因此被删除，请稍后再试。</p><div className="mt-6 flex justify-center gap-2"><Link className="btn-ghost" href="/support">查看支持</Link><Link className="btn-secondary" href="/privacy">隐私说明</Link></div></section>; }
