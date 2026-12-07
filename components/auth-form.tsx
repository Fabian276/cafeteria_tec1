"use client";

import { useActionState } from "react";
import { verifyMfaLoginAction, type FormState } from "@/app/actions/auth";
import { CsrfInput } from "./csrf-input";

export function AuthForm({
  action,
  mode,
  emailDomain,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  mode: "login" | "register";
  emailDomain?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [mfaState, mfaFormAction, mfaPending] = useActionState(verifyMfaLoginAction, undefined);
  const register = mode === "register";

  const showMfaStep = mode === "login" && Boolean(state?.mfaRequired || mfaState?.mfaRequired);

  if (showMfaStep) {
    const activeError = mfaState?.error;
    const activeMessage = mfaState?.message ?? state?.message;
    return (
      <form action={mfaFormAction} className="card grid gap-4">
        <CsrfInput />
        <div>
          <label htmlFor="mfa-code" className="label">
            Código de verificación (2FA)
          </label>
          <input
            id="mfa-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            className="input text-center font-mono text-lg tracking-widest"
            required
          />
          <p className="mt-1 text-xs text-muted">
            Abre Google Authenticator, Microsoft Authenticator o Authy e ingresa el código de 6 dígitos.
          </p>
        </div>
        {activeError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {activeError}
          </p>
        )}
        {activeMessage && (
          <p role="status" className="rounded-xl bg-ok/15 p-3 text-sm font-medium text-ok">
            {activeMessage}
          </p>
        )}
        <button className="btn-primary" disabled={mfaPending}>
          {mfaPending ? "Verificando…" : "Verificar código"}
        </button>
      </form>
    );
  }

  return (
    <div className="grid gap-4">
      <form action={formAction} className="card grid gap-4">
        <CsrfInput />
        {register && (
          <div>
            <label htmlFor="name" className="label">
              Nombre
            </label>
            <input id="name" name="name" className="input" autoComplete="name" required minLength={2} />
          </div>
        )}
        <div>
          <label htmlFor="email" className="label">
            Correo
          </label>
          <input
            id="email"
            name="email"
            type="email"
            className="input"
            autoComplete="email"
            placeholder={emailDomain && `tunumerodecontrol@${emailDomain}`}
            required
          />
          {emailDomain && <p className="mt-1 text-xs text-muted">Solo correo institucional @{emailDomain}.</p>}
        </div>
        <div>
          <label htmlFor="password" className="label">
            Contraseña
          </label>
          <input
            id="password"
            name="password"
            type="password"
            className="input"
            autoComplete={register ? "new-password" : "current-password"}
            required
            minLength={register ? 8 : 1}
          />
          {register && <p className="mt-1 text-xs text-muted">Mínimo 8 caracteres.</p>}
        </div>
        {state?.error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {state.error}
          </p>
        )}
        {state?.message && (
          <p role="status" className="rounded-xl bg-ok/15 p-3 text-sm font-medium text-ok">
            {state.message}
          </p>
        )}
        <button className="btn-primary" disabled={pending}>
          {pending ? "Un momento…" : register ? "Crear cuenta" : "Entrar"}
        </button>
      </form>

      {!register && (
        <a href="/api/auth/oauth/start" className="btn-ghost w-full text-center">
          Continuar con SSO / OAuth2
        </a>
      )}
    </div>
  );
}