import { createHash, randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "./password";
import { one, run, type Db } from "./sql";
import type { Role } from "./validation";

export class AuthError extends Error {}

export type SessionUser = { id: number; name: string; email: string; role: Role };

export const SESSION_DAYS = 14;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export const DEFAULT_EMAIL_DOMAIN = "colima.tecnm.mx";
export const allowedEmailDomain = () => (process.env.ALLOWED_EMAIL_DOMAIN || DEFAULT_EMAIL_DOMAIN).toLowerCase();

export const VERIFY_HOURS = 24;
export const RESEND_WAIT_MS = 60 * 1000;

function newVerification(now: number) {
  const token = randomBytes(32).toString("hex");
  return { token, columns: [sha256(token), now + VERIFY_HOURS * 60 * 60 * 1000, now] };
}

// crea la cuenta inactiva y devuelve el token que va en el correo de confirmacion
export async function registerUser(
  db: Db,
  input: { name: string; email: string; password: string },
  allowedDomain = allowedEmailDomain(),
  now = Date.now(),
): Promise<{ userId: number; token: string }> {
  const email = input.email.toLowerCase();
  if (!email.endsWith(`@${allowedDomain.toLowerCase()}`)) {
    throw new AuthError(`Usa tu correo institucional (@${allowedDomain}).`);
  }
  const passwordHash = hashPassword(input.password);
  const { token, columns } = newVerification(now);
  try {
    const { insertId } = await run(
      db,
      `INSERT INTO users (name, email, password_hash, role, verify_token_hash, verify_expires_at, verify_sent_at)
       VALUES (?, ?, ?, 'student', ?, ?, ?)`,
      [input.name, email, passwordHash, ...columns],
    );
    return { userId: insertId, token };
  } catch (e) {
    // el indice unico atrapa registros simultaneos
    if ((e as { code?: string }).code !== "ER_DUP_ENTRY") throw e;
  }
  // si nunca se activo, el registro nuevo reemplaza al anterior (y anula su enlace)
  const { affectedRows } = await run(
    db,
    `UPDATE users SET name = ?, password_hash = ?, verify_token_hash = ?, verify_expires_at = ?, verify_sent_at = ?
     WHERE email = ? AND email_verified_at IS NULL AND (verify_sent_at IS NULL OR verify_sent_at <= ?)`,
    [input.name, passwordHash, ...columns, email, now - RESEND_WAIT_MS],
  );
  const user = await one<{ id: number; verified: number }>(
    db,
    "SELECT id, email_verified_at IS NOT NULL AS verified FROM users WHERE email = ?",
    [email],
  );
  if (affectedRows === 1) return { userId: user!.id, token };
  if (user?.verified) throw new AuthError("Ese correo ya está registrado.");
  throw new AuthError("Ya te enviamos un correo de confirmación. Espera un minuto antes de pedir otro.");
}

// enlace nuevo para una cuenta sin activar; null si se envio uno hace menos de un minuto
export async function renewVerification(db: Db, userId: number, now = Date.now()): Promise<string | null> {
  const { token, columns } = newVerification(now);
  const { affectedRows } = await run(
    db,
    `UPDATE users SET verify_token_hash = ?, verify_expires_at = ?, verify_sent_at = ?
     WHERE id = ? AND email_verified_at IS NULL AND (verify_sent_at IS NULL OR verify_sent_at <= ?)`,
    [...columns, userId, now - RESEND_WAIT_MS],
  );
  return affectedRows === 1 ? token : null;
}

// si el correo no salio, se permite reintentar sin esperar
export async function allowResend(db: Db, userId: number): Promise<void> {
  await run(db, "UPDATE users SET verify_sent_at = NULL WHERE id = ?", [userId]);
}

// activa la cuenta; el enlace sirve una sola vez
export async function verifyEmail(db: Db, token: string, now = Date.now()): Promise<boolean> {
  const { affectedRows } = await run(
    db,
    `UPDATE users SET email_verified_at = CURRENT_TIMESTAMP, verify_token_hash = NULL, verify_expires_at = NULL
     WHERE verify_token_hash = ? AND verify_expires_at > ? AND email_verified_at IS NULL`,
    [sha256(token), now],
  );
  return affectedRows === 1;
}

// hash falso para que el tiempo de respuesta no delate si el correo existe
const DUMMY_HASH = hashPassword("dummy-password");

export async function authenticate(
  db: Db,
  email: string,
  password: string,
): Promise<(SessionUser & { verified: boolean }) | null> {
  const row = await one<SessionUser & { password_hash: string; verified: number }>(
    db,
    "SELECT id, name, email, role, password_hash, email_verified_at IS NOT NULL AS verified FROM users WHERE email = ?",
    [email.toLowerCase()],
  );
  const ok = verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role, verified: Boolean(row.verified) };
}

export async function createSession(db: Db, userId: number, now = Date.now()) {
  const token = randomBytes(32).toString("hex");
  const expires = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
  await run(db, "DELETE FROM sessions WHERE expires_at < ?", [now]);
  await run(db, "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", [
    sha256(token),
    userId,
    expires,
  ]);
  return { token, expires };
}

export async function getUserByToken(db: Db, token: string, now = Date.now()): Promise<SessionUser | null> {
  const user = await one<SessionUser>(
    db,
    `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
    [sha256(token), now],
  );
  return user ?? null;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await run(db, "DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
}

// intentos de login fallidos por correo, en memoria
const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

export function loginAllowed(key: string, now = Date.now()): boolean {
  const a = attempts.get(key);
  if (!a || now - a.first > WINDOW_MS) return true;
  return a.count < MAX_ATTEMPTS;
}
export function recordLoginFailure(key: string, now = Date.now()): void {
  const a = attempts.get(key);
  if (!a || now - a.first > WINDOW_MS) attempts.set(key, { count: 1, first: now });
  else a.count++;
}
export function clearLoginFailures(key: string): void {
  attempts.delete(key);
}
