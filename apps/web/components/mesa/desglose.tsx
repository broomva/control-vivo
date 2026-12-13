"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { type ComponentProps, useState, useTransition } from "react";

const Ruta = dynamic(() => import("./ruta").then((m) => m.Ruta), {
  loading: () => <p>Cargando diagrama…</p>,
});
type Datos = ComponentProps<typeof Ruta>;

export function Desglose({ cargar }: { cargar: () => Promise<Datos | null> }) {
  const [datos, guardar] = useState<Datos>();
  const [pendiente, iniciar] = useTransition();
  const [error, fallo] = useState(false);
  function consultar() {
    if (datos || pendiente) return;
    fallo(false);
    iniciar(async () => {
      try {
        const resultado = await cargar();
        if (resultado) guardar(resultado);
        else fallo(true);
      } catch {
        fallo(true);
      }
    });
  }
  return (
    <details
      id="ruta"
      className="mv-desglose"
      onToggle={(e) => {
        if (e.currentTarget.open) consultar();
      }}
    >
      <summary>Seguir el dinero por fuente, entidad y estado</summary>
      {pendiente && <p aria-live="polite">Consultando el flujo…</p>}
      {error && (
        <p role="alert">
          No se pudo cargar el flujo de este corte. Si el corte cambió,
          actualiza la página.{" "}
          <button type="button" className="mv-accion" onClick={consultar}>
            Reintentar
          </button>
        </p>
      )}
      {datos && <Ruta {...datos} />}
      <Link href="/atlas" prefetch={false}>
        Explorar por semana en el Atlas ↗
      </Link>
    </details>
  );
}
