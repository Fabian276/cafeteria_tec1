"use client";

import { useState } from "react";
import { addToCart } from "@/lib/cart-store";
import { formatMXN } from "@/lib/money";
import type { Size } from "@/lib/sizes";

export function AddToCart(props: {
  productId: number;
  name: string;
  emoji: string;
  priceCents: number;
  maxQty: number;
  sizes?: Size[];
}) {
  const { sizes = [], ...product } = props;
  const [added, setAdded] = useState(false);
  const [selected, setSelected] = useState(sizes[0]?.name ?? "");
  const chosen = sizes.find((s) => s.name === selected);

  const button = (
    <button
      type="button"
      className="btn-primary"
      onClick={() => {
        addToCart({ ...product, size: chosen?.name ?? "", priceCents: chosen?.priceCents ?? product.priceCents });
        setAdded(true);
        setTimeout(() => setAdded(false), 1200);
      }}
    >
      {added ? "✓ Agregado" : "Agregar"}
    </button>
  );

  // tamaño unico: solo el boton
  if (sizes.length === 0) return button;

  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
      <div role="group" aria-label={`Tamaño de ${product.name}`} className="flex flex-wrap gap-2">
        {sizes.map((s) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={s.name === selected}
            onClick={() => setSelected(s.name)}
            className={
              s.name === selected
                ? "btn min-h-9 bg-brand px-3 text-brand-fg"
                : "btn min-h-9 border border-border bg-surface px-3 hover:bg-brand-soft"
            }
          >
            {s.name} · {formatMXN(s.priceCents)}
          </button>
        ))}
      </div>
      {button}
    </div>
  );
}
