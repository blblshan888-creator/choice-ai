import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

test.use({ deviceScaleFactor: 1 });

function visualOutput(testInfo: TestInfo) {
  const mobile = testInfo.project.name.includes("mobile");
  return {
    mobile,
    viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    output: join(process.cwd(), "artifacts", "visual-qa", mobile ? "375x812" : "1440x900"),
  };
}

async function finishOnboarding(page: Page) {
  await page.goto("/choose");
  await page.getByRole("button", { name: "上海", exact: true }).click();
  await page.getByRole("button", { name: /开始选择/ }).click();
  await expect(page.getByRole("heading", { name: "这次想怎么选？" })).toBeVisible();
}

async function openSeedVisual(page: Page, planId: string) {
  const sessionId = await page.evaluate((id) => {
    const key = "choice-ai:v0.5:state"; const state = JSON.parse(localStorage.getItem(key) ?? "{}");
    const plan = state.genericPlans.find((item: { id: string }) => item.id === id); const sessionId = `visual-${id}-${Date.now()}`;
    const input = { timePreset: id.startsWith("weekend") ? "weekend-half-day" : "two-three-hours", mode: "direct", mood: "treat", city: "上海", region: "静安寺", companion: "partner", budgetMax: 300, indoorOutdoor: "any", desiredActivity: "", freeText: "", parsed: { desiredTags: [], excludedTags: [], labels: [] }, locationScope: "current", locationLabel: "静安寺", origin: { lng: 121.4458, lat: 31.2232 }, transportMode: "walk", maxTravelMinutes: 30 };
    const result = { main: { plan, score: 90, reasons: ["符合本次时间与同行条件"], sourceLabel: "待生成指引" }, alternatives: [], conflicts: [], relaxSuggestions: [], source: "generic" };
    state.sessions.push({ id: sessionId, input, mode: "direct", phase: "result", startedAt: new Date().toISOString(), recommendationShownAt: new Date().toISOString(), completedAt: null, endedAt: null, outcome: null, adjustmentCount: 0, relaxationCount: 0, rejectionReason: null, valid: true, result });
    localStorage.setItem(key, JSON.stringify(state)); return sessionId;
  }, planId);
  await page.goto(`/choose/result/${sessionId}`); await expect(page.getByRole("heading", { name: "今晚就这样" })).toBeVisible();
}

test("captures the complete pixel-game user flow", async ({ page }, testInfo) => {
  // This scenario intentionally captures 19 UI states; slower CI/dev machines
  // need more than the default minute even when every interaction is healthy.
  test.setTimeout(180_000);
  const { viewport, output } = visualOutput(testInfo);
  mkdirSync(output, { recursive: true });
  await page.setViewportSize(viewport);
  const capture = async (name: string) => {
    await page.waitForTimeout(240);
    await page.screenshot({ path: join(output, `${name}.png`) });
  };

  await page.goto("/choose");
  await expect(page.getByRole("heading", { name: "选择你的城市坐标" })).toBeVisible();
  await capture("00-onboarding");
  await page.getByRole("button", { name: "上海", exact: true }).click();
  await page.getByRole("button", { name: /开始选择/ }).click();
  await expect(page.getByRole("heading", { name: "这次想怎么选？" })).toBeVisible();
  await capture("01-home");

  await page.getByRole("button", { name: "2–3 小时" }).click();
  await page.getByRole("button", { name: "让乔伊帮我选" }).click();
  await expect(page.getByRole("heading", { name: "这次从哪里出发？" })).toBeVisible();
  await capture("02-location-dialog");
  await page.getByRole("button", { name: /仅按上海搜索/ }).click();
  await expect(page.getByRole("heading", { name: "确认本次决策条件" })).toBeVisible();
  await capture("03-constraint-review");
  await page.getByRole("button", { name: "确认条件，开始搜索" }).click();
  await expect(page).toHaveURL(/\/choose\/result\//);
  await expect(page.getByText("理解条件", { exact: true }).first()).toBeVisible();
  await capture("04-search");
  await expect(page.getByRole("heading", { name: "今晚就这样" })).toBeVisible();
  await capture("05-result");

  await page.getByRole("button", { name: "这次不合适" }).click();
  await expect(page.getByRole("heading", { name: "只告诉我一个原因" })).toBeVisible();
  await capture("06-conflict-dialog");
  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await expect(page.getByText("MISSION BRIEFING")).toBeVisible();
  await capture("05a-mission-briefing");
  await page.getByRole("button", { name: "就按这个执行" }).click();
  await expect(page.getByRole("heading", { name: "安排好了" })).toBeVisible();
  await capture("07-confirmed");

  await page.getByRole("link", { name: "查看近期安排" }).click();
  await expect(page.getByRole("heading", { name: "我的生活选择" })).toBeVisible();
  await capture("08-me-schedule");
  await page.getByRole("button", { name: "没执行", exact: true }).click();
  await expect(page.getByRole("heading", { name: "这次为什么没执行？" })).toBeVisible();
  await capture("08a-cancel-dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "这次为什么没执行？" })).toHaveCount(0);
  await page.getByRole("button", { name: "我去了" }).click();
  await page.getByRole("button", { name: "最近完成" }).click();
  await page.getByRole("button", { name: /体验反馈/ }).click();
  await expect(page.locator("#experience-feedback-title")).toBeVisible();
  await capture("08b-feedback-dialog");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "候选", exact: true }).click();
  await expect(page).toHaveURL(/tab=candidate/);
  await expect(page.getByRole("heading", { name: "我的候选" })).toBeVisible();
  await capture("09-me-candidate");
  await page.getByPlaceholder(/朋友推荐的咖啡馆/).fill("朋友推荐：像素咖啡馆，在静安寺附近，人均 80，适合聊天");
  await page.getByRole("button", { name: "帮我整理一下" }).click();
  await page.getByRole("button", { name: "确认保存" }).click();
  await page.getByRole("button", { name: "编辑 像素咖啡馆" }).click();
  await expect(page.getByRole("dialog", { name: "像素咖啡馆" })).toBeVisible();
  await capture("09a-candidate-edit-dialog");
  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.getByRole("button", { name: "删除 像素咖啡馆" }).click();
  await expect(page.getByRole("heading", { name: "删除这个候选？" })).toBeVisible();
  await capture("09b-candidate-delete-dialog");
  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.getByRole("button", { name: "偏好", exact: true }).click();
  await expect(page.getByRole("heading", { name: "乔伊已经记住的" })).toBeVisible();
  await capture("10-me-preference");
  await page.getByRole("button", { name: /地点与数据/ }).click();
  await page.getByRole("button", { name: "清空选择历史" }).click();
  await expect(page.getByRole("heading", { name: "清空选择历史？" })).toBeVisible();
  await capture("10a-clear-history-dialog");
  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.getByRole("button", { name: "清空全部数据" }).click();
  await expect(page.getByRole("heading", { name: "清空全部本地数据？" })).toBeVisible();
  await capture("10b-clear-all-dialog");
  await page.getByRole("button", { name: "返回", exact: true }).click();
});

test("captures comparison editor and result", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const { viewport, output } = visualOutput(testInfo);
  mkdirSync(output, { recursive: true });
  await page.setViewportSize(viewport);
  const capture = async (name: string) => {
    await page.waitForTimeout(240);
    await page.screenshot({ path: join(output, `${name}.png`) });
  };

  await finishOnboarding(page);
  await page.getByRole("button", { name: "2–3 小时" }).click();
  await page.getByPlaceholder(/今天有点累/).fill("候选餐厅 A\n候选展览 B");
  await expect(page.getByRole("heading", { name: "把纠结项放进来" })).toBeVisible();
  await capture("11-comparison-editor");
  await page.getByRole("button", { name: "确认比较条件" }).click();
  await page.getByRole("button", { name: "确认条件，开始搜索" }).click();
  await expect(page.getByRole("heading", { name: "乔伊帮你把纠结排好了" })).toBeVisible();
  await capture("12-comparison-result");
});

test("captures itinerary and home mission briefings", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const { viewport, output } = visualOutput(testInfo); mkdirSync(output, { recursive: true }); await page.setViewportSize(viewport);
  const capture = async (name: string) => { await page.waitForTimeout(240); await page.screenshot({ path: join(output, `${name}.png`), fullPage: true }); };
  await finishOnboarding(page);
  await openSeedVisual(page, "weekend_001");
  await capture("13-itinerary-direction");
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await expect(page.locator(".guide-step")).toHaveCount(2);
  await capture("14-itinerary-briefing");
  await openSeedVisual(page, "afterwork_019");
  await capture("15-home-direction");
  await page.getByRole("button", { name: "查看具体指引" }).click();
  await expect(page.getByText("准备材料")).toBeVisible();
  await capture("16-home-briefing");
});
