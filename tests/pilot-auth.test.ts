import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { configuredInvites, inviteCodeDigest, matchInviteCode, signPilotSession, verifyPilotSessionToken } from "@/src/server/pilot-auth";
import { pilotConfigurationErrors } from "@/src/server/runtime-config";

const previous = { ...process.env };
const codes = ["JOY-TEST-ONE", "JOY-TEST-TWO", "JOY-TEST-THREE"];

describe("pilot invitation sessions", () => {
  beforeEach(() => {
    process.env.APP_ENV = "pilot"; process.env.APP_ORIGIN = "https://beta.example.com"; process.env.PILOT_POLICY_VERSION = "2026-08";
    process.env.PILOT_SESSION_SECRET = "session-secret-with-at-least-32-characters"; process.env.TELEMETRY_HMAC_SECRET = "telemetry-secret-with-at-least-32-characters";
    process.env.PILOT_INVITE_CODES = codes.map((code, index) => `tester-${index + 1}:${inviteCodeDigest(code)}`).join(",");
    process.env.CHOICE_PLACE_PROVIDER = "amap"; process.env.AMAP_WEB_SERVICE_KEY = "test-amap"; process.env.DASHSCOPE_API_KEY = "test-qwen"; process.env.ENABLE_CHOICE_ADMIN = "false";
  });
  afterEach(() => { process.env = { ...previous }; });

  it("matches only configured digests and validates a signed 30-day session", () => {
    expect(configuredInvites()).toHaveLength(3);
    expect(matchInviteCode(codes[1])).toBe("tester-2");
    expect(matchInviteCode("wrong-code")).toBeNull();
    const now = Date.now(), token = signPilotSession("tester-2", now);
    expect(verifyPilotSessionToken(token, now + 1000)?.inviteId).toBe("tester-2");
    expect(verifyPilotSessionToken(`${token}tampered`, now + 1000)).toBeNull();
    expect(verifyPilotSessionToken(token, now + 31 * 24 * 60 * 60 * 1000)).toBeNull();
  });

  it("revokes existing sessions when an invite digest is removed", () => {
    const token = signPilotSession("tester-1");
    process.env.PILOT_INVITE_CODES = process.env.PILOT_INVITE_CODES!.split(",").slice(1).join(",");
    expect(verifyPilotSessionToken(token)).toBeNull();
  });

  it("rejects incomplete or unsafe pilot production configuration", () => {
    expect(pilotConfigurationErrors()).toEqual([]);
    process.env.APP_ORIGIN = "http://beta.example.com"; delete process.env.DASHSCOPE_API_KEY;
    expect(pilotConfigurationErrors()).toEqual(expect.arrayContaining(["缺少 DASHSCOPE_API_KEY", "APP_ORIGIN 必须使用 HTTPS"]));
  });
});
