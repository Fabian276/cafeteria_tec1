"use client";

import { useEffect, useState } from "react";

let sharedPromise: Promise<string> | null = null;

function fetchCsrfToken(): Promise<string> {
  if (!sharedPromise) {
    sharedPromise = fetch("/api/csrf", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { csrfToken: "" }))
      .then((data: { csrfToken?: string }) => data.csrfToken ?? "")
      .catch(() => "")
      .finally(() => {
        sharedPromise = null;
      });
  }
  return sharedPromise;
}

export function CsrfInput() {
  const [token, setToken] = useState("");

  useEffect(() => {
    let active = true;
    fetchCsrfToken().then((t) => {
      if (active) setToken(t);
    });
    return () => {
      active = false;
    };
  }, []);

  return <input type="hidden" name="csrfToken" value={token} />;
}