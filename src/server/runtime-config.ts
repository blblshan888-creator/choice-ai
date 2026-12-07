import "server-only";

const REQUIRED_PILOT_ENV = [
  "APP_ORIGIN",
  "PILOT_INVITE_CODES",
  "PILOT_SESSION_SECRET",
  "PILOT_POLICY_VERSION",
  "AMAP_WEB_SERVICE_KEY",
  "DASHSCOPE_API_KEY",
  "TELEMETRY_HMAC_SECRET",
] as const;

export function isPilotMode() { return process.env.APP_ENV === "pilot"; }
export function isMaintenanceMode() { return isPilotMode() && process.env.PILOT_MAINTENANCE_MODE === "true"; }

export function pilotConfigurationErrors() {
  if (!isPilotMode()) return [];
  const errors = REQUIRED_PILOT_ENV.filter((name) => !process.env[name]?.trim()).map((name) => `缺少 ${name}`);
  if (process.env.APP_ORIGIN && !process.env.APP_ORIGIN.startsWith("https://")) errors.push("APP_ORIGIN 必须使用 HTTPS");
  if (process.env.PILOT_SESSION_SECRET && process.env.PILOT_SESSION_SECRET.length < 32) errors.push("PILOT_SESSION_SECRET 至少需要 32 个字符");
  if (process.env.TELEMETRY_HMAC_SECRET && process.env.TELEMETRY_HMAC_SECRET.length < 32) errors.push("TELEMETRY_HMAC_SECRET 至少需要 32 个字符");
  const inviteEntries = (process.env.PILOT_INVITE_CODES ?? "").split(",").filter(Boolean);
  if (inviteEntries.length !== 3) errors.push("PILOT_INVITE_CODES 必须恰好配置 3 个邀请码摘要");
  if (process.env.CHOICE_PLACE_PROVIDER !== "amap") errors.push("试运行环境必须设置 CHOICE_PLACE_PROVIDER=amap");
  if (process.env.ENABLE_CHOICE_ADMIN === "true") errors.push("试运行环境不允许开启管理后台");
  return errors;
}

export function assertPilotConfiguration() {
  const errors = pilotConfigurationErrors();
  if (errors.length) throw new Error(`Choice AI 试运行配置无效：${errors.join("；")}`);
}
