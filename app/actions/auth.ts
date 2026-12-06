"use server";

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
import { loginSchema, registerSchema } from "@/lib/validation";
import { assertCsrfToken } from "@/lib/csrf";

export type FormState = { error?: string; message?: string } | undefined;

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
  const user = await authenticate(await getDb(), email, password);
  if (!user) {
    recordLoginFailure(email);
    return { error: "Correo o contraseña incorrectos." };
  }
  clearLoginFailures(email);
  if (!user.verified) {
    const token = await renewVerification(await getDb(), user.id);
    if (token && !(await deliverVerification(user.id, user.email, token))) return { error: SEND_ERROR };
    return {
      error: token
        ? "Tu cuenta aún no está activada. Te enviamos un enlace nuevo a tu correo."
        : "Tu cuenta aún no está activada. Revisa tu correo (y la carpeta de spam).",
    };
  }
  await startSession(user.id);
  redirect(user.role === "student" ? "/" : "/admin");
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