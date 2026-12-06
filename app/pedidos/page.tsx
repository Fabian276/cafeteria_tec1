import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getOrder, isActive, verifyOrderSecurity } from "@/lib/orders";
import { formatMXN } from "@/lib/money";
import { StatusBadge } from "@/components/status-badge";
import { AutoRefresh } from "@/components/auto-refresh";
import { ClearCart } from "@/components/clear-cart";
import { cancelMyOrderAction, cancelOrderItemAction } from "@/app/actions/orders";

export const metadata: Metadata = { title: "Pedido" };

export default function OrderPage({ params, searchParams }: PageProps<"/pedidos/[id]">) {
  return (
    <main className="mx-auto max-w-2xl">
      <Suspense fallback={<p className="text-muted">Cargando pedido…</p>}>
        <OrderDetail params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function OrderDetail({
  params,
  searchParams,
}: {
  params: PageProps<"/pedidos/[id]">["params"];
  searchParams: PageProps<"/pedidos/[id]">["searchParams"];
}) {
  const user = await requireUser();
  const { id } = await params;
  const { nuevo } = await searchParams;
  const orderId = Number(id);
  const db = await getDb();
  const found = Number.isInteger(orderId) ? await getOrder(db, orderId) : null;
  // pedido ajeno se trata como si no existiera
  if (!found || (found.order.user_id !== user.id && user.role === "student")) notFound();
  const { order, items } = found;
  const active = isActive(order.status);
  const security = await verifyOrderSecurity(db, order.id);

  return (
    <>
      {nuevo === "1" && <ClearCart />}
      {active && <AutoRefresh seconds={10} />}
      {nuevo === "1" && (
        <p role="status" className="mb-4 rounded-xl bg-ok/15 p-3 font-medium text-ok">
          ¡Pedido recibido! Te avisamos aquí cuando esté listo.
        </p>
      )}
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Pedido #{order.id}</h1>
        <StatusBadge status={order.status} />
      </div>
      <div className="card grid gap-3">
        <ul className="divide-y divide-border">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 py-2">
              <span className={i.cancelled ? "text-muted line-through" : undefined}>
                {i.quantity} × {i.name}
                {i.size && ` (${i.size})`}
              </span>
              <span className="flex items-center gap-3">
                {i.cancelled ? (
                  <span className="text-sm text-danger">Cancelado</span>
                ) : (
                  <>
                    <span>{formatMXN(i.quantity * i.unit_price_cents)}</span>
                    {/* snacks: se cancelan aunque el pedido ya este aceptado */}
                    {i.cancelable === 1 && active && order.user_id === user.id && (
                      <form action={cancelOrderItemAction}>
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="itemId" value={i.id} />
                        <button className="btn-danger" aria-label={`Cancelar ${i.name}`}>
                          Cancelar
                        </button>
                      </form>
                    )}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
        {order.notes && <p className="text-sm text-muted">Notas: {order.notes}</p>}
        <p className="flex justify-between text-lg font-semibold">
          <span>Total</span>
          <span>{formatMXN(order.total_cents)}</span>
        </p>
        <p className="text-sm text-muted">Pago en caja al recoger.</p>
        {/* boton de cancelar */}
        {order.status === "pendiente" && order.user_id === user.id && (
          <form action={cancelMyOrderAction}>
            <input type="hidden" name="orderId" value={order.id} />
            <button className="btn-danger">Cancelar pedido</button>
          </form>
        )}
      </div>

      {security && (
        <section aria-label="Verificación criptográfica" className="card mt-4 grid gap-2 text-sm">
          <h2 className="font-semibold">Seguridad y autenticidad del comprobante</h2>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">Cifrado de notas (AES-256-GCM):</span>
            <span className={security.notesEncrypted ? "font-medium text-ok" : "font-medium text-danger"}>
              {security.notesEncrypted ? "Protegido" : "Sin cifrar"}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">Integridad del pedido (SHA-256):</span>
            <span className={security.integrityValid ? "font-medium text-ok" : "font-medium text-danger"}>
              {security.integrityValid ? "Verificada (sin alteraciones)" : "Alteración detectada"}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">Firma digital (Ed25519):</span>
            <span className={security.signatureValid ? "font-medium text-ok" : "font-medium text-danger"}>
              {security.signatureValid ? "Firma auténtica" : "Firma no válida"}
            </span>
          </div>
          {security.storedHash && (
            <p className="break-all font-mono text-xs text-muted">
              Hash SHA-256: {security.storedHash}
            </p>
          )}
          {security.signaturePreview && (
            <p className="break-all font-mono text-xs text-muted">
              Firma Ed25519: {security.signaturePreview}
            </p>
          )}
        </section>
      )}

      <Link href="/pedidos" className="mt-4 inline-block text-sm text-brand underline">
        ← Todos mis pedidos
      </Link>
    </>
  );
}