"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Vuelve a leer la página en el servidor cada `cadaMs` milisegundos. */
export function Refrescar({
  cadaMs = 8000,
  leidoEn,
}: {
  cadaMs?: number;
  leidoEn: string;
}) {
  const router = useRouter();
  const [hora, setHora] = useState("");
  useEffect(() => {
    setHora(
      new Date(leidoEn).toLocaleTimeString("es-CO", {
        timeZone: "America/Bogota",
      }),
    );
  }, [leidoEn]);
  useEffect(() => {
    const intervalo = setInterval(() => router.refresh(), cadaMs);
    return () => clearInterval(intervalo);
  }, [router, cadaMs]);
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[12px] text-tinta-suave">
      <span aria-hidden className="size-1.5 rounded-full bg-ok" />
      En vivo · leído {hora || "…"} · cada {Math.round(cadaMs / 1000)} s
    </span>
  );
}
