"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Ban, ChevronDown, Copy, Database, Eye, Plus, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { useApp } from "@/src/components/app-provider";
import { getRecommendations } from "@/src/lib/recommendation";
import { SEED_PLANS } from "@/src/lib/seed-plans";
import type { LeisurePlan, PlaceCategory } from "@/src/lib/types";
import { createId } from "@/src/lib/utils";

type AdminTab = "plans" | "cache" | "metrics";
type PlanGroupKey = "afterwork" | "weekend" | "custom";

function planGroupFor(plan: LeisurePlan): PlanGroupKey {
  if (plan.source === "admin") return "custom";
  if (plan.id.startsWith("afterwork_")) return "afterwork";
  if (plan.id.startsWith("weekend_")) return "weekend";
  return "custom";
}

export function AdminPage({ enabled, provider }: { enabled: boolean; provider: string }) {
  const app = useApp();
  const [tab, setTab] = useState<AdminTab>("plans");
  const [preview, setPreview] = useState("");
  const [expandedPlanGroup, setExpandedPlanGroup] = useState<PlanGroupKey | null>(null);
  const [expandedCacheKey, setExpandedCacheKey] = useState<string | null>(null);
  const [focusPlanId, setFocusPlanId] = useState<string | null>(null);
  const planNameRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const counts = useMemo(
    () => Object.fromEntries(
      ["decision_started", "strategy_detected", "recommendation_shown", "recommendation_rejected", "decision_completed", "arrangement_completed", "fallback_used", "error_shown"]
        .map((name) => [name, app.state.events.filter((item) => item.name === name).length]),
    ),
    [app.state.events],
  );

  const planGroups = useMemo(() => {
    const definitions: Array<{ id: PlanGroupKey; label: string; description: string }> = [
      { id: "afterwork", label: "工作日晚", description: "适合下班后 1–3 小时" },
      { id: "weekend", label: "周末半日", description: "适合周末半天安排" },
      { id: "custom", label: "自定义方案", description: "新建和复制的管理方案" },
    ];
    return definitions.map((definition) => ({
      ...definition,
      plans: app.state.genericPlans.filter((plan) => planGroupFor(plan) === definition.id),
    }));
  }, [app.state.genericPlans]);

  useEffect(() => {
    if (!focusPlanId || expandedPlanGroup !== "custom") return;
    const input = planNameRefs.current[focusPlanId];
    if (!input) return;
    input.focus();
    input.select();
    setFocusPlanId(null);
  }, [app.state.genericPlans, expandedPlanGroup, focusPlanId]);

  if (!enabled) {
    return <section className="mx-auto max-w-xl game-panel p-8 text-center"><Ban className="mx-auto text-[var(--coral)]"/><h1 className="section-title mt-3">管理页未启用</h1><p className="body-muted mt-2">生产环境需要显式设置 ENABLE_CHOICE_ADMIN=true。页面不会显示任何第三方密钥。</p></section>;
  }

  function addPlan() {
    const base = app.state.genericPlans[0] ?? SEED_PLANS[0];
    if (!base) return;
    const id = createId("admin-plan");
    app.addGenericPlan({ ...base, id, name: "新通用方案", source: "admin", active: false, weight: 1 });
    setExpandedPlanGroup("custom");
    setFocusPlanId(id);
  }

  function copyPlan(plan: LeisurePlan) {
    const id = createId("admin-plan");
    app.addGenericPlan({ ...plan, id, name: `${plan.name} 副本`, source: "admin" });
    setExpandedPlanGroup("custom");
    setFocusPlanId(id);
  }

  function runPreview(plan?: LeisurePlan) {
    const input = { timePreset: "two-three-hours" as const, mode: "direct" as const, mood: "decide" as const, city: app.state.profile.city || "上海", region: "", companion: "solo" as const, indoorOutdoor: "any" as const, desiredActivity: plan?.components[0] ?? "", freeText: "", parsed: { desiredTags: plan ? [plan.components[0]] : [], excludedTags: [], labels: [] } };
    const result = getRecommendations(input, app.state);
    setPreview(result.main?.plan.name ?? "当前条件无结果");
  }

  const panelMotionClass = app.state.settings.joyMotionEnabled ? "" : " admin-accordion-panel-static";

  return <section>
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="eyebrow">DEV & CONFIG</p><h1 className="page-title mt-2">Choice 管理</h1><p className="body-muted mt-2">地点模式：{provider}。这里只展示配置状态，不展示服务端密钥。</p></div>
      <span className="version-badge">仅单机管理</span>
    </div>

    <div className="tab-bar mt-6">
      {(["plans", "cache", "metrics"] as const).map((value) => <button type="button" className={tab === value ? "active" : ""} onClick={() => setTab(value)} key={value}>{value === "plans" ? <><Settings2/>通用方案</> : value === "cache" ? <><Database/>地点缓存</> : <><Eye/>测试概览</>}</button>)}
    </div>

    {tab === "plans" && <div className="mt-5">
      <div className="flex items-center justify-between gap-3"><p className="body-muted">停用后不再参与新推荐，历史快照不受影响。</p><button type="button" className="btn-primary shrink-0" onClick={addPlan}><Plus size={16}/>新建</button></div>
      {preview && <div className="change-banner mt-3">预览主推荐：{preview}</div>}
      <div className="mt-3 space-y-3">
        {planGroups.map((group) => {
          const expanded = expandedPlanGroup === group.id;
          const enabledCount = group.plans.filter((plan) => plan.active !== false).length;
          const panelId = `plan-group-${group.id}`;
          return <article className="admin-accordion" key={group.id}>
            <button type="button" className="admin-accordion-trigger" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpandedPlanGroup(expanded ? null : group.id)}>
              <span className="admin-accordion-heading"><b>{group.label}</b><small>{group.description}</small></span>
              <span className="admin-accordion-meta"><span>{group.plans.length} 条方案</span><span className="admin-status admin-status-on">{enabledCount} 启用</span><span className="admin-status admin-status-off">{group.plans.length - enabledCount} 停用</span><ChevronDown className={`admin-chevron${expanded ? " expanded" : ""}`} size={20}/></span>
            </button>
            {expanded && <div className={`admin-accordion-panel${panelMotionClass}`} id={panelId}>
              {group.plans.length ? <div className="space-y-2">
                {group.plans.map((plan) => <article className="admin-row" key={plan.id}>
                  <div className="min-w-0"><input ref={(node) => { planNameRefs.current[plan.id] = node; }} aria-label={`${plan.name} 名称`} className="admin-name" value={plan.name} onChange={(event) => app.updateGenericPlan(plan.id, { name: event.target.value })}/><p>{plan.components.join(" · ")} · {plan.category ?? "未分类"}</p></div>
                  <label>权重<input aria-label={`${plan.name} 权重`} type="number" min={0} max={10} value={plan.weight ?? 1} onChange={(event) => app.updateGenericPlan(plan.id, { weight: Number(event.target.value) })}/></label>
                  <label className="toggle-label"><input aria-label={`${plan.name} 启用`} type="checkbox" checked={plan.active !== false} onChange={(event) => app.updateGenericPlan(plan.id, { active: event.target.checked })}/>启用</label>
                  <button type="button" className="icon-button" aria-label={`预览 ${plan.name}`} title="预览" onClick={() => runPreview(plan)}><Eye/></button>
                  <button type="button" className="icon-button" aria-label={`复制 ${plan.name}`} title="复制" onClick={() => copyPlan(plan)}><Copy/></button>
                  <button type="button" className="icon-button danger" aria-label={`删除 ${plan.name}`} title="删除" onClick={() => app.deleteGenericPlan(plan.id)}><Trash2/></button>
                </article>)}
              </div> : <div className="admin-empty"><b>还没有自定义方案</b><p>点击页面上方“新建”，从一个可编辑的方案开始。</p></div>}
            </div>}
          </article>;
        })}
      </div>
    </div>}

    {tab === "cache" && <div className="mt-5">
      <div className="degrade-banner"><Database/><span><b>{app.state.placeCache.length} 条本地缓存</b><small>黑名单 {app.state.settings.placeBlacklist.length} 项 · 分类修正 {Object.keys(app.state.settings.placeCategoryCorrections).length} 项</small></span></div>
      {app.state.placeCache.length ? <div className="mt-3 space-y-3">
        {app.state.placeCache.map((entry, index) => {
          const expanded = expandedCacheKey === entry.key;
          const panelId = `cache-entry-${index}`;
          return <article className="admin-accordion" key={entry.key}>
            <div className="admin-cache-header">
              <button type="button" className="admin-cache-trigger" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpandedCacheKey(expanded ? null : entry.key)}>
                <span className="admin-accordion-heading"><b>{entry.queryLabel}</b><small>{new Date(entry.fetchedAt).toLocaleString("zh-CN")} · {entry.invalidated ? "已失效" : "有效"}</small></span>
                <span className="admin-accordion-meta"><span>{entry.places.length} 个地点</span><ChevronDown className={`admin-chevron${expanded ? " expanded" : ""}`} size={20}/></span>
              </button>
              <button type="button" className="btn-ghost admin-cache-action" onClick={() => app.invalidatePlaceCache(entry.key)}><RefreshCw size={15}/>{entry.invalidated ? "已失效" : "失效"}</button>
            </div>
            {expanded && <div className={`admin-accordion-panel${panelMotionClass}`} id={panelId}>
              {entry.places.length ? <div className="space-y-2">
                {entry.places.map((place) => <div className="cache-place" key={place.providerPlaceId}>
                  <span><b>{place.name}</b><small>{place.provider} · {place.category}</small></span>
                  <select aria-label={`${place.name} 分类`} value={place.category} onChange={(event) => app.correctPlaceCategory(place.providerPlaceId, event.target.value as PlaceCategory)}><option value="restaurant">餐饮</option><option value="cafe">咖啡茶饮</option><option value="cinema">电影</option><option value="park">公园散步</option><option value="museum">展览</option><option value="generic">其他</option></select>
                  <button type="button" className="icon-button danger" onClick={() => app.blacklistPlace(place.providerPlaceId)} aria-label={`将 ${place.name} 加入黑名单`} title="加入黑名单"><Ban/></button>
                </div>)}
              </div> : <div className="admin-empty"><b>这条缓存中没有可用地点</b><p>地点可能已全部加入黑名单。</p></div>}
            </div>}
          </article>;
        })}
      </div> : <div className="admin-empty mt-3"><b>还没有地点缓存</b><p>完成一次地点型推荐后，缓存会显示在这里。</p></div>}
    </div>}

    {tab === "metrics" && <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(counts).map(([name, value]) => <div className="metric-card" key={name}><b>{value}</b><span>{name}</span></div>)}</div>}
  </section>;
}
