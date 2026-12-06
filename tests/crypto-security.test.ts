import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { decryptText, encryptText, signOrderPayload, verifyOrderSignature } from "../lib/crypto-security";
import { createOrder, getOrder, verifyOrderSecurity } from "../lib/orders";
import { one, run, type Pool } from "../lib/sql";
import { freshDb } from "./db-helper";

let db: Pool;
let userId: number;

beforeEach(async () => {
  await db?.end();
  db = await freshDb();
  userId = (await run(db, "INSERT INTO users (name, email, password_hash) VALUES ('Ana', 'ana@tec.mx', 'x')")).insertId;
});

afterAll(async () => {
  await db?.end();
});

describe("criptografía, integridad y firmas digitales", () => {
  it("cifra y descifra notas sensibles con AES-256-GCM", () => {
    const plain = "Alergia a nuez, entregar en edificio A";
    const cipher = encryptText(plain);
    expect(cipher).toMatch(/^enc:v1:/);
    expect(cipher).not.toContain(plain);
    expect(decryptText(cipher)).toBe(plain);
  });

  it("almacena notas cifradas en MySQL y verifica integridad SHA-256 y firma Ed25519", async () => {
    const cafe = (await one<{ id: number }>(db, "SELECT id FROM products WHERE name = 'Café americano'"))!;
    const orderId = await createOrder(db, userId, [{ productId: cafe.id, quantity: 2 }], "Sin azúcar y sin lactosa");

    // En la BD cruda las notas están cifradas
    const rawOrder = (await one<{ notes: string }>(db, "SELECT notes FROM orders WHERE id = ?", [orderId]))!;
    expect(rawOrder.notes).toMatch(/^enc:v1:/);
    expect(rawOrder.notes).not.toContain("Sin azúcar");

    // Al leer con getOrder se descifran transparente
    const loaded = (await getOrder(db, orderId))!;
    expect(loaded.order.notes).toBe("Sin azúcar y sin lactosa");

    // Integridad y firma son válidas
    const check = (await verifyOrderSecurity(db, orderId))!;
    expect(check.notesEncrypted).toBe(true);
    expect(check.integrityValid).toBe(true);
    expect(check.signatureValid).toBe(true);
  });

  it("detecta manipulación no autorizada en la base de datos (integridad y firma fallan)", async () => {
    const cafe = (await one<{ id: number }>(db, "SELECT id FROM products WHERE name = 'Café americano'"))!;
    const orderId = await createOrder(db, userId, [{ productId: cafe.id, quantity: 2 }], "Nota original");

    // Simula un atacante modificando el total directamente en MySQL
    await run(db, "UPDATE orders SET total_cents = 100 WHERE id = ?", [orderId]);

    const check = (await verifyOrderSecurity(db, orderId))!;
    expect(check.integrityValid).toBe(false);
    expect(check.signatureValid).toBe(false);
  });

  it("rechaza firmas digitales falsificadas", () => {
    const payload = { orderId: 1, userId: 1, totalCents: 5000, integrityHash: "a".repeat(64) };
    const validSig = signOrderPayload(payload);
    expect(verifyOrderSignature(payload, validSig)).toBe(true);
    expect(verifyOrderSignature({ ...payload, totalCents: 100 }, validSig)).toBe(false);
    expect(verifyOrderSignature(payload, "firma-falsa-invalida")).toBe(false);
  });
});