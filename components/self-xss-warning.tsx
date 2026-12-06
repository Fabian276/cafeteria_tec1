"use client";

import { useEffect } from "react";

let hasWarned = false;

export function SelfXssWarning() {
  useEffect(() => {
    if (hasWarned) return;
    hasWarned = true;

    console.log(
      "%c¡ALTO! (Self-XSS)",
      "color: #ef4444; font-size: 26px; font-weight: bold;",
    );
    console.warn(
      "Si alguien te pidió copiar y pegar código aquí para 'ganar algo', 'modificar pedidos' o 'hackear' una cuenta, es una estafa (Self-XSS) y puede comprometer tu sesión o datos.",
    );
  }, []);

  return null;
}