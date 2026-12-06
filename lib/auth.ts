import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "./db";
import { createSession, deleteSession, getUserByToken, SESSION_DAYS, type SessionUser } from "./auth-core";
import { signSessionJwt, verifySessionJwt } from "./jwt";
import type { Role } from "./validation";

const COOKIE = "cafeteria_session";

// usuario de la sesion actual, llamar dentro de un Suspense
export async function getCurrentUser(): Promise<SessionUser | null> {
  const rawCookie = (await cookies()).get(COOKIE)?.value;
  if (!rawCookie) return null;

  // usa la hora y la bd, no puede correr en el prerender
  await connection();

  const verified = await verifySessionJwt(rawCookie);
  if (!verified) return null;

  const user = await getUserByToken(await getDb(), verified.sid);
  if (!user || String(user.id) !== verified.sub) return null;
  return user;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/");
  return user;
}

export async function startSession(userId: number): Promise<void> {
  const { token, expires } = await createSession(await getDb(), userId);
  const jwt = await signSessionJwt({ sub: String(userId), sid: token }, expires);

  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    expires,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const rawCookie = store.get(COOKIE)?.value;
  if (rawCookie) {
    const verified = await verifySessionJwt(rawCookie);
    if (verified?.sid) {
      await deleteSession(await getDb(), verified.sid);
    }
  }
  store.delete(COOKIE);
}