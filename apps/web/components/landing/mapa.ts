import {
  camara,
  contornos,
  dibujar,
  distribuir,
  posicion,
  tierra,
} from "@/components/atlas/globo";
import type { Corte } from "./datos";

export type Sedes = NonNullable<Corte>["sedes"];

const colores: Record<string, string> = {
  "--fondo": "#fdfcfc",
  "--tenue": "#f5f3f1",
  "--linea": "#ebe8e4",
  "--croma-border-strong": "#d7d2cc",
  "--croma-dot": "#09090b1c",
  "--tinta-suave": "#59544f",
};

export async function prepararMapa(
  canvas: HTMLCanvasElement,
  sedes: Sedes,
  signal: AbortSignal,
) {
  const [mascara, limites] = await Promise.all([
    fetch("/geo/tierra.bin", { signal }).then((r) => r.arrayBuffer()),
    fetch("/geo/colombia.json", { signal }).then((r) => r.json()),
  ]);
  // La misma geometría de Natural Earth sirve de máscara para la trama
  // punteada bajo el grafo. Se rasteriza una sola vez, sin otra descarga.
  const mascaraPais = document.createElement("canvas");
  mascaraPais.width = 560;
  mascaraPais.height = 600;
  const pincel = mascaraPais.getContext("2d");
  if (pincel) {
    for (const d of Object.values<string>(limites)) pincel.fill(new Path2D(d));
    canvas
      .closest("main")
      ?.style.setProperty("--silueta", `url("${mascaraPais.toDataURL()}")`);
  }
  const mundo = tierra(new Uint8Array(mascara));
  const zonas = contornos(limites);
  const puntos = sedes.map((s) => ({ ...s, vector: posicion(s) }));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const color = (token: string) => colores[token];
  return (progreso: number) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const dpr = Math.min(2, devicePixelRatio);
    if (!w || !h) return;
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const cam = camara(w, h, 0.1 + 0.9 * progreso, puntos[0]);
    dibujar(ctx, cam, mundo, zonas, color);
    const sitios = puntos.map(({ nombre, vector }) => ({
      ...cam.proyectar(vector),
      nombre,
      r: 4,
    }));
    const foco = sitios[0];
    if (!foco) return;
    for (const { x, y } of sitios) {
      ctx.beginPath();
      ctx.arc(x, y, 2 + cam.mapa, 0, Math.PI * 2);
      ctx.fillStyle = "#09090b";
      ctx.fill();
    }
    for (const radio of [14, 32]) {
      ctx.beginPath();
      ctx.arc(foco.x, foco.y, radio, 0, Math.PI * 2);
      ctx.strokeStyle = "#09090b75";
      ctx.stroke();
    }
    const detalle = cam.detalle > 0.12;
    const etiquetas = distribuir(
      w,
      h,
      { ...foco, nombre: detalle ? foco.nombre : "Colombia" },
      detalle ? sitios.slice(1, 4) : [],
      undefined,
      -36,
    );
    for (const { sitio, x, y, ancho, alto, tipo } of etiquetas) {
      const activo = tipo === "activo";
      ctx.beginPath();
      ctx.moveTo(sitio.x, sitio.y);
      ctx.lineTo(x + ancho / 2, y);
      ctx.strokeStyle = "#09090b";
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(x, y - alto / 2, ancho, alto, alto / 2);
      ctx.fillStyle = activo ? "#09090b" : "#fdfcfc";
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = activo ? "white" : "#09090b";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `600 13px ${getComputedStyle(canvas).fontFamily}`;
      ctx.fillText(sitio.nombre, x + ancho / 2, y, ancho - 10);
    }
  };
}
