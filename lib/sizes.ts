import { parsePriceToCents } from "./money";

// un producto sin tamaños es de tamaño unico y usa su price_cents
export type Size = { name: string; priceCents: number };

export const MAX_SIZES = 5;
export const MAX_SIZE_NAME = 20;

// lo guardado en products.sizes (JSON); cualquier cosa rara cuenta como tamaño unico
export function parseSizes(raw: string | null | undefined): Size[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (s): s is Size => typeof s?.name === "string" && Number.isInteger(s?.priceCents) && s.priceCents >= 0,
    );
  } catch {
    return [];
  }
}

// valida las filas "nombre + precio" del formulario del panel
export function readSizes(
  names: string[],
  prices: string[],
): { ok: true; sizes: Size[] } | { ok: false; error: string } {
  const sizes: Size[] = [];
  for (const [i, rawName] of names.entries()) {
    const name = rawName.trim();
    const priceCents = parsePriceToCents(prices[i] ?? "");
    if (!name || name.length > MAX_SIZE_NAME) {
      return { ok: false, error: `Cada tamaño necesita un nombre de hasta ${MAX_SIZE_NAME} letras.` };
    }
    if (!prices[i]?.trim() || priceCents === null) return { ok: false, error: `Precio no válido en el tamaño ${name}.` };
    if (sizes.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      return { ok: false, error: `El tamaño ${name} está repetido.` };
    }
    sizes.push({ name, priceCents });
  }
  if (sizes.length < 2 || sizes.length > MAX_SIZES) {
    return { ok: false, error: `Agrega de 2 a ${MAX_SIZES} tamaños, o elige tamaño único.` };
  }
  return { ok: true, sizes };
}
