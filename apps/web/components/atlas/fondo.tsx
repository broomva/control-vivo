"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AvisoReproduccion } from "@/components/mesa/aviso-reproduccion";
import { comprometido, esLectura, redFondo } from "@/lib/atlas/fondo";
import type { LecturaFondo } from "@/lib/atlas/sismo";
import { formatearFecha } from "@/lib/formato";
import { Pesos } from "./base";
import { Diagrama, Selector, useDiagrama } from "./diagrama";

const intervalo = 5000;
type Lecturas = { actual: LecturaFondo; anterior?: LecturaFondo };
export function Fondo({ conReproduccion }: { conReproduccion: boolean }) {
  const [lecturas, guardar] = useState<Lecturas>();
  const [error, fallo] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const abortar = new AbortController();
    let anterior: LecturaFondo | undefined;
    let ocupado = false;
    let fin: ReturnType<typeof setTimeout>;
    async function leer() {
      if (ocupado || document.hidden) return;
      ocupado = true;
      try {
        const r = await fetch("/api/lecturas/flujo", {
          cache: "no-store",
          signal: abortar.signal,
        });
        if (r.status === 401) {
          router.replace("/entrar");
          return;
        }
        if (!r.ok) throw new Error();
        const actual: unknown = await r.json();
        if (abortar.signal.aborted) return;
        if (!esLectura(actual)) {
          clearTimeout(fin);
          anterior = undefined;
          guardar(undefined);
          fallo(true);
          return;
        }
        fallo(false);
        if (anterior?.ultimoEvento === actual.ultimoEvento) return;
        guardar({ actual, anterior });
        if (anterior) {
          router.refresh();
          clearTimeout(fin);
          fin = setTimeout(() => guardar({ actual }), 1600);
        }
        anterior = actual;
      } catch {
        if (!abortar.signal.aborted) fallo(true);
      } finally {
        ocupado = false;
      }
    }
    void leer();
    document.addEventListener("visibilitychange", leer);
    const reloj = setInterval(leer, intervalo);
    return () => {
      clearTimeout(fin);
      document.removeEventListener("visibilitychange", leer);
      clearInterval(reloj);
      abortar.abort();
    };
  }, [router]);
  if (!lecturas)
    return (
      <p aria-live="polite">
        {error
          ? "El flujo del fondo no está disponible. Se volverá a consultar."
          : "Consultando el fondo…"}
      </p>
    );
  if (comprometido(lecturas.actual) === "0")
    return <p aria-live="polite">Aún no hay compromisos en este fondo.</p>;
  return (
    <>
      {error && (
        <p aria-live="polite">Sin conexión. Se conserva la última lectura.</p>
      )}
      <FlujoFondo {...lecturas} conReproduccion={conReproduccion} />
    </>
  );
}
function FlujoFondo({
  actual,
  anterior,
  conReproduccion,
}: Lecturas & { conReproduccion: boolean }) {
  const [seleccion, elegir] = useState("");
  const red = useMemo(() => redFondo(actual, anterior), [actual, anterior]);
  const vista = useDiagrama(red, actual.capas, seleccion);
  const total = comprometido(actual);
  const pagado =
    actual.nodos.find((n) => n.id === "etapa:pagado")?.valorCop ?? "0";
  const disponible =
    actual.nodos.find((n) => n.id === "etapa:disponible")?.valorCop ?? "0";
  return (
    <>
      <div className="herramientas">
        <span>
          {formatearFecha(actual.actualizadoEn)} · Consulta cada{" "}
          {intervalo / 1000} s
        </span>
        <Selector
          capas={actual.capas}
          red={red}
          seleccion={vista.foco?.id ?? ""}
          elegir={elegir}
        />
      </div>
      {conReproduccion && <AvisoReproduccion />}
      <div className="resumen-fondos">
        <div>
          Total comprometido
          <strong>
            <Pesos valor={total} />
          </strong>
        </div>
        <div>
          Disponible en la Mesa
          <strong>
            <Pesos valor={disponible} />
          </strong>
        </div>
        <div>
          Pagado por la Mesa
          <strong className="ok">
            <Pesos valor={pagado} />
          </strong>
        </div>
        {vista.foco && (
          <div>
            {vista.foco.etiqueta}
            <strong>
              <Pesos valor={vista.foco.valorCop} />
            </strong>
          </div>
        )}
      </div>
      <Diagrama vista={vista} total={total} elegir={elegir} />
      <p className="nota">
        El fondo reúne los aportes. Las conexiones muestran los montos por etapa
        y no permiten atribuir un pago a un aporte específico. Los puntos
        indican cambios desde la lectura anterior.
      </p>
    </>
  );
}
