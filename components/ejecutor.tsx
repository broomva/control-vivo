"use client";

import type { Modo } from "@control-vivo/ontology";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AccionVista, GrupoPieza } from "@/lib/acciones";
import { enviarAccion, type Respuesta } from "@/lib/envio";
import {
  armarPayload,
  type Campo,
  type Fuente,
  type Opcion,
  type Valores,
} from "@/lib/formulario";
import type { Ambito } from "@/lib/idempotencia";
import { presentarResultado } from "@/lib/resultado";
import { etiquetaRues } from "@/lib/verificacion-proveedor";
import { ITEMS_REFERENCIA } from "@/packages/kernel/src/precios/catalogo";
import { DESCRIPCIONES_POR_ITEM } from "@/packages/kernel/src/precios/descripciones";
import { ListaDatos } from "./datos";
import { InsigniaDecision, InsigniaNivel } from "./nivel";

const ENTRADA =
  "h-10 w-full rounded-lg border border-linea bg-superficie px-3 text-[15px] outline-none focus:border-tinta";

const sugerencias = ITEMS_REFERENCIA.flatMap(({ clave, nombre }) =>
  DESCRIPCIONES_POR_ITEM[clave].map((descripcion) => ({ nombre, descripcion })),
);

function Control({
  catalogo,
  campo,
  valor,
  opciones,
  cambiar,
}: {
  catalogo: boolean;
  campo: Campo;
  valor: string | boolean | undefined;
  opciones: Record<Fuente, Opcion[]>;
  cambiar: (valor: string | boolean) => void;
}) {
  const id = `campo-${campo.nombre || "entrada"}`;
  if (catalogo)
    return (
      <>
        <input
          id={id}
          type="text"
          list="opciones-concepto"
          aria-describedby="ayuda-catalogo"
          className={ENTRADA}
          value={typeof valor === "string" ? valor : ""}
          onChange={(e) => cambiar(e.target.value)}
        />
        <datalist id="opciones-concepto">
          {sugerencias.map(({ nombre, descripcion }) => (
            <option key={descripcion} label={nombre} value={descripcion} />
          ))}
        </datalist>
        <span id="ayuda-catalogo" className="text-[13px] text-tinta-suave">
          Elige una descripción del catálogo para consultar el precio de
          referencia. También puedes escribir otro concepto.
        </span>
      </>
    );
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
      {r.actionId === "proveedor.inscribir" &&
      typeof r.datos.proveedorId === "string" ? (
        <p className="font-medium">{etiquetaRues(r.datos.verificacion)}</p>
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

  async function enviar(modo: Modo) {
    const armado = armarPayload(accion.campos, valores);
    if (!armado.ok) {
      setErrores(armado.errores);
      return;
    }
    setErrores({});
    // La llave de idempotencia la maneja lib/idempotencia, vía lib/envio.
    await enviarAccion(
      { accionId: accion.id, payload: armado.payload, modo, ambito },
      { setEnCurso, setRespuesta, alConfirmar: () => router.refresh() },
    );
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
                catalogo={
                  accion.id === "asignacion.crear" &&
                  campo.nombre === "concepto"
                }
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
