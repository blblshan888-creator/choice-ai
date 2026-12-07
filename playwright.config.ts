import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 1,
  reporter: "html",
  expect: { timeout: 10_000 },
  use: { baseURL: "http://localhost:3100", channel: "chromium", trace: "on-first-retry" },
  webServer: { command: `${process.execPath} ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3100`, url: "http://localhost:3100", reuseExistingServer: false, timeout: 120_000, env: { APP_ENV: "", CHOICE_PLACE_PROVIDER: "mock", AMAP_WEB_SERVICE_KEY: "", DASHSCOPE_API_KEY: "", ENABLE_CHOICE_ADMIN: "true" } },
  projects: [
    { name: "mobile-chromium", use: { ...devices["iPhone 13"], browserName: "chromium" } },
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
  ],
});
