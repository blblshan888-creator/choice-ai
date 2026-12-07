import { AdminPage } from "@/src/features/admin-page";
import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export default function Page() { const enabled = process.env.APP_ENV !== "pilot" && (process.env.NODE_ENV !== "production" || process.env.ENABLE_CHOICE_ADMIN === "true"); if (!enabled) notFound(); const provider = process.env.CHOICE_PLACE_PROVIDER === "amap" && process.env.AMAP_WEB_SERVICE_KEY ? "高德真实模式" : "Mock 演示模式"; return <AdminPage enabled={enabled} provider={provider}/>; }
