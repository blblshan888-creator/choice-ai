"use client";
import { useState } from "react";
import { ArrowRight, MapPin, ShieldCheck } from "lucide-react";
import { useApp } from "./app-provider";
import { JoyContextBlock } from "./joy-companion";
import { PixelButton, PixelChoiceTile, PixelDialog } from "./pixel-ui";

const CITIES = ["上海", "北京", "深圳", "广州", "杭州", "成都"];

export function Onboarding() {
  const { state, hydrated, initialize } = useApp();
  const [city, setCity] = useState("");
  if (!hydrated || (state.profile.onboardingCompletedAt && state.profile.city.trim())) return null;
  return <PixelDialog labelledBy="onboarding-title" hudTitle="CHOICE AI // PLAYER SETUP" hudMeta="STEP 01" className="max-w-lg" backdropClassName="onboarding-backdrop">
    <div className="p-5 sm:p-7">
      <JoyContextBlock state="idle" variant="inline" size="lg" title="你好，我是乔伊。" description="先设置常驻城市，然后直接开始第一次选择。"/>
      <h1 id="onboarding-title" className="page-title mt-5">选择你的城市坐标</h1><p className="body-muted mt-2">只用于限定地点范围，不会自动读取精确位置。</p><div className="mt-5 grid grid-cols-3 gap-2">{CITIES.map((item) => <PixelChoiceTile className="min-h-12 text-center" selected={city === item} key={item} onClick={() => setCity(item)}>{item}</PixelChoiceTile>)}</div><label className="mt-4 block text-sm font-bold">其他城市<div className="relative mt-2"><MapPin size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"/><input className="input-field pl-10" value={CITIES.includes(city) ? "" : city} onChange={(e) => setCity(e.target.value)} placeholder="输入城市名称" maxLength={20}/></div></label>
    </div>
    <div className="pixel-dialog-actions"><PixelButton variant="primary" className="w-full" disabled={!city.trim()} onClick={() => initialize(city)}>开始选择 · 进入决策终端<ArrowRight size={16}/></PixelButton><p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-[var(--muted)]"><ShieldCheck size={14}/>数据只保存在当前浏览器</p></div>
  </PixelDialog>;
}
