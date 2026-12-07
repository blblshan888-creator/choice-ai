import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { PilotSession } from "@/src/lib/types";
import { isPilotMode } from "./runtime-config";

export const PILOT_COOKIE = "choice_pilot_session";
export const PILOT_SESSION_SECONDS = 30 * 24 * 60 * 60;

function base64url(value: string | Buffer) { return Buffer.from(value).toString("base64url"); }
function sha256(value: string) { return createHash("sha256").update(value).digest("hex"); }
function secret() { return process.env.PILOT_SESSION_SECRET ?? "local-development-secret-not-for-production"; }

export function inviteCodeDigest(code: string) { return sha256(code.trim()); }

export function configuredInvites() {
  return new Map((process.env.PILOT_INVITE_CODES ?? "").split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const separator = entry.indexOf(":");
    return [entry.slice(0, separator), entry.slice(separator + 1)] as const;
  }).filter(([id, digest]) => Boolean(id && /^[a-f0-9]{64}$/i.test(digest))));
}

export function matchInviteCode(code: string) {
  const digest = inviteCodeDigest(code);
  for (const [id, expected] of configuredInvites()) {
    const left = Buffer.from(digest, "hex"), right = Buffer.from(expected, "hex");
    if (left.length === right.length && timingSafeEqual(left, right)) return id;
  }
  return null;
}

export function signPilotSession(inviteId: string, now = Date.now()): string {
  const session: PilotSession = { inviteId, issuedAt: now, expiresAt: now + PILOT_SESSION_SECONDS * 1000, policyVersion: process.env.PILOT_POLICY_VERSION ?? "dev" };
  const payload = base64url(JSON.stringify(session));
  const signature = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyPilotSessionToken(token: string | undefined, now = Date.now()): PilotSession | null {
  if (!token) return null;
  const [payload, supplied] = token.split(".");
  if (!payload || !supplied) return null;
  const expected = createHmac("sha256", secret()).update(payload).digest();
  let signature: Buffer;
  try { signature = Buffer.from(supplied, "base64url"); } catch { return null; }
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as PilotSession;
    if (!parsed.inviteId || parsed.expiresAt <= now || parsed.issuedAt > now + 60_000) return null;
    if (parsed.policyVersion !== (process.env.PILOT_POLICY_VERSION ?? "dev")) return null;
    if (!configuredInvites().has(parsed.inviteId)) return null;
    return parsed;
  } catch { return null; }
}

function cookieValue(request: Request) {
  return request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${PILOT_COOKIE}=`))?.slice(PILOT_COOKIE.length + 1);
}

export function getPilotSession(request: Request): PilotSession | null {
  if (!isPilotMode()) return { inviteId: "local-dev", issuedAt: 0, expiresAt: Number.MAX_SAFE_INTEGER, policyVersion: "dev" };
  return verifyPilotSessionToken(cookieValue(request));
}
