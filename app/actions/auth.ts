"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import {
  allowResend,
  authenticate,
  AuthError,
  clearLoginFailures,
  loginAllowed,
  recordLoginFailure,
  registerUser,
  renewVerification,
  verifyEmail,
  VERIFY_HOURS,
} from "@/lib/auth-core";
import { sendVerificationEmail } from "@/lib/mail";
import { endSession, startSession } from "@/lib/auth";
import { signMfaPendingJwt, verifyMfaPendingJwt } from "@/lib/jwt";
import { isUserMfaEnabled, verifyUserMfaCode } from "@/lib/mfa";
import { one } from "@/lib/sql";
import { loginSchema, registerSchema } from "@/lib/validation";
import { assertCsrfToken } from "@/lib/csrf";

const MFA_PENDING_COOKIE = "cafeteria_mfa_pending";

export type FormState = { error?: string; message?: string; mfaRequired?: boolean } | undefined;

async function deliverVerification(userId: number, email: string, token: string): Promise<boolean> {
  try {
    await sendVerificationEmail(email, token, VERIFY_HOURS);
    return true;
  } catch (e) {
    console.error("[correo] no se pudo enviar la confirmación:", e);
    await allowResend(await getDb(), userId);
    return false;
  }
}

const SEND_ERROR = "No pudimos enviar el correo de confirmación. Inténtalo de nuevo en unos minutos.";

export async function loginAction(_: FormState, formData: FormData): Promise<FormState> {
  if (!(await assertCsrfToken(formData))) {
    return { error: "Solicitud inválida (token CSRF faltante o no válido)." };
  }
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;

  if (!loginAllowed(email)) return { error: "Demasiados intentos. Espera unos minutos." };
  const db = await getDb();
  const user = await authenticate(db, email, password);
  if (!user) {
    recordLoginFailure(email);
    return { error: "Correo o contraseña incorrectos." };
  }
  clearLoginFailures(email);
  if (!user.verified) {
    const token = await renewVerification(db, user.id);
    if (token && !(await deliverVerification(user.id, user.email, token))) return { error: SEND_ERROR };
    return {
      error: token
        ? "Tu cuenta aún no está activada. Te enviamos un enlace nuevo a tu correo."
        : "Tu cuenta aún no está activada. Revisa tu correo (y la carpeta de spam).",
    };
  }

  if (await isUserMfaEnabled(db, user.id)) {
    const pendingJwt = await signMfaPendingJwt(user.id);
    (await cookies()).set(MFA_PENDING_COOKIE, pendingJwt, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 300,
    });
    return {
      mfaRequired: true,
      message: "Ingresa el código de 6 dígitos de tu aplicación autenticadora.",
    };
  }

  await startSession(user.id);
  redirect(user.role === "student" ? "/" : "/admin");
}

export async function verifyMfaLoginAction(_: FormState, formData: FormData): Promise<FormState> {
  if (!(await assertCsrfToken(formData))) {
    return { mfaRequired: true, error: "Solicitud inválida (token CSRF faltante o no válido)." };
  }

  const store = await cookies();
  const pendingToken = store.get(MFA_PENDING_COOKIE)?.value;
  if (!pendingToken) {
    return { error: "La verificación en dos pasos expiró. Inicia sesión nuevamente." };
  }

  const userId = await verifyMfaPendingJwt(pendingToken);
  if (!userId) {
    store.delete(MFA_PENDING_COOKIE);
    return { error: "La verificación en dos pasos expiró. Inicia sesión nuevamente." };
  }

  const code = String(formData.get("code") ?? "").trim();
  const db = await getDb();
  const valid = await verifyUserMfaCode(db, userId, code);
  if (!valid) {
    return {
      mfaRequired: true,
      error: "Código de 6 dígitos incorrecto. Inténtalo de nuevo.",
    };
  }

  store.delete(MFA_PENDING_COOKIE);
  const row = await one<{ role: string }>(db, "SELECT role FROM users WHERE id = ?", [userId]);
  await startSession(userId);
  redirect(row?.role === "student" ? "/" : "/admin");
}

export async function registerAction(_: FormState, formData: FormData): Promise<FormState> {
  if (!(await assertCsrfToken(formData))) {
    return { error: "Solicitud inválida (token CSRF faltante o no válido)." };
  }
  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  let created: { userId: number; token: string };
  try {
    created = await registerUser(await getDb(), parsed.data);
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  const { email } = parsed.data;
  if (!(await deliverVerification(created.userId, email, created.token))) return { error: SEND_ERROR };
  return { message: `Te enviamos un correo a ${email}. Abre el enlace para activar tu cuenta.` };
}

export async function verifyEmailAction(_: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  if (!(await verifyEmail(await getDb(), token))) {
    return { error: "El enlace no es válido, ya se usó o venció. Intenta entrar para recibir uno nuevo." };
  }
  return { message: "¡Cuenta activada! Ya puedes entrar." };
}

export async function logoutAction(formData: FormData): Promise<void> {
  if (!(await assertCsrfToken(formData))) return;
  await endSession();
  redirect("/");
}