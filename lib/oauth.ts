import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { one, run, type Db } from "./sql";

const DEV_OAUTH_SECRET = "dev-only-oauth-state-secret-change-in-prod-cafeteria-tec";

function getOAuthStateSecret(): string {
  return process.env.OAUTH_STATE_SECRET || process.env.JWT_SECRET || DEV_OAUTH_SECRET;
}

export function getAppBaseUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return "http://localhost:3000";
}

export function isOAuthConfigured(): boolean {
  return Boolean(process.env.OAUTH_CLIENT_ID?.trim() && process.env.OAUTH_CLIENT_SECRET?.trim());
}

export function createOAuthState(returnTo = "/"): string {
  const nonce = randomBytes(16).toString("hex");
  const safeReturn = returnTo.startsWith("/") ? returnTo : "/";
  const payload = Buffer.from(JSON.stringify({ nonce, returnTo: safeReturn, exp: Date.now() + 10 * 60 * 1000 })).toString(
    "base64url",
  );
  const sig = createHmac("sha256", getOAuthStateSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string): { returnTo: string } | null {
  const dot = state.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = state.slice(0, dot);
  const providedSig = state.slice(dot + 1);
  const expectedSig = createHmac("sha256", getOAuthStateSecret()).update(payloadB64).digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      exp?: number;
      returnTo?: string;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    const returnTo = typeof parsed.returnTo === "string" && parsed.returnTo.startsWith("/") ? parsed.returnTo : "/";
    return { returnTo };
  } catch {
    return null;
  }
}

export function buildAuthorizationUrl(state: string): string {
  const authEndpoint = process.env.OAUTH_AUTHORIZE_URL?.trim() || "https://accounts.google.com/o/oauth2/v2/auth";
  const clientId = process.env.OAUTH_CLIENT_ID?.trim() || "";
  const redirectUri = `${getAppBaseUrl()}/api/auth/oauth/callback`;
  const scope = process.env.OAUTH_SCOPE?.trim() || "openid email profile";

  const url = new URL(authEndpoint);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scope);
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeCodeForUserInfo(code: string): Promise<{ email: string; name: string } | null> {
  const tokenEndpoint = process.env.OAUTH_TOKEN_URL?.trim() || "https://oauth2.googleapis.com/token";
  const userInfoEndpoint =
    process.env.OAUTH_USERINFO_URL?.trim() || "https://openidconnect.googleapis.com/v1/userinfo";
  const clientId = process.env.OAUTH_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.OAUTH_CLIENT_SECRET?.trim() || "";
  const redirectUri = `${getAppBaseUrl()}/api/auth/oauth/callback`;

  if (!clientId || !clientSecret) return null;

  const tokenRes = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) return null;
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) return null;

  const profileRes = await fetch(userInfoEndpoint, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!profileRes.ok) return null;

  const profile = (await profileRes.json()) as { email?: string; name?: string; email_verified?: boolean };
  const email = profile.email?.trim().toLowerCase();
  if (!email || profile.email_verified === false) return null;

  const fallbackName = email.split("@")[0] || "Usuario SSO";
  const name = (profile.name?.trim() || fallbackName).slice(0, 80);
  return { email, name };
}

export async function findOrCreateSsoUser(db: Db, profile: { email: string; name: string }): Promise<number> {
  const existing = await one<{ id: number; email_verified_at: string | null }>(
    db,
    "SELECT id, email_verified_at FROM users WHERE email = ?",
    [profile.email],
  );
  if (existing) {
    if (!existing.email_verified_at) {
      await run(db, "UPDATE users SET email_verified_at = UTC_TIMESTAMP() WHERE id = ?", [existing.id]);
    }
    return existing.id;
  }

  const randomPasswordHash = `sso:${randomBytes(24).toString("hex")}`;
  const res = await run(
    db,
    "INSERT INTO users (name, email, password_hash, role, email_verified_at) VALUES (?, ?, ?, 'student', UTC_TIMESTAMP())",
    [profile.name, profile.email, randomPasswordHash],
  );
  return res.insertId;
}