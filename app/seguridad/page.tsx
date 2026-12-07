import type { Metadata } from "next";
import { Suspense } from "react";
import QRCode from "qrcode";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { buildOtpAuthUri, generateTotpSecret, isUserMfaEnabled } from "@/lib/mfa";
import { disableMfaAction } from "@/app/actions/mfa";
import { CsrfInput } from "@/components/csrf-input";
import { MfaSetupForm } from "@/components/mfa-setup-form";

export const metadata: Metadata = { title: "Seguridad y 2FA" };

export default function SecurityPage() {
  return (
    <main className="mx-auto max-w-xl">
      <h1 className="mb-4 text-2xl font-bold">Seguridad de la cuenta (MFA)</h1>
      <Suspense fallback={<p className="text-muted">Cargando configuración…</p>}>
        <SecurityContent />
      </Suspense>
    </main>
  );
}

async function SecurityContent() {
  const user = await requireUser();
  const enabled = await isUserMfaEnabled(await getDb(), user.id);

  if (enabled) {
    return (
      <section className="card grid gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Autenticación multifactor (TOTP)</h2>
          <span className="rounded-full bg-ok/15 px-3 py-1 text-xs font-semibold text-ok">Activado</span>
        </div>
        <p className="text-sm text-muted">
          Tu cuenta ({user.email}) está protegida con verificación en dos pasos. Cada vez que inicies sesión se
          solicitará el código temporal de 6 dígitos de tu aplicación autenticadora.
        </p>
        <form action={disableMfaAction}>
          <CsrfInput />
          <button className="btn-danger">Desactivar MFA</button>
        </form>
      </section>
    );
  }

  const secret = generateTotpSecret();
  const otpauthUri = buildOtpAuthUri({ secret, email: user.email });
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 200, margin: 1 });

  return (
    <section className="card grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Configurar verificación en dos pasos (TOTP)</h2>
        <span className="rounded-full bg-warn/15 px-3 py-1 text-xs font-semibold text-warn">Inactivo</span>
      </div>
      <p className="text-sm text-muted">
        Escanea el código QR con Google Authenticator, Microsoft Authenticator o Authy, o ingresa la clave manual.
      </p>
      <div className="flex flex-col items-center gap-3 rounded-xl border border-border p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={qrDataUrl}
          alt="Código QR TOTP para aplicación autenticadora"
          width={200}
          height={200}
          className="rounded-lg bg-white p-2"
        />
        <div className="text-center">
          <p className="text-xs text-muted">Clave secreta manual (Base32):</p>
          <p className="mt-1 select-all font-mono text-sm font-semibold tracking-wider">{secret}</p>
        </div>
      </div>
      <MfaSetupForm secret={secret} />
    </section>
  );
}