import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  authenticate,
  AuthError,
  createSession,
  deleteSession,
  getUserByToken,
  registerUser,
  renewVerification,
  verifyEmail,
} from "../lib/auth-core";
import { one, type Pool } from "../lib/sql";
import { freshDb } from "./db-helper";

let db: Pool;
beforeEach(async () => {
  await db?.end();
  db = await freshDb({ seedData: false });
});
afterAll(async () => {
  await db?.end();
});

describe("registro y login", () => {
  it("registra, autentica y rechaza duplicados (sin importar mayúsculas)", async () => {
    await registerUser(db, { name: "Ana", email: "Ana@colima.tecnm.mx", password: "secreto123" });
    expect((await authenticate(db, "ana@colima.tecnm.mx", "secreto123"))?.role).toBe("student");
    expect(await authenticate(db, "ana@colima.tecnm.mx", "mala")).toBeNull();
    expect(await authenticate(db, "nadie@colima.tecnm.mx", "secreto123")).toBeNull();
    await expect(
      registerUser(db, { name: "Ana", email: "ANA@colima.tecnm.mx", password: "secreto123" }),
    ).rejects.toThrow(AuthError);
  });

  it("dos registros simultáneos con el mismo correo: solo uno entra", async () => {
    const attempt = () => registerUser(db, { name: "X", email: "x@colima.tecnm.mx", password: "secreto123" });
    const results = await Promise.allSettled([attempt(), attempt(), attempt()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) {
      if (r.status === "rejected") expect(r.reason).toBeInstanceOf(AuthError);
    }
  });

  it("solo acepta el dominio institucional", async () => {
    for (const email of ["bob@gmail.com", "bob@colima.tecnm.mx.evil.com", "bob@evilcolima.tecnm.mx"]) {
      await expect(registerUser(db, { name: "Bob", email, password: "secreto123" })).rejects.toThrow(AuthError);
    }
    const ok = await registerUser(db, { name: "Bob", email: "22460294@colima.tecnm.mx", password: "secreto123" });
    expect(ok.userId).toBeGreaterThan(0);
  });

  it("la cuenta se activa con el enlace, una sola vez y antes de que venza", async () => {
    const input = { name: "Ana", email: "ana@colima.tecnm.mx", password: "secreto123" };
    const now = 1_000_000;
    const first = await registerUser(db, input, undefined, now);
    expect((await authenticate(db, input.email, input.password))?.verified).toBe(false);
    expect(await verifyEmail(db, "token-falso", now)).toBe(false);
    expect(await verifyEmail(db, first.token, now + 25 * 3600 * 1000)).toBe(false);

    // reenvio: hay que esperar un minuto y el enlace anterior deja de servir
    expect(await renewVerification(db, first.userId, now + 1000)).toBeNull();
    await expect(registerUser(db, input, undefined, now + 1000)).rejects.toThrow(AuthError);
    const token = await renewVerification(db, first.userId, now + 61_000);
    expect(await verifyEmail(db, first.token, now + 62_000)).toBe(false);
    expect(await verifyEmail(db, token!, now + 62_000)).toBe(true);
    expect(await verifyEmail(db, token!, now + 62_000)).toBe(false);
    expect((await authenticate(db, input.email, input.password))?.verified).toBe(true);
    await expect(registerUser(db, input, undefined, now + 200_000)).rejects.toThrow("ya está registrado");
  });

  it("siempre registra como estudiante", async () => {
    const { userId: id } = await registerUser(db, { name: "Eve", email: "eve@colima.tecnm.mx", password: "secreto123" });
    const row = await one<{ role: string }>(db, "SELECT role FROM users WHERE id = ?", [id]);
    expect(row!.role).toBe("student");
  });
});

describe("sesiones", () => {
  it("crea, valida, expira y borra", async () => {
    const { userId: id } = await registerUser(db, { name: "Ana", email: "ana@colima.tecnm.mx", password: "secreto123" });
    const now = 1_000_000;
    const { token } = await createSession(db, id, now);
    expect((await getUserByToken(db, token, now + 1000))?.id).toBe(id);
    expect(await getUserByToken(db, token, now + 15 * 24 * 3600 * 1000)).toBeNull();
    expect(await getUserByToken(db, "token-falso", now)).toBeNull();
    await deleteSession(db, token);
    expect(await getUserByToken(db, token, now + 1000)).toBeNull();
  });

  it("no guarda el token en claro", async () => {
    const { userId: id } = await registerUser(db, { name: "Ana", email: "ana@colima.tecnm.mx", password: "secreto123" });
    const { token } = await createSession(db, id);
    const row = await one<{ token_hash: string }>(db, "SELECT token_hash FROM sessions");
    expect(row!.token_hash).not.toBe(token);
    expect(row!.token_hash).toHaveLength(64);
  });

  it("borrar un usuario elimina sus sesiones (cascada)", async () => {
    const { userId: id } = await registerUser(db, { name: "Ana", email: "ana@colima.tecnm.mx", password: "secreto123" });
    await createSession(db, id);
    await db.query("DELETE FROM users WHERE id = ?", [id]);
    const row = await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM sessions");
    expect(row!.n).toBe(0);
  });
});
