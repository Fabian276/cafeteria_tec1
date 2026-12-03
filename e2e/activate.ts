import { expect, type Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import mysql from "mysql2/promise";

// las E2E no leen correos: ponen un token conocido en la base de pruebas y abren su enlace
export async function activate(page: Page, email: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD ?? "",
    database: "cafeteria_e2e",
  });
  try {
    await db.query("UPDATE users SET verify_token_hash = ? WHERE email = ?", [
      createHash("sha256").update(token).digest("hex"),
      email,
    ]);
  } finally {
    await db.end();
  }
  await page.goto(`/verificar?token=${token}`);
  await page.getByRole("button", { name: "Activar mi cuenta" }).click();
  await expect(page.getByText("¡Cuenta activada!")).toBeVisible();
}
