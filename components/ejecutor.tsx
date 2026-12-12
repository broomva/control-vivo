"use client";

import type { Modo, ResultadoAccion } from "@control-vivo/ontology";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AccionVista, GrupoPieza } from "@/lib/acciones";
import {
  armarPayload,
  type Campo,
  type Fuente,
  type Opcion,
  type Valores,
} from "@/lib/formulario";
import {
  type Ambito,
  almacenDelNavegador,
  crearLlavero,
  desenlaceDe,
  type Llavero,
} from "@/lib/idempotencia";
import { presentarResultado } from "@/lib/resultado";
import { ListaDatos } from "./datos";
import { InsigniaDecision, InsigniaNivel } from "./nivel";

type Respuesta =
  | { tipo: "resultado"; resultado: ResultadoAccion }
  | { tipo: "error"; codigo: string; mensaje: string };

const ENTRADA =
  "h-10 w-full rounded-lg border border-linea bg-superficie px-3 text-[15px] outline-none focus:border-tinta";

function Control({
  campo,
  valor,
  opciones,
  cambiar,
}: {
  campo: Campo;
  valor: string | boolean | undefined;
  opciones: Record<Fuente, Opcion[]>;
  cambiar: (valor: string | boolean) => void;
}) {
  const id = `campo-${campo.nombre || "entrada"}`;
  switch (campo.tipo) {
    case "booleano":
      return (
        <input
          id={id}
          type="checkbox"
          className="size-5"
          checked={valor === true}
          onChange={(e) => cambiar(e.target.checked)}
        />
      );
    case "opciones":
    case "referencia": {
      const lista =
        campo.tipo === "opciones"
          ? (campo.opciones ?? [])
          : campo.fuente
            ? opciones[campo.fuente]
            : [];
      return (
        <select
          id={id}
          className={ENTRADA}
          value={typeof valor === "string" ? valor : ""}
          onChange={(e) => cambiar(e.target.value)}
        >
          <option value="">
            {lista.length === 0 ? "— no hay filas todavía —" : "— elegir —"}
          </option>
          {lista.map((opcion) => (
            <option key={opcion.valor} value={opcion.valor}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
      );
    }
    case "textoLargo":
    case "json":
      return (
        <textarea
          id={id}
          rows={campo.tipo === "json" ? 4 : 3}
          className={`${ENTRADA} h-auto py-2 ${campo.tipo === "json" ? "font-mono text-[13px]" : ""}`}
          value={typeof valor === "string" ? valor : ""}
          onChange={(e) => cambiar(e.target.value)}
        />
      );
    default:
      return (
        <input
          id={id}
          type={campo.tipo === "fecha" ? "date" : "text"}
          inputMode={
            campo.tipo === "monto" || campo.tipo === "entero"
              ? "numeric"
              : campo.tipo === "numero"
                ? "decimal"
                : undefined
          }
          className={`${ENTRADA} ${campo.tipo === "monto" ? "cifra" : ""}`}
          value={typeof valor === "string" ? valor : ""}
          onChange={(e) => cambiar(e.target.value)}
        />
      );
  }
}

function Resultado({ respuesta }: { respuesta: Respuesta }) {
  if (respuesta.tipo === "error") {
    return (
      <div className="flex flex-col gap-1 rounded-ficha bg-tenue px-4 py-3">
        <span className="font-mono text-[12px] text-tinta-suave">
          {respuesta.codigo}
        </span>
        <p className="text-[15px]">{respuesta.mensaje}</p>
      </div>
    );
  }
  const r = respuesta.resultado;
  const p = presentarResultado(r);
  if (p.estado === "rechazada") {
    return (
      <div className="flex flex-col gap-2 rounded-ficha border-2 border-dashed border-tinta-tenue bg-tenue px-4 py-4">
        <span className="text-lg font-semibold">
          <span aria-hidden className="font-mono">
            ⊘{" "}
          </span>
          {p.titulo}
        </span>
        <p className="text-[15px]">{p.mensaje}</p>
        <span className="font-mono text-[12px] text-tinta-suave">
          {p.codigo} · {p.detalle}
        </span>
      </div>
    );
  }
  const bloqueado = r.decision === "bloqueado";
  return (
    <div
      className={`flex flex-col gap-4 rounded-ficha px-4 py-4 ${
        bloqueado
          ? "bg-bloqueo-tenue"
          : r.decision === "revision"
            ? "bg-revision-tenue"
            : "bg-ok-tenue"
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <InsigniaDecision decision={r.decision} grande />
        <span className="font-mono text-[12px] text-tinta-suave">
          {p.detalle}
        </span>
      </div>
      {p.bloqueo ? (
        <p className="text-[15px] font-medium">{p.bloqueo}</p>
      ) : null}
      {r.alertas.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {r.alertas.map((alerta, i) => (
            <li key={`${alerta.codigo}-${i}`} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <InsigniaNivel nivel={alerta.nivel} />
                <span className="font-mono text-[12px] text-tinta-suave">
                  {alerta.codigo}
                </span>
              </div>
              <p className="text-[15px]">{alerta.mensaje}</p>
              {alerta.datos ? <ListaDatos datos={alerta.datos} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <ListaDatos datos={r.datos} />
      {r.eventoId ? (
        <span className="font-mono text-[11px] text-tinta-tenue">
          evento {r.eventoId}
        </span>
      ) : null}
    </div>
  );
}

/** Cuánto protege la llave de un commit contra una repetición. */
type Proteccion = "recarga" | "pagina" | "ninguna";

const REINTENTO: Record<Proteccion, string> = {
  recarga:
    "Si reintentas sin cambiar los datos se usa la misma llave: no se duplica.",
  pagina:
    "Si reintentas en esta página sin cambiar los datos se usa la misma llave: no se duplica. Si recargas la página, esa llave se pierde.",
  ninguna:
    "Este intento no está protegido contra una repetición: el navegador no dejó guardar la llave.",
};

function Formulario({
  accion,
  opciones,
  ambito,
}: {
  accion: AccionVista;
  opciones: Record<Fuente, Opcion[]>;
  ambito: Ambito;
}) {
  const router = useRouter();
  const [valores, setValores] = useState<Valores>(() =>
    Object.fromEntries(
      accion.campos
        .filter((c) => c.porDefecto !== undefined)
        .map((c) => [c.nombre, c.porDefecto]),
    ),
  );
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enCurso, setEnCurso] = useState<Modo | null>(null);
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  const [sinProteccion, setSinProteccion] = useState(false);

  async function enviar(modo: Modo) {
    const armado = armarPayload(accion.campos, valores);
    if (!armado.ok) {
      setErrores(armado.errores);
      return;
    }
    setErrores({});
    setEnCurso(modo);
    setSinProteccion(false);
    // La llave de un commit la guarda lib/idempotencia, no este componente, y
    // solo se suelta con una decisión del servidor para esa misma llave.
    // Simular no guarda nada: siempre una llave nueva.
    let llavero: Llavero | null = null;
    let llave = "";
    let proteccion: Proteccion = "ninguna";
    const sinResultado = (codigo: string) => {
      setRespuesta({
        tipo: "error",
        codigo,
        mensaje:
          modo === "commit"
            ? `No sabemos si la acción quedó registrada. ${REINTENTO[proteccion]}`
            : "No se pudo completar la simulación.",
      });
    };
    try {
      llave = crypto.randomUUID();
      if (modo === "commit") {
        try {
          const { almacen, persistente } = almacenDelNavegador();
          const candidato = crearLlavero(almacen, ambito);
          llave = await candidato.llavePara(accion.id, armado.payload);
          llavero = candidato;
          proteccion = persistente ? "recarga" : "pagina";
        } catch {
          // Sin almacén: se envía igual, con la llave nueva y el aviso.
          setSinProteccion(true);
        }
      }
      const res = await fetch(`/api/actions/${encodeURIComponent(accion.id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          payload: armado.payload,
          mode: modo,
          idempotencyKey: llave,
        }),
      });
      const cuerpo = await res.json().catch(() => null);
      const esResultado = cuerpo && typeof cuerpo.decision === "string";
      const esError = cuerpo && typeof cuerpo.error?.codigo === "string";
      await llavero
        ?.registrar(accion.id, armado.payload, llave, desenlaceDe(cuerpo))
        .catch(() => undefined);
      if (esResultado) {
        setRespuesta({
          tipo: "resultado",
          resultado: cuerpo as ResultadoAccion,
        });
      } else if (esError) {
        setRespuesta({
          tipo: "error",
          codigo: cuerpo.error.codigo,
          mensaje:
            modo === "commit"
              ? `${cuerpo.error.mensaje ?? ""} ${REINTENTO[proteccion]}`
              : (cuerpo.error.mensaje ?? ""),
        });
      } else {
        sinResultado(`HTTP_${res.status}`);
      }
      if (modo === "commit") {
        router.refresh();
      }
    } catch {
      sinResultado("SIN_CONEXION");
    } finally {
      setEnCurso(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-semibold tracking-tight">
          {accion.titulo}
        </h2>
        <p className="text-[15px] text-tinta-suave">{accion.descripcion}</p>
        <span className="font-mono text-[12px] text-tinta-tenue">
          {accion.id}
        </span>
      </div>
      {accion.campos.length > 0 ? (
        <div className="flex flex-col gap-4">
          {accion.campos.map((campo) => (
            <div key={campo.nombre} className="flex flex-col gap-1.5">
              <label
                htmlFor={`campo-${campo.nombre || "entrada"}`}
                className="text-[14px] font-medium"
              >
                {campo.etiqueta}
                {campo.requerido ? (
                  ""
                ) : (
                  <span className="font-normal text-tinta-tenue">
                    {" "}
                    (opcional)
                  </span>
                )}
              </label>
              <Control
                campo={campo}
                valor={valores[campo.nombre]}
                opciones={opciones}
                cambiar={(valor) =>
                  setValores((v) => ({ ...v, [campo.nombre]: valor }))
                }
              />
              {errores[campo.nombre] ? (
                <span className="text-[13px] font-medium text-bloqueo">
                  ✕ {errores[campo.nombre]}
                </span>
              ) : campo.ayuda ? (
                <span className="text-[13px] text-tinta-tenue">
                  {campo.ayuda}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[14px] text-tinta-suave">
          Esta acción no pide datos.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={enCurso !== null}
          onClick={() => enviar("simulate")}
          className="h-10 rounded-full border border-linea bg-superficie px-5 text-[14px] font-semibold active:scale-[0.97] disabled:opacity-50"
        >
          {enCurso === "simulate" ? "Simulando…" : "Simular"}
        </button>
        <button
          type="button"
          disabled={enCurso !== null}
          onClick={() => enviar("commit")}
          className="h-10 rounded-full bg-tinta px-5 text-[14px] font-semibold text-white active:scale-[0.97] disabled:opacity-50"
        >
          {enCurso === "commit" ? "Confirmando…" : "Confirmar"}
        </button>
      </div>
      {sinProteccion ? (
        <output className="text-[14px] font-medium text-bloqueo">
          {REINTENTO.ninguna}
        </output>
      ) : null}
      {respuesta ? <Resultado respuesta={respuesta} /> : null}
    </div>
  );
}

export function Ejecutor({
  grupos,
  opciones,
  ambito,
}: {
  grupos: GrupoPieza<AccionVista>[];
  opciones: Record<Fuente, Opcion[]>;
  ambito: Ambito;
}) {
  const [elegida, setElegida] = useState<string | undefined>(
    grupos[0]?.acciones[0]?.id,
  );
  const accion = grupos
    .flatMap((g) => g.acciones)
    .find((a) => a.id === elegida);
  if (grupos.length === 0) {
    return (
      <p className="text-tinta-suave">Tu rol no tiene acciones disponibles.</p>
    );
  }
  return (
    <div className="grid gap-8 md:grid-cols-[15rem_1fr]">
      <nav aria-label="Acciones por pieza" className="flex flex-col gap-5">
        {grupos.map((grupo) => (
          <div key={grupo.pieza} className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-tinta-suave">
              {grupo.pieza}. {grupo.titulo}
            </span>
            {grupo.acciones.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setElegida(a.id)}
                aria-current={a.id === elegida ? "true" : undefined}
                className={`rounded-lg px-3 py-2 text-left text-[14px] ${
                  a.id === elegida
                    ? "bg-tinta font-semibold text-white"
                    : "hover:bg-tenue"
                }`}
              >
                {a.titulo}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {accion ? (
        <Formulario
          key={accion.id}
          accion={accion}
          opciones={opciones}
          ambito={ambito}
        />
      ) : null}
    </div>
  );
}
