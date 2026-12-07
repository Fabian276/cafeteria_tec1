import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { one, run, type Db } from "./sql";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(encoded: string): Buffer | null {
  const clean = encoded.toUpperCase().replace(/[\s=-]+/g, "");
  if (!clean) return null;

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function buildOtpAuthUri(params: { secret: string; email: string; issuer?: string }): string {
  const issuer = params.issuer ?? "CafeteriaTec";
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(params.email)}`;
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function generateTotpCode(secret: string, timestampMs = Date.now()): string {
  const key = base32Decode(secret);
  if (!key) throw new Error("Secreto TOTP inválido.");

  const counter = Math.floor(timestampMs / 1000 / TOTP_STEP_SECONDS);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const digest = createHmac("sha1", key).update(counterBuf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  const otp = binary % 10 ** TOTP_DIGITS;
  return String(otp).padStart(TOTP_DIGITS, "0");
}

export function verifyTotpCode(secret: string, code: string, timestampMs = Date.now()): boolean {
  const normalized = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;

  const key = base32Decode(secret);
  if (!key) return false;

  const providedBuf = Buffer.from(normalized, "utf8");
  // Tolerancia de ±1 ventana de 30s por desfase de reloj
  for (const offset of [-1, 0, 1]) {
    const windowMs = timestampMs + offset * TOTP_STEP_SECONDS * 1000;
    const expected = generateTotpCode(secret, windowMs);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (timingSafeEqual(providedBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export async function isUserMfaEnabled(db: Db, userId: number): Promise<boolean> {
  const row = await one<{ mfa_enabled: number }>(db, "SELECT mfa_enabled FROM users WHERE id = ?", [userId]);
  return Boolean(row?.mfa_enabled);
}

export async function enableUserMfa(db: Db, userId: number, secret: string, code: string): Promise<boolean> {
  if (!verifyTotpCode(secret, code)) return false;
  await run(db, "UPDATE users SET mfa_secret = ?, mfa_enabled = 1 WHERE id = ?", [secret, userId]);
  return true;
}

export async function disableUserMfa(db: Db, userId: number): Promise<void> {
  await run(db, "UPDATE users SET mfa_secret = NULL, mfa_enabled = 0 WHERE id = ?", [userId]);
}

export async function verifyUserMfaCode(db: Db, userId: number, code: string): Promise<boolean> {
  const row = await one<{ mfa_enabled: number; mfa_secret: string | null }>(
    db,
    "SELECT mfa_enabled, mfa_secret FROM users WHERE id = ?",
    [userId],
  );
  if (!row || !row.mfa_enabled || !row.mfa_secret) return false;
  return verifyTotpCode(row.mfa_secret, code);
}