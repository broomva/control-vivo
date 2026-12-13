"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { AlAcercarse } from "@/components/al-acercarse";

const Explorador = dynamic(
  () => import("./explorador").then((m) => m.Explorador),
  {
    loading: () => <p>Cargando relaciones…</p>,
  },
);

export function GrafoDiferido(props: ComponentProps<typeof Explorador>) {
  return (
    <AlAcercarse
      altura={520}
      aviso="Seguir el dinero · Grafo de actores y movimientos"
    >
      <Explorador {...props} />
    </AlAcercarse>
  );
}
