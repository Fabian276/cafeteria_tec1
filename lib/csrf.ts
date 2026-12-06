import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const CSRF_COOKIE = "cafeteria_csrf";
const DEV_CSRF_SECRET = "dev-only-csrf-secret-change-in-prod-cafeteria-tec";

function getCsrfSecret(): string {
  return process.env.CSRF_SECRET || process.env.JWT_SECRET || DEV_CSRF_SECRET;
}

function signValue(rawToken: string): string {
  const sig = createHmac("sha256", getCsrfSecret()).update(rawToken).digest("hex");
  return `${rawToken}.${sig}`;
}

function verifySignedToken(signed: string): string | null {
  const dotIndex = signed.indexOf(".");
  if (dotIndex <= 0) return null;
  const rawToken = signed.slice(0, dotIndex);
  const providedSig = signed.slice(dotIndex + 1);
  const expectedSig = createHmac("sha256", getCsrfSecret()).update(rawToken).digest("hex");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return rawToken;
}

// Solo llamar desde Route Handlers o Server Actions
export async function issueCsrfToken(): Promise<string> {
  const store = await cookies();
  const existing = store.get(CSRF_COOKIE)?.value;
  if (existing) {
    const validRaw = verifySignedToken(existing);
    if (validRaw) return validRaw;
  }

  const rawToken = randomBytes(32).toString("hex");
  store.set(CSRF_COOKIE, signValue(rawToken), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  return rawToken;
}

export async function assertCsrfToken(formData: FormData): Promise<boolean> {
  const submitted = String(formData.get("csrfToken") ?? "");
  if (!submitted) return false;

  const store = await cookies();
  const cookieVal = store.get(CSRF_COOKIE)?.value;
  if (!cookieVal) return false;

  const expectedRaw = verifySignedToken(cookieVal);
  if (!expectedRaw) return false;

  const a = Buffer.from(submitted, "utf8");
  const b = Buffer.from(expectedRaw, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return true;
}