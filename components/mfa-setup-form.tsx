"use client";

import { useActionState } from "react";
import { enableMfaAction } from "@/app/actions/mfa";
import { CsrfInput } from "./csrf-input";

export function MfaSetupForm({ secret }: { secret: string }) {
  const [state, formAction, pending] = useActionState(enableMfaAction, undefined);

  return (
    <form action={formAction} className="grid gap-3">
      <CsrfInput />
      <input type="hidden" name="secret" value={secret} />
      <div>
        <label htmlFor="setup-code" className="label">
          Código de 6 dígitos para confirmar
        </label>
        <input
          id="setup-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          placeholder="123456"
          className="input font-mono tracking-widest"
          required
        />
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
        {pending ? "Activando…" : "Activar verificación en dos pasos"}
      </button>
    </form>
  );
}