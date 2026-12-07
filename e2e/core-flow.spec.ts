import { expect, test, type Page } from "@playwright/test";

async function onboard(page: Page) {
  await page.goto("/choose");
  await page.getByRole("button", { name: "上海", exact: true }).click();
  await page.getByRole("button", { name: /开始选择/ }).click();
  await expect(page.getByRole("heading", { name: "这次想怎么选？" })).toBeVisible();
  await page.getByRole("button", { name: "2–3 小时" }).click();
}

async function submitByCity(page: Page) {
  await page.getByRole("button", { name: "让乔伊帮我选" }).click();
  await expect(page.getByRole("heading", { name: "这次从哪里出发？" })).toBeVisible();
  await page.getByRole("button", { name: /仅按上海搜索/ }).click();
  await expect(page.getByRole("heading", { name: "确认本次决策条件" })).toBeVisible();
  await page.getByRole("button", { name: "确认条件，开始搜索" }).click();
}

async function choosePlaceActivity(page: Page, activity = "咖啡") {
  await page.getByRole("button", { name: "地点、同行人与更多条件" }).click();
  await page.getByLabel("想做的活动").fill(activity);
}

async function openSeedResult(page: Page, planId: string, overrides: Record<string, unknown> = {}) {
  const sessionId = await page.evaluate(({ id, patch }) => {
    const key = "choice-ai:v0.5:state";
    const state = JSON.parse(localStorage.getItem(key) ?? "{}");
    const plan = state.genericPlans.find((item: { id: string }) => item.id === id);
    const sessionId = `e2e-${id}-${Date.now()}`;
    const input = { timePreset: id.startsWith("weekend") ? "weekend-half-day" : "two-three-hours", mode: "direct", mood: "treat", city: "上海", region: "静安寺", companion: "partner", budgetMax: 300, indoorOutdoor: "any", desiredActivity: "", freeText: "", parsed: { desiredTags: [], excludedTags: [], labels: [] }, locationScope: "current", locationLabel: "静安寺", origin: { lng: 121.4458, lat: 31.2232 }, transportMode: "walk", maxTravelMinutes: 30, ...patch };
    const result = { main: { plan, score: 90, reasons: ["符合本次时间与同行条件"], sourceLabel: "待生成指引" }, alternatives: [], conflicts: [], relaxSuggestions: [], source: "generic" };
    state.sessions.push({ id: sessionId, input, mode: "direct", phase: "result", startedAt: new Date().toISOString(), recommendationShownAt: new Date().toISOString(), completedAt: null, endedAt: null, outcome: null, adjustmentCount: 0, relaxationCount: 0, rejectionReason: null, valid: true, result });
    localStorage.setItem(key, JSON.stringify(state));
    return sessionId;
  }, { id: planId, patch: overrides });
  await page.goto(`/choose/result/${sessionId}`);
  await expect(page.getByRole("heading", { name: "今晚就这样" })).toBeVisible();
}

test("official Joy ignores legacy appearance fields", async ({ page }) => {
  await onboard(page);
  await page.evaluate(() => { const key = "choice-ai:v0.5:state"; const state = JSON.parse(localStorage.getItem(key) ?? "{}"); state.joyProfile = { ...state.joyProfile, nickname: "旧昵称", color: "violet", accessory: "scarf" }; localStorage.setItem(key, JSON.stringify(state)); });
  await page.reload();
  const joy = page.locator('[data-joy-name="乔伊"][data-joy-color="coral"]:not([aria-hidden="true"])');
  await expect(joy).toBeVisible();
  await expect(page.locator('[data-joy-color="violet"]')).toHaveCount(0);
});

test("v1.0 pilot uses the restrained Pixel Joy shell and a neutral admin in development", async ({ page }) => {
  await onboard(page);
  await page.reload();
  await expect(page.getByText("正在恢复本机的选择条件…", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "这次想怎么选？" })).toBeVisible();
  await expect(page.getByTestId("joy-frame")).toHaveCount(0);
  await expect(page.locator('.brand-link [data-joy-name="乔伊"][data-joy-color="coral"]')).toBeVisible();
  await expect(page.locator('[data-joy-style="official-pixel"]').first()).toBeVisible();

  const primaryButton = page.getByRole("button", { name: "让乔伊帮我选" });
  await expect(primaryButton).toHaveClass(/btn-primary/);
  const userTheme = await page.locator(".app-background").evaluate((element) => { const style = getComputedStyle(element); return { action: style.getPropertyValue("--coral-action").trim().toLowerCase(), actionHover: style.getPropertyValue("--action-primary-hover").trim().toLowerCase(), canvas: style.getPropertyValue("--canvas-base").trim().toLowerCase(), backgroundColor: style.backgroundColor, backgroundImage: style.backgroundImage }; });
  expect(userTheme.action).toBe("#c94732");
  expect(userTheme.actionHover).toBe("#aa392a");
  expect(userTheme.canvas).toBe("#fff9f1");
  expect(userTheme.backgroundColor).toBe("rgb(255, 249, 241)");
  expect(userTheme.backgroundImage).toContain("rgba(44, 197, 179");
  expect(userTheme.backgroundImage).toContain("rgba(255, 107, 74");
  expect(await primaryButton.evaluate((element) => getComputedStyle(element).getPropertyValue("--coral-action").trim().toLowerCase())).toBe("#c94732");
  await expect(page.getByText("v1.0 PILOT")).toBeVisible();
  expect(await page.locator("html").evaluate((element) => getComputedStyle(element).touchAction)).toBe("manipulation");
  const isMobile = (page.viewportSize()?.width ?? 0) <= 768;
  if (isMobile) expect(await page.locator(".sticky-action").evaluate((element) => getComputedStyle(element).position)).toBe("fixed");
  await expect(page.getByRole("button", { name: /这次全交给你/ })).toHaveCount(0);
  await expect(page.getByTestId("detected-mode")).toContainText("直接给出一个结论");
  await page.reload();
  await expect(page.getByText("正在恢复本机的选择条件…")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "这次想怎么选？" })).toBeVisible();
  await expect(page.locator(".joy-frame-corner, .joy-frame-ear, .joy-frame-tail")).toHaveCount(0);

  await page.goto("/admin");
  await expect(page.getByTestId("joy-frame")).toHaveCount(0);
  await expect(page.locator('[data-joy-name="乔伊"]')).toHaveCount(0);
  await expect(page.getByText("v1.0 PILOT")).toBeVisible();
  const adminTheme = await page.locator(".admin-background").evaluate((element) => { const style = getComputedStyle(element); return { coral: style.getPropertyValue("--coral").trim().toLowerCase(), backgroundImage: style.backgroundImage }; });
  expect(adminTheme.backgroundImage).toBe("none");
  const adminPrimary = page.getByRole("button", { name: "新建", exact: true });
  await expect(adminPrimary).toHaveClass(/btn-primary/);
});

test("direct mode asks for location and persists detailed place snapshot", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"], { origin: "http://localhost:3100" });
  await context.setGeolocation({ longitude: 121.4737, latitude: 31.2304 });
  await onboard(page);
  await choosePlaceActivity(page);
  await page.getByRole("button", { name: "让乔伊帮我选" }).click();
  await expect(page.getByRole("heading", { name: "这次从哪里出发？" })).toBeVisible();
  await page.getByRole("button", { name: "使用本次当前位置" }).click();
  await expect(page.getByRole("heading", { name: "确认本次决策条件" })).toBeVisible();
  await page.getByRole("button", { name: "确认条件，开始搜索" }).click();
  await expect(page.getByRole("heading", { name: "今晚就这样" })).toBeVisible();
  await expect(page.getByRole("button", { name: "查看具体指引" })).toBeVisible();
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await expect(page.getByText("MISSION BRIEFING")).toBeVisible();
  await expect(page.getByText("Mock 演示地点").first()).toBeVisible();
  await expect(page.getByText(/约 \d+ 分钟/).first()).toBeVisible();
  await expect(page).toHaveURL(/\?guide=/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "今晚就这样" })).toBeVisible();
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await page.getByRole("button", { name: "换一家" }).click();
  await expect(page.getByRole("button", { name: "已使用更换机会" })).toBeDisabled();
  await page.getByRole("button", { name: "就按这个执行" }).click();
  await expect(page.getByRole("link", { name: "添加提醒" })).toBeVisible();
  await page.getByRole("link", { name: "查看近期安排" }).click();
  const scheduleBanner = page.locator(".change-banner.mt-5");
  await expect(scheduleBanner).toBeVisible();
  expect(await scheduleBanner.evaluate((element) => getComputedStyle(element).color)).toBe("rgb(14, 92, 102)");
  await expect(page.getByText("预计路程")).toBeVisible();
  await expect(page.getByText("演示地点 · 非真实商户")).toBeVisible();
  await expect(page.getByRole("button", { name: /执行指引/ })).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("choice-ai:v0.5:state") ?? "{}"));
  expect(stored.sessions.every((session: { input?: { origin?: unknown } }) => !session.input?.origin)).toBe(true);
  expect(stored.placeCache.every((entry: { key: string }) => !entry.key.includes("121.4737"))).toBe(true);
  expect(stored.choices.at(-1).guide.version).toBe(2);
  expect(stored.schedules.at(-1).guideSnapshot.steps.length).toBeGreaterThan(0);
});

test("city-only search does not invent a route when a travel limit needs an origin", async ({ page }) => {
  await onboard(page);
  await choosePlaceActivity(page, "展览");
  await submitByCity(page);
  await expect(page.getByRole("heading", { name: "这些条件暂时碰不到一起" })).toBeVisible();
  await expect(page.getByText(/缺少可验证的出发位置/).first()).toBeVisible();
});

test("location resolve API reports mock coordinate handling without claiming AMap calibration", async ({ request }) => {
  const response = await request.post("/api/location/resolve", { data: { city: "上海", origin: { lng: 121.4737, lat: 31.2304 }, accuracyM: 21.7 } });
  await expect(response).toBeOK();
  const body = await response.json();
  expect(body).toMatchObject({ provider: "mock", coordinateSystem: "wgs84", accuracyM: 22, label: "本次定位点" });
  expect(body.degradationReason).toContain("Mock 演示模式");
});

test("narrow mode exposes at most two differentiated alternatives", async ({ page }) => {
  await onboard(page);
  await page.getByPlaceholder(/今天有点累/).fill("给我几个方向，帮我筛一筛");
  await expect(page.getByTestId("detected-mode")).toContainText("先筛出几个方向");
  await submitByCity(page);
  await expect(page.getByText("再看不同方向")).toBeVisible();
  await expect(page.locator("article.result-card")).toHaveCount(1);
  await page.getByRole("button", { name: /再看不同方向/ }).click();
  const cards = page.locator("article.result-card");
  expect(await cards.count()).toBeLessThanOrEqual(3);
  const placeNames = await cards.locator("h2").allTextContents();
  expect(new Set(placeNames).size).toBe(placeNames.length);
});

test("compare mode accepts pasted 2–4 candidates and explains unknown facts", async ({ page }) => {
  await onboard(page);
  await page.getByPlaceholder(/今天有点累/).fill("候选餐厅 A\n候选展览 B");
  await expect(page.getByTestId("detected-mode")).toContainText("比较 2–4 个候选");
  await page.getByRole("button", { name: "确认比较条件" }).click();
  await expect(page.getByRole("heading", { name: "确认本次决策条件" })).toBeVisible();
  await page.getByRole("button", { name: "确认条件，开始搜索" }).click();
  await expect(page.getByRole("heading", { name: "乔伊帮你把纠结排好了" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await page.getByRole("button", { name: /查看完整四维比较/ }).click();
  await expect(page.getByRole("table")).toContainText("预算");
  await expect(page.getByRole("table")).toContainText("未知");
});

test("home direction expands into a concrete recipe and can swap once", async ({ page }) => {
  await onboard(page);
  await openSeedResult(page, "afterwork_019");
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await expect(page.getByText("MISSION BRIEFING")).toBeVisible();
  await expect(page.getByText("准备材料")).toBeVisible();
  await expect(page.locator(".guide-list ol li")).toHaveCount(4);
  const firstDish = await page.locator(".guide-step h2").textContent();
  await page.getByRole("button", { name: "换一道" }).click();
  await expect(page.getByRole("button", { name: "已使用更换机会" })).toBeDisabled();
  await expect(page.locator(".guide-step h2")).not.toHaveText(firstDish ?? "");
});

test("itinerary direction shows two distinct ordered place stops", async ({ page }) => {
  await onboard(page);
  await openSeedResult(page, "weekend_001", { timePreset: "weekend-half-day" });
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await expect(page.locator(".guide-step")).toHaveCount(2);
  await expect(page.locator(".guide-step-number")).toHaveText(["01", "02"]);
  const titles = await page.locator(".guide-step h2").allTextContents();
  expect(new Set(titles).size).toBe(2);
});

test("one rejection changes only one factor and cannot loop", async ({ page }) => {
  await onboard(page);
  await submitByCity(page);
  await page.getByRole("button", { name: "这次不合适" }).click();
  await page.getByRole("radio", { name: "太贵" }).check();
  await page.getByRole("button", { name: "只调整这一项" }).click();
  await expect(page.getByText(/本次只调整了一个条件：预算降至/)).toBeVisible();
  await expect(page.getByRole("button", { name: "仍不合适，换个模式" })).toBeVisible();
});

test("a single explicit budget relaxation restores or honestly ends", async ({ page }) => {
  await onboard(page);
  await page.getByRole("button", { name: "地点、同行人与更多条件" }).click();
  await page.getByLabel("人均预算上限").fill("1");
  await submitByCity(page);
  await expect(page.getByRole("heading", { name: "这些条件暂时碰不到一起" })).toBeVisible();
  await page.getByRole("button", { name: /确认只放宽/ }).click();
  await expect(page.getByText(/本次只调整了一个条件/)).toBeVisible();
});

test("provider failure is labelled and falls back honestly", async ({ page, context }) => {
  await page.route("**/api/places/search", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "offline" }) }));
  await context.grantPermissions(["geolocation"], { origin: "http://localhost:3100" });
  await context.setGeolocation({ longitude: 121.4737, latitude: 31.2304 });
  await onboard(page);
  await choosePlaceActivity(page);
  await page.getByRole("button", { name: "让乔伊帮我选" }).click();
  await page.getByRole("button", { name: "使用本次当前位置" }).click();
  await page.getByRole("button", { name: "确认条件，开始搜索" }).click();
  await expect(page.getByRole("heading", { name: "这些条件暂时碰不到一起" })).toBeVisible();
  await expect(page.getByText(/地点服务不可用/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "查看具体指引" })).toHaveCount(0);
});

test("admin plans and place caches stay folded until explicitly opened", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"], { origin: "http://localhost:3100" });
  await context.setGeolocation({ longitude: 121.4737, latitude: 31.2304 });
  await onboard(page);
  await choosePlaceActivity(page, "咖啡");
  await page.getByRole("button", { name: "让乔伊帮我选" }).click();
  await page.getByRole("button", { name: "使用本次当前位置" }).click();
  await page.getByRole("button", { name: "确认条件，开始搜索" }).click();
  await expect(page.getByRole("heading", { name: "今晚就这样" })).toBeVisible();

  await page.goto("/admin");
  const afterworkGroup = page.getByRole("button", { name: /工作日晚/ });
  await expect(afterworkGroup).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("附近热食晚餐 + 随便走走 名称")).toHaveCount(0);
  await afterworkGroup.click();
  await expect(page.getByLabel("附近热食晚餐 + 随便走走 名称")).toBeVisible();

  const weekendGroup = page.getByRole("button", { name: /周末半日/ });
  await weekendGroup.click();
  await expect(page.getByLabel("附近热食晚餐 + 随便走走 名称")).toHaveCount(0);
  await expect(page.getByLabel("展览 + 咖啡 名称")).toBeVisible();

  await page.getByRole("button", { name: /地点缓存/ }).click();
  const cacheTriggers = page.locator("button.admin-cache-trigger");
  expect(await cacheTriggers.count()).toBeGreaterThan(0);
  const firstCache = cacheTriggers.first();
  await expect(firstCache).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".cache-place")).toHaveCount(0);
  await firstCache.click();
  expect(await page.locator(".cache-place").count()).toBeGreaterThan(0);

  await page.reload();
  await expect(page.getByRole("button", { name: /工作日晚/ })).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".admin-name")).toHaveCount(0);
});

test("execution updates candidates without generating souvenirs", async ({ page }) => {
  await onboard(page);
  await submitByCity(page);
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await page.getByRole("button", { name: "就按这个执行" }).click();
  await page.getByRole("link", { name: "查看近期安排" }).click();
  await page.getByRole("button", { name: "我去了" }).click();
  await page.getByRole("button", { name: "最近完成" }).click();
  await page.getByRole("button", { name: "加入常用选择" }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("choice-ai:v0.5:state") ?? "{}"));
  expect(stored.souvenirs).toHaveLength(0);
  expect(stored.candidates.some((candidate: { status: string; isCommon?: boolean }) => candidate.status === "visited" && candidate.isCommon)).toBe(true);
  await expect(page.getByRole("link", { name: /乔伊空间/ })).toHaveCount(0);
  await page.goto("/joy-space");
  await expect(page).toHaveURL(/\/me/);
  await expect(page.getByText(/已整合进“我的”/)).toBeVisible();
  await page.goto("/joy-space");
  await expect(page).toHaveURL(/\/me\?tab=/);
  await expect(page.getByText(/已整合进“我的”/)).toHaveCount(0);
});

test("user navigation hides admin while direct admin route stays independent", async ({ page }) => {
  await onboard(page);
  await expect(page.getByRole("link", { name: "管理" })).toHaveCount(0);
  await page.goto("/my-choice");
  await expect(page).toHaveURL(/\/me\?tab=schedule/);
  await page.goto("/candidates");
  await expect(page).toHaveURL(/\/me\?tab=candidate/);
  await page.goto("/admin");
  await expect(page.getByText("Choice AI 管理后台")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "主导航" })).toHaveCount(0);
});

test("v0.1 data migrates once and survives refresh", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("choice-ai:v0.1:state", JSON.stringify({ schemaVersion: 1, profile: { city: "上海", defaultRegion: "静安", defaultCompanion: "solo", feedbackEnabled: true, onboardingCompletedAt: "2026-01-01" }, preferences: [], restrictions: [], candidates: [{ id: "legacy", name: "旧候选", type: "咖啡馆", city: "上海", region: "静安", budgetMax: 80, status: "want", notes: "", moodTags: ["relax"], indoorOutdoor: "indoor", createdAt: "", updatedAt: "" }], sessions: [], recommendationSnapshots: [], choices: [], arrangements: [], feedback: [], lastFeedbackPromptAt: null })));
  await page.goto("/me?tab=candidate");
  await expect(page.getByText("旧候选")).toBeVisible();
  await page.reload();
  await expect(page.getByText("旧候选")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("choice-ai:v0.5:state"))).toContain('"schemaVersion":2');
});

test("configured AMap provider returns a real-provider smoke result", async ({ request }) => {
  const health = await request.get("/api/health");
  await expect(health).toBeOK();
  const healthBody = await health.json();
  test.skip(healthBody.provider !== "amap", "需要以高德真实模式启动服务");
  expect(healthBody.provider).toBe("amap");
  const response = await request.post("/api/places/search", { data: { city: "上海", query: "咖啡", category: "cafe", limit: 1 } });
  await expect(response).toBeOK();
  const body = await response.json();
  expect(body.provider).toBe("amap");
  expect(body.places[0]?.provider).toBe("amap");

  const location = await request.post("/api/location/resolve", { data: { city: "上海", origin: { lng: 121.4737, lat: 31.2304 }, accuracyM: 25 } });
  await expect(location).toBeOK();
  const resolved = await location.json();
  expect(resolved.provider).toBe("amap");
  expect(resolved.coordinateSystem).toBe("gcj02");
  expect(resolved.adcode).toMatch(/^\d{6}$/);
  expect(resolved.formattedAddress).toBeTruthy();
});
