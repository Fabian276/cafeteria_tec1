"use client";

import Link from "next/link";
import { useActionState } from "react";
import { verifyEmailAction } from "@/app/actions/auth";

// se activa con un boton: los filtros de correo abren los enlaces solos
export function VerifyForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(verifyEmailAction, undefined);
  return (
    <form action={formAction} className="card grid gap-4">
      <input type="hidden" name="token" value={token} />
      {state?.error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      {state?.message ? (
        <p role="status" className="rounded-xl bg-ok/15 p-3 text-sm font-medium text-ok">
          {state.message}
        </p>
      ) : (
        <button className="btn-primary" disabled={pending}>
          {pending ? "Un momento…" : "Activar mi cuenta"}
        </button>
      )}
      <Link href="/login" className="text-center text-sm font-medium text-brand underline">
        Ir a entrar
      </Link>
    </form>
  );
}
