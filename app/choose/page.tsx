import { Suspense } from "react";
import { ChoosePage } from "@/src/features/choose-page";
export default function Page() { return <Suspense fallback={<div className="game-panel p-8">正在打开选择页…</div>}><ChoosePage/></Suspense>; }

