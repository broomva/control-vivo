import type { Decision, NivelAlerta } from "@control-vivo/ontology";

/**
 * Tres tratamientos que no dependen del color:
 *   bloqueo  → relleno sólido, glifo ✕, texto en mayúsculas
 *   revisión → borde continuo grueso, glifo !
 *   aviso    → borde punteado, glifo i
 */
const NIVELES: Record<
  NivelAlerta,
  { glifo: string; texto: string; clase: string }
> = {
  bloqueo: {
    glifo: "✕",
    texto: "BLOQUEO",
    clase: "bg-bloqueo text-white border-2 border-bloqueo",
  },
  revision: {
    glifo: "!",
    texto: "Revisión",
    clase: "bg-revision-tenue text-revision border-2 border-revision",
  },
  aviso: {
    glifo: "i",
    texto: "Aviso",
    clase: "bg-aviso-tenue text-aviso border-2 border-dashed border-aviso",
  },
};

export function InsigniaNivel({ nivel }: { nivel: NivelAlerta }) {
  const estilo = NIVELES[nivel];
  return (
    <span
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold ${estilo.clase}`}
    >
      <span aria-hidden className="font-mono">
        {estilo.glifo}
      </span>
      {estilo.texto}
    </span>
  );
}

const DECISIONES: Record<
  Decision,
  { glifo: string; texto: string; clase: string }
> = {
  permitido: {
    glifo: "✓",
    texto: "Permitido",
    clase: "bg-ok-tenue text-ok border-2 border-ok",
  },
  revision: {
    glifo: "!",
    texto: "En revisión",
    clase: "bg-revision-tenue text-revision border-2 border-revision",
  },
  bloqueado: {
    glifo: "✕",
    texto: "Bloqueado",
    clase: "bg-bloqueo text-white border-2 border-bloqueo",
  },
};

export function InsigniaDecision({
  decision,
  grande = false,
}: {
  decision: Decision;
  grande?: boolean;
}) {
  const estilo = DECISIONES[decision];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md font-semibold ${
        grande ? "h-10 px-4 text-lg" : "h-7 px-2.5 text-[13px]"
      } ${estilo.clase}`}
    >
      <span aria-hidden className="font-mono">
        {estilo.glifo}
      </span>
      {estilo.texto}
    </span>
  );
}

/** Marca lo que es de demostración o simulado. */
export function Etiqueta({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center rounded-md border border-dashed border-tinta-tenue px-2 font-mono text-[11px] uppercase tracking-wide text-tinta-suave">
      {children}
    </span>
  );
}
