import { Suspense } from "react";
import { MePage } from "@/src/features/me-page";
export default function Page() { return <Suspense fallback={<div className="game-panel p-8">正在读取本地选择…</div>}><MePage/></Suspense>; }
