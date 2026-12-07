import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  buildOtpAuthUri,
  disableUserMfa,
  enableUserMfa,
  generateTotpCode,
  generateTotpSecret,
  isUserMfaEnabled,
  verifyTotpCode,
  verifyUserMfaCode,
} from "../lib/mfa";
import { run, type Pool } from "../lib/sql";
import { freshDb } from "./db-helper";

let db: Pool;
let userId: number;

beforeEach(async () => {
  await db?.end();
  db = await freshDb({ seedData: false });
  userId = (await run(db, "INSERT INTO users (name, email, password_hash) VALUES ('Ana', 'ana@tec.mx', 'x')")).insertId;
});

afterAll(async () => {
  await db?.end();
});

describe("autenticación multifactor (MFA / TOTP)", () => {
  it("genera secreto Base32, URI otpauth y valida códigos TOTP de 6 dígitos", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);

    const uri = buildOtpAuthUri({ secret, email: "ana@tec.mx" });
    expect(uri).toContain("otpauth://totp/");
    expect(uri).toContain(`secret=${secret}`);

    const now = 1_700_000_000_000;
    const validCode = generateTotpCode(secret, now);
    expect(validCode).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, validCode, now)).toBe(true);
    expect(verifyTotpCode(secret, "000000", now)).toBe(false);
  });

  it("activa, verifica y desactiva MFA en la base de datos", async () => {
    expect(await isUserMfaEnabled(db, userId)).toBe(false);

    const secret = generateTotpSecret();
    // No activa si el código inicial es inválido
    expect(await enableUserMfa(db, userId, secret, "999999")).toBe(false);
    expect(await isUserMfaEnabled(db, userId)).toBe(false);

    // Activa cuando el código coincide
    const code = generateTotpCode(secret);
    expect(await enableUserMfa(db, userId, secret, code)).toBe(true);
    expect(await isUserMfaEnabled(db, userId)).toBe(true);
    expect(await verifyUserMfaCode(db, userId, code)).toBe(true);

    // Desactiva correctamente
    await disableUserMfa(db, userId);
    expect(await isUserMfaEnabled(db, userId)).toBe(false);
    expect(await verifyUserMfaCode(db, userId, code)).toBe(false);
  });
});