import { expect, test } from "@playwright/test";

test("pilot gates product routes and accepts one of three independent invitations", async ({ page }) => {
  await page.goto("/choose");
  await expect(page).toHaveURL(/\/access\?next=%2Fchoose/);
  await expect(page.getByRole("heading", { name: "输入你的独立邀请码" })).toBeVisible();
  const viewport = page.viewportSize()!;
  await page.screenshot({ path: `artifacts/visual-qa/${viewport.width}x${viewport.height}/pilot-access.png`, fullPage: true });
  await page.getByPlaceholder("例如：JOY-XXXX-XXXX").fill("wrong-code");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /进入 Choice AI/ }).click();
  await expect(page.getByText("邀请码无效或已被撤销。")).toBeVisible();
  await page.getByPlaceholder("例如：JOY-XXXX-XXXX").fill("JOY-PILOT-TESTER-1");
  await page.getByRole("button", { name: /进入 Choice AI/ }).click();
  await expect(page).toHaveURL(/\/choose$/);
  await expect(page.getByRole("heading", { name: "选择你的城市坐标" })).toBeVisible();
  const cookie = (await page.context().cookies()).find((item) => item.name === "choice_pilot_session");
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
});

test("policy and health remain public while admin is unavailable", async ({ page, request }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "隐私政策" })).toBeVisible();
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toMatchObject({ ok: true, version: "1.0.1-pilot", environment: "pilot", services: { amap: true, qwen: true, telemetry: true, inviteAccess: true } });
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/access/);
});
