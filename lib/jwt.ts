import "server-only";
import { SignJWT, jwtVerify } from "jose";

const DEV_FALLBACK_SECRET = "dev-only-jwt-secret-change-in-prod-cafeteria-tec";

function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET || DEV_FALLBACK_SECRET;
  return new TextEncoder().encode(secret);
}

export type SessionJwtPayload = {
  sub: string; // userId
  sid: string; // session token opaco asociado en BD
};

export async function signSessionJwt(payload: SessionJwtPayload, expiresAtMs: number): Promise<string> {
  return new SignJWT({ sid: payload.sid, purpose: "session" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(payload.sub))
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAtMs / 1000))
    .sign(getSecretKey());
}

export async function verifySessionJwt(token: string): Promise<SessionJwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    if (!payload.sub || typeof payload.sid !== "string" || !payload.sid) {
      return null;
    }
    return { sub: payload.sub, sid: payload.sid };
  } catch {
    return null;
  }
}

export async function signMfaPendingJwt(userId: number): Promise<string> {
  return new SignJWT({ purpose: "mfa_pending" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(getSecretKey());
}

export async function verifyMfaPendingJwt(token: string): Promise<number | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== "mfa_pending" || !payload.sub) return null;
    const userId = Number(payload.sub);
    return Number.isInteger(userId) && userId > 0 ? userId : null;
  } catch {
    return null;
  }
}