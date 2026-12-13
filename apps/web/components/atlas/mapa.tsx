"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type cobertura,
  type pagosInformados,
  textoCobertura,
} from "@/lib/atlas/fondos";
import type { Lugar } from "@/lib/atlas/sismo";
import { puntoMunicipio } from "@/lib/atlas/territorio";
import {
  formatearCop,
  formatearPorcentaje,
  limitarBps,
  proporcionBps,
} from "@/lib/formato";
import { coloresLienzo, observarTema, usePausa } from "./base";
import {
  camara,
  contornos,
  dibujar,
  distribuir,
  pais,
  posicion,
  tierra,
} from "./globo";

type Sede = Lugar & {
  pagos: ReturnType<typeof pagosInformados>;
  alcance: ReturnType<typeof cobertura>;
};
const epicentro = puntoMunicipio("27660");
const vistas = [
  ["Globo", 0],
  ["Colombia", pais],
  ["Detalle", 1],
] as const;
const duracion = 6500;

function marcadores(lista: Sede[]) {
  const maximo = lista[0]?.valorCop ?? "0";
  return lista.flatMap((t) => {
    const p = puntoMunicipio(t.divipola);
    if (!p) return [];
    const bps = t.pagos.avance;
    const descripcion = [
      t.municipio,
      formatearCop(t.valorCop),
      bps === null
        ? "Avance del pago · Sin información"
        : `${formatearPorcentaje(bps)} pagado`,
      t.alcance && textoCobertura(t.alcance.pagos, t.alcance.total),
    ]
      .filter(Boolean)
      .join(" · ");
    return [
      {
        codigo: t.divipola,
        nombre: t.municipio
          .toLocaleLowerCase("es")
          .replace(/(^|\s)\p{L}/gu, (letra) => letra.toUpperCase())
          .replace(/ De /g, " de ")
          .replace(/ Del /g, " del "),
        p: posicion(p),
        descripcion,
        radio: Math.sqrt(proporcionBps(t.valorCop, maximo) / 10000),
        color:
          bps === null
            ? "var(--superficie)"
            : `color-mix(in oklab, var(--tinta) ${limitarBps(bps) / 100}%, var(--tinta-tenue))`,
        sinPago: bps === null,
      },
    ];
  });
}

async function geometria(ruta: string, signal: AbortSignal) {
  const res = await fetch(`/geo/${ruta}`, { signal });
  if (!res.ok) throw Error(ruta);
  return res;
}
function useTrazado(camaraActual: ReturnType<typeof camara>) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [puntos, setPuntos] = useState<ReturnType<typeof tierra>>([]);
  const [zonas, setZonas] = useState<ReturnType<typeof contornos>>([]);
  const [error, fallo] = useState(false);
  useEffect(() => {
    const controlador = new AbortController();
    const { signal } = controlador;
    geometria("tierra.bin", signal)
      .then((r) => r.arrayBuffer())
      .then((b) => setPuntos(tierra(new Uint8Array(b))))
      .catch(() => !signal.aborted && fallo(true));
    geometria("colombia.json", signal)
      .then((r) => r.json())
      .then((d) => setZonas(contornos(d)))
      .catch(() => !signal.aborted && fallo(true));
    return () => controlador.abort();
  }, []);
  const [color, paleta] = useState<ReturnType<typeof coloresLienzo>>();
  useLayoutEffect(() => {
    const canvas = lienzo.current;
    if (!canvas) return;
    const actualizar = () => paleta(() => coloresLienzo(canvas));
    actualizar();
    return observarTema(actualizar);
  }, []);
  useLayoutEffect(() => {
    const canvas = lienzo.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !color || !camaraActual.cx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(camaraActual.cx * 2 * dpr),
      h = Math.round(camaraActual.cy * 2 * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dibujar(ctx, camaraActual, puntos, zonas, color);
  }, [camaraActual, puntos, zonas, color]);
  return { lienzo, error, listo: puntos.length > 0 && zonas.length > 0 };
}

export function Mapa({
  lista,
  seleccion,
  elegir,
}: {
  lista: Sede[];
  seleccion?: string;
  elegir: (codigo: string) => void;
}) {
  const pausa = usePausa();
  const [viaje, reproducir] = useState(true);
  const [t, ir] = useState(0);
  const [[ancho, alto], medir] = useState([0, 0]);
  const [resaltado, resaltar] = useState("");
  const sedes = useMemo(() => marcadores(lista), [lista]);
  const cam = useMemo(
    () =>
      camara(
        ancho,
        alto,
        t === 0 && (pausa || !viaje) ? 0.3 : t,
        seleccion ? puntoMunicipio(seleccion) : undefined,
      ),
    [ancho, alto, t, seleccion, pausa, viaje],
  );
  const { lienzo, listo, error } = useTrazado(cam);
  useLayoutEffect(() => {
    const canvas = lienzo.current;
    if (!canvas) return;
    const observador = new ResizeObserver(([entrada]) =>
      medir([entrada.contentRect.width, entrada.contentRect.height]),
    );
    observador.observe(canvas);
    return () => observador.disconnect();
  }, [lienzo]);

  const tiempo = useRef(0);
  const animando = viaje && !pausa && listo && ancho > 0;
  useEffect(() => {
    if (!animando) return;
    let cuadro = 0;
    let previo = performance.now();
    function paso(ahora: number) {
      tiempo.current += Math.max(0, Math.min(64, ahora - previo));
      previo = ahora;
      const avance = Math.min(1, tiempo.current / duracion);
      ir(avance);
      if (avance < 1) cuadro = requestAnimationFrame(paso);
      else reproducir(false);
    }
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [animando]);

  const mostrar = useCallback((valor: number) => {
    reproducir(false);
    tiempo.current = valor * duracion;
    ir(valor);
  }, []);
  const anterior = useRef(seleccion);
  useLayoutEffect(() => {
    if (anterior.current !== seleccion) {
      anterior.current = seleccion;
      mostrar(1);
    }
  }, [seleccion, mostrar]);

  const visibles = sedes
    .map((s) => {
      const { x, y } = cam.proyectar(s.p);
      const r =
        1.6 +
        cam.mapa * 1.3 +
        s.radio * (1.6 + cam.mapa * 5 + cam.detalle * 2.5);
      return { ...s, x, y, r };
    })
    .filter(
      (p) => !ancho || (p.x >= 0 && p.x <= ancho && p.y >= 0 && p.y <= alto),
    );
  const activa = visibles.find((s) => s.codigo === seleccion);
  const foco =
    (!animando && visibles.find((s) => s.codigo === resaltado)) || activa;
  const punto = epicentro && cam.proyectar(posicion(epicentro));
  const origen =
    punto && punto.x > 0 && punto.x < ancho && punto.y > 0 && punto.y < alto
      ? punto
      : undefined;

  return (
    <div className="trama mapa contratos">
      <canvas
        ref={lienzo}
        aria-label="Globo y límites departamentales de Colombia. Las cabeceras se pueden consultar en el selector de municipio."
      />
      <div className="control-mapa vidrio">
        {vistas.map(([nombre, valor]) => (
          <button
            type="button"
            key={nombre}
            aria-pressed={t === valor && !animando}
            onClick={() => mostrar(valor)}
          >
            {nombre}
          </button>
        ))}
        {!pausa && !error && (
          <button
            type="button"
            disabled={!listo}
            onClick={() => {
              if (!viaje && (t === 1 || t === pais)) mostrar(0);
              reproducir(!viaje);
            }}
          >
            {viaje
              ? "Pausar"
              : t > 0 && t < 1 && t !== pais
                ? "Continuar"
                : "Recorrer"}
          </button>
        )}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: Los botones se proyectan sobre el globo en coordenadas SVG. */}
      <svg role="group" aria-label="Municipios de las entidades contratantes">
        {visibles.map((s) => (
          // biome-ignore lint/a11y/useSemanticElements: Cada cabecera también está en el selector de municipios.
          <circle
            key={s.codigo}
            role="button"
            tabIndex={0}
            aria-pressed={seleccion === s.codigo}
            aria-label={s.descripcion}
            cx={ancho ? s.x : undefined}
            cy={ancho ? s.y : undefined}
            r={ancho ? s.r : 0}
            fill={s.color}
            stroke={
              s.sinPago || seleccion === s.codigo
                ? "var(--tinta)"
                : "var(--superficie)"
            }
            strokeWidth={cam.mapa * (seleccion === s.codigo ? 1.6 : 0.8)}
            onMouseEnter={() => resaltar(s.codigo)}
            onMouseLeave={() => resaltar("")}
            onFocus={() => {
              reproducir(false);
              resaltar(s.codigo);
            }}
            onBlur={() => resaltar("")}
            onClick={() => {
              elegir(s.codigo);
              mostrar(1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                elegir(s.codigo);
                mostrar(1);
              }
            }}
          >
            <title>{s.descripcion}</title>
          </circle>
        ))}
        {foco && ancho > 0 && (
          <g pointerEvents="none" className="rotulos">
            {cam.mapa < 1 && (
              <g opacity={1 - cam.mapa}>
                <circle cx={foco.x} cy={foco.y} r={16} />
                <circle cx={foco.x} cy={foco.y} r={32} opacity=".44" />
                <Rotulos
                  lista={distribuir(
                    ancho,
                    alto,
                    { ...foco, r: 16, nombre: "Colombia" },
                    [],
                    undefined,
                    -42,
                  )}
                  opacidad={1}
                />
              </g>
            )}
            {cam.mapa > 0 && (
              <g opacity={cam.mapa}>
                {origen && (
                  <path
                    d="M-6 0H6M0 -6V6"
                    transform={`translate(${origen.x} ${origen.y})`}
                    stroke="var(--tinta)"
                    strokeWidth="1.6"
                  />
                )}
                <circle cx={foco.x} cy={foco.y} r={foco.r + 6} />
                <Rotulos
                  lista={distribuir(
                    ancho,
                    alto,
                    foco,
                    visibles.slice(0, 3),
                    origen,
                  )}
                  opacidad={Math.max(0, cam.detalle * 3 - 2)}
                />
              </g>
            )}
          </g>
        )}
      </svg>
      <div className="clave-mapa vidrio">
        Tamaño · Monto <span>Menor pago</span>
        <i />
        <span>Mayor pago</span>
        {lista.some((t) => t.pagos.avance === null && t.alcance) && (
          <span>○ Sin información</span>
        )}
      </div>
      {error && (
        <output className="aviso-geo">
          Cartografía incompleta. Selecciona un municipio para consultar sus
          contratos.
        </output>
      )}
    </div>
  );
}

function Rotulos({
  lista,
  opacidad,
}: {
  lista: ReturnType<typeof distribuir>;
  opacidad: number;
}) {
  return (
    <>
      {lista.map(({ x, y, ancho, sitio, tipo }) => {
        const dx = Math.max(x + 4, Math.min(x + ancho - 4, sitio.x)) - sitio.x;
        const dy = y - sitio.y;
        const radio =
          (sitio.r + (tipo === "activo" ? 6 : 0)) / Math.hypot(dx, dy);
        return (
          <line
            key={tipo + sitio.nombre}
            opacity={tipo === "activo" ? 1 : opacidad}
            x1={sitio.x + dx * radio}
            y1={sitio.y + dy * radio}
            x2={sitio.x + dx}
            y2={y}
            stroke="var(--tinta)"
          />
        );
      })}
      {lista.map(({ x, y, ancho, alto, sitio, tipo }) => (
        <g key={tipo + sitio.nombre} opacity={tipo === "activo" ? 1 : opacidad}>
          <rect
            x={x}
            y={y - alto / 2}
            width={ancho}
            height={alto}
            rx={14}
            fill={tipo === "activo" ? "var(--tinta)" : "var(--superficie)"}
          />
          {tipo === "epicentro" && (
            <text x={x + ancho / 2} y={y - 8} fill="var(--tinta-suave)">
              Epicentro · SGC
            </text>
          )}
          <text
            x={x + ancho / 2}
            y={y + (tipo === "epicentro" ? 8 : 0)}
            fill={tipo === "activo" ? "var(--fondo)" : "var(--tinta)"}
          >
            {sitio.nombre}
          </text>
        </g>
      ))}
    </>
  );
}
