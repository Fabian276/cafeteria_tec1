"use client";

import { useSyncExternalStore } from "react";

export type CartItem = {
  productId: number;
  size: string; // "" = tamaño unico
  name: string;
  emoji: string;
  priceCents: number;
  quantity: number;
  maxQty: number; // tope por stock o 20
};

const KEY = "cafeteria_cart_v1";
const EMPTY: CartItem[] = [];
let cache: { raw: string | null; items: CartItem[] } = { raw: null, items: EMPTY };
const listeners = new Set<() => void>();

function read(): CartItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === cache.raw) return cache.items;
    const parsed = raw ? (JSON.parse(raw) as CartItem[]) : EMPTY;
    // carritos guardados antes de los tamaños no traen "size"
    const items = Array.isArray(parsed) ? parsed.map((i) => ({ ...i, size: i.size ?? "" })) : EMPTY;
    cache = { raw, items };
    return cache.items;
  } catch {
    return EMPTY;
  }
}

function write(items: CartItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // sin localStorage, el carrito solo vive en memoria
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useCart() {
  const items = useSyncExternalStore(subscribe, read, () => EMPTY);
  return {
    items,
    count: items.reduce((n, i) => n + i.quantity, 0),
    totalCents: items.reduce((n, i) => n + i.quantity * i.priceCents, 0),
  };
}

// la misma bebida en otro tamaño es otra linea del carrito
const same = (a: { productId: number; size: string }, b: { productId: number; size: string }) =>
  a.productId === b.productId && a.size === b.size;

export function addToCart(item: Omit<CartItem, "quantity">) {
  const items = read();
  if (items.some((i) => same(i, item))) {
    write(items.map((i) => (same(i, item) ? { ...i, ...item, quantity: Math.min(i.quantity + 1, item.maxQty) } : i)));
  } else {
    write([...items, { ...item, quantity: 1 }]);
  }
}

export function setQuantity(productId: number, size: string, quantity: number) {
  const items = read();
  const line = { productId, size };
  if (quantity <= 0) return write(items.filter((i) => !same(i, line)));
  write(items.map((i) => (same(i, line) ? { ...i, quantity: Math.min(quantity, i.maxQty) } : i)));
}

export function clearCart() {
  write(EMPTY);
}
