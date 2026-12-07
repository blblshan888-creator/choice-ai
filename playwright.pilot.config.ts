import { createHash } from "node:crypto";
import { defineConfig } from "@playwright/test";

const codes = ["JOY-PILOT-TESTER-1", "JOY-PILOT-TESTER-2", "JOY-PILOT-TESTER-3"];
const digests = codes.map((code, index) => `tester-${index + 1}:${createHash("sha256").update(code).digest("hex")}`).join(",");

export default defineConfig({
  testDir: "./e2e-pilot",
  fullyParallel: false,
  retries: 1,
  reporter: "html",
  use: { baseURL: "http://localhost:3200", trace: "on-first-retry", browserName: "chromium", channel: "chromium" },
  webServer: {
    command: `${process.execPath} ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3200`, url: "http://localhost:3200", reuseExistingServer: false, timeout: 120_000,
    env: { APP_ENV: "pilot", APP_ORIGIN: "https://beta.example.com", PILOT_INVITE_CODES: digests, PILOT_SESSION_SECRET: "pilot-session-secret-with-at-least-32-characters", PILOT_POLICY_VERSION: "e2e", PILOT_MAINTENANCE_MODE: "false", CHOICE_PLACE_PROVIDER: "amap", AMAP_WEB_SERVICE_KEY: "e2e-amap-key", DASHSCOPE_API_KEY: "e2e-qwen-key", DASHSCOPE_MODEL: "qwen3.7-plus", TELEMETRY_HMAC_SECRET: "pilot-telemetry-secret-with-32-characters", ENABLE_CHOICE_ADMIN: "false" },
  },
  projects: [
    { name: "pilot-mobile", use: { viewport: { width: 375, height: 812 } } },
    { name: "pilot-desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
});
