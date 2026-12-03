import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyForm } from "@/components/verify-form";

export const metadata: Metadata = { title: "Activar cuenta" };

export default function VerifyPage({ searchParams }: PageProps<"/verificar">) {
  return (
    <main className="mx-auto max-w-sm">
      <h1 className="mb-4 text-2xl font-bold">Activar cuenta</h1>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Verify searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Verify({ searchParams }: { searchParams: PageProps<"/verificar">["searchParams"] }) {
  const { token } = await searchParams;
  return <VerifyForm token={typeof token === "string" ? token : ""} />;
}
