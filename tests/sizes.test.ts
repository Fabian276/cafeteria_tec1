import { describe, expect, it } from "vitest";
import { parseSizes, readSizes } from "../lib/sizes";
import { cartSchema } from "../lib/validation";

describe("tamaños", () => {
  it("lee las filas del formulario y convierte precios a centavos", () => {
    const r = readSizes(["Chico", " Grande "], ["30", "45.50"]);
    expect(r).toEqual({
      ok: true,
      sizes: [
        { name: "Chico", priceCents: 3000 },
        { name: "Grande", priceCents: 4550 },
      ],
    });
  });

  it("rechaza nombres repetidos, vacíos, precios inválidos y menos de 2 tamaños", () => {
    expect(readSizes(["Chico", "chico"], ["30", "40"]).ok).toBe(false);
    expect(readSizes(["Chico", ""], ["30", "40"]).ok).toBe(false);
    expect(readSizes(["Chico", "Grande"], ["30", "abc"]).ok).toBe(false);
    expect(readSizes(["Chico", "Grande"], ["30", ""]).ok).toBe(false);
    expect(readSizes(["Chico"], ["30"]).ok).toBe(false);
    expect(readSizes(["A", "B", "C", "D", "E", "F"], ["1", "2", "3", "4", "5", "6"]).ok).toBe(false);
  });

  it("parseSizes ignora datos vacíos o dañados (tamaño único)", () => {
    expect(parseSizes(null)).toEqual([]);
    expect(parseSizes("")).toEqual([]);
    expect(parseSizes("no es json")).toEqual([]);
    expect(parseSizes('{"a":1}')).toEqual([]);
    expect(parseSizes('[{"name":"Chico","priceCents":3000},{"x":1}]')).toEqual([{ name: "Chico", priceCents: 3000 }]);
  });

  it("el carrito acepta líneas con o sin tamaño", () => {
    const r = cartSchema.parse([
      { productId: 1, quantity: 1 },
      { productId: 2, quantity: 2, size: "Grande" },
    ]);
    expect(r.map((l) => l.size)).toEqual(["", "Grande"]);
  });
});
