"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { assertCsrfToken } from "@/lib/csrf";
import { getDb } from "@/lib/db";
import { base32Decode, disableUserMfa, enableUserMfa } from "@/lib/mfa";
import type { FormState } from "./auth";

export async function enableMfaAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!(await assertCsrfToken(formData))) {
    return { error: "Solicitud inválida (token CSRF faltante o no válido)." };
  }

  const secret = String(formData.get("secret") ?? "").trim().toUpperCase();
  const code = String(formData.get("code") ?? "").trim();

  if (!base32Decode(secret) || secret.length < 16) {
    return { error: "La clave secreta TOTP no es válida." };
  }

  const ok = await enableUserMfa(await getDb(), user.id, secret, code);
  if (!ok) {
    return { error: "El código de 6 dígitos no coincide. Verifica la hora de tu dispositivo e inténtalo de nuevo." };
  }

  revalidatePath("/seguridad");
  return { message: "Autenticación multifactor (MFA / TOTP) activada correctamente." };
}

export async function disableMfaAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!(await assertCsrfToken(formData))) return;

  await disableUserMfa(await getDb(), user.id);
  revalidatePath("/seguridad");
}