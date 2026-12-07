"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const NOTICE_KEY = "choice-ai:v0.6:joy-space-notice";

export default function Page() {
  const router = useRouter();
  useEffect(() => {
    const seen = window.sessionStorage.getItem(NOTICE_KEY);
    if (!seen) window.sessionStorage.setItem(NOTICE_KEY, "1");
    router.replace(seen ? "/me" : "/me?notice=joy-space-integrated");
  }, [router]);
  return <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--muted)]">正在返回“我的”…</main>;
}
