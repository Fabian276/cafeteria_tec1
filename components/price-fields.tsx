"use client";

import { useState } from "react";
import { MAX_SIZE_NAME, MAX_SIZES, type Size } from "@/lib/sizes";

type Row = { key: number; name: string; price: string };

// precio del producto: tamaño unico (un precio) o varios tamaños (nombre + precio cada uno)
export function PriceFields({
  idPrefix,
  initialPrice = "",
  initialSizes = [],
}: {
  idPrefix: string;
  initialPrice?: string;
  initialSizes?: Size[];
}) {
  const [mode, setMode] = useState<"unico" | "varios">(initialSizes.length > 0 ? "varios" : "unico");
  const [nextKey, setNextKey] = useState(10);
  const [rows, setRows] = useState<Row[]>(
    initialSizes.length > 0
      ? initialSizes.map((s, i) => ({ key: i, name: s.name, price: (s.priceCents / 100).toFixed(2) }))
      : [
          { key: 0, name: "Chico", price: "" },
          { key: 1, name: "Grande", price: "" },
        ],
  );

  return (
    <div className="grid gap-2 sm:col-span-2">
      <input type="hidden" name="sizeMode" value={mode} />
      <div>
        <span className="label">Tamaños</span>
        <div className="flex gap-2" role="group" aria-label="Tamaños del producto">
          <button
            type="button"
            aria-pressed={mode === "unico"}
            onClick={() => setMode("unico")}
            className={mode === "unico" ? "btn min-h-9 bg-brand px-3 text-brand-fg" : "btn-ghost min-h-9 px-3"}
          >
            Único
          </button>
          <button
            type="button"
            aria-pressed={mode === "varios"}
            onClick={() => setMode("varios")}
            className={mode === "varios" ? "btn min-h-9 bg-brand px-3 text-brand-fg" : "btn-ghost min-h-9 px-3"}
          >
            Varios tamaños
          </button>
        </div>
      </div>

      {mode === "unico" ? (
        <div>
          <label htmlFor={`${idPrefix}-price`} className="label">Precio (MXN)</label>
          <input
            id={`${idPrefix}-price`}
            name="price"
            inputMode="decimal"
            className="input"
            required
            defaultValue={initialPrice}
            placeholder="35.00"
          />
        </div>
      ) : (
        <div className="grid gap-2">
          {rows.map((r, i) => (
            <div key={r.key} className="flex items-center gap-2">
              <input
                name="sizeName"
                className="input"
                required
                maxLength={MAX_SIZE_NAME}
                defaultValue={r.name}
                placeholder="Nombre (Chico, Mediano…)"
                aria-label={`Nombre del tamaño ${i + 1}`}
              />
              <input
                name="sizePrice"
                inputMode="decimal"
                className="input !w-28 shrink-0"
                required
                defaultValue={r.price}
                placeholder="Precio"
                aria-label={`Precio del tamaño ${i + 1}`}
              />
              <button
                type="button"
                className="btn-ghost min-h-9 px-3"
                disabled={rows.length <= 2}
                aria-label={`Quitar tamaño ${i + 1}`}
                onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
              >
                ✕
              </button>
            </div>
          ))}
          {rows.length < MAX_SIZES && (
            <button
              type="button"
              className="btn-ghost min-h-9 justify-self-start px-3"
              onClick={() => {
                setRows([...rows, { key: nextKey, name: "", price: "" }]);
                setNextKey(nextKey + 1);
              }}
            >
              + Agregar tamaño
            </button>
          )}
        </div>
      )}
    </div>
  );
}
