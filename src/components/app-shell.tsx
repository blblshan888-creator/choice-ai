"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { JoyAvatar } from "./joy-companion";

const MAIN = [{ href: "/choose", label: "现在选", icon: Sparkles }, { href: "/me", label: "我的", icon: CalendarDays }];
const PUBLIC = ["/access", "/privacy", "/terms", "/support", "/maintenance"];
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return <div className="admin-background min-h-screen"><header className="app-header"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6"><Link href="/admin" className="brand-link flex items-center gap-2.5"><span className="admin-mark" aria-hidden="true">C</span><span><b className="block text-[15px] leading-none">Choice AI 管理后台</b><small className="mt-1 block text-[10px] tracking-[.12em] text-[var(--muted)]">独立内部工具</small></span></Link><span className="version-badge">v1.0 PILOT</span></div></header><main className="mx-auto w-full max-w-7xl px-4 pb-12 pt-5 sm:px-6 sm:pt-8">{children}</main></div>;
  const publicPage = PUBLIC.some((item) => pathname === item || pathname.startsWith(`${item}/`));
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  return <div className="app-background min-h-screen">
    <div className="pixel-skyline" aria-hidden="true"/>
    <header className="app-header pixel-hud"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
      <Link href="/choose" className="brand-link flex items-center gap-2.5" aria-label="Choice AI 首页">
        <span className="brand-avatar"><JoyAvatar state="idle" variant="inline" size="xs" decorative/></span>
        <span><b className="block text-[15px] leading-none">CHOICE AI</b><small className="mt-1 block text-[10px] tracking-[.12em] text-[var(--muted)]">乔伊决策终端</small></span>
      </Link>
      <nav className="hidden items-center gap-2 md:flex" aria-label="主导航">{MAIN.map((item, index) => <Link className={`nav-pill ${active(item.href) ? "nav-pill-active" : ""}`} href={item.href} key={item.href}><span className="nav-slot">0{index + 1}</span>{item.label}</Link>)}</nav>
      <span className="version-badge">v1.0 PILOT</span>
    </div></header>
    <main className={`relative mx-auto w-full max-w-7xl px-4 pt-5 sm:px-6 sm:pt-8 ${publicPage ? "pb-12" : "pb-44 md:pb-12"}`}>{children}</main>
    {publicPage ? <footer className="pilot-footer"><Link href="/privacy">隐私</Link><Link href="/terms">条款</Link><Link href="/support">支持</Link></footer> : <nav className="mobile-nav" aria-label="主导航">{MAIN.map((item, index) => { const Icon = item.icon; return <Link href={item.href} key={item.href} className={active(item.href) ? "active" : ""}><span className="mobile-command"><small>0{index + 1}</small><Icon size={20}/></span><span>{item.label}</span></Link>; })}</nav>}
  </div>;
}
