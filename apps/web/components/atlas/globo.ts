// Proyección ortográfica de la escena del video. La cámara mueve el meridiano
// y la escala, sin cambiar de proyección al pasar del globo a las cabeceras.
const rad = Math.PI / 180;
export interface Punto {
  x: number;
  y: number;
}
function vector(lon: number, lat: number) {
  const r = Math.cos(lat);
  return { x: r * Math.sin(lon), y: Math.sin(lat), z: r * Math.cos(lon) };
}
type Vector = ReturnType<typeof vector>;

function geografico({ x, y }: Punto) {
  return { lon: (x / 30 - 82) * rad, lat: (14 - y / 30) * rad };
}
export function posicion(p: Punto) {
  const { lon, lat } = geografico(p);
  return vector(lon, lat);
}

export function tierra(bits: Uint8Array) {
  const puntos: Vector[] = [];
  const n = bits.length * 8;
  for (let i = 0; i < n; i++) {
    if (bits[i >> 3] & (1 << (i % 8))) {
      puntos.push(
        vector(
          (((i * 137.507764) % 360) - 180) * rad,
          Math.asin((2 * (i + 0.5)) / n - 1),
        ),
      );
    }
  }
  return puntos;
}

// Los anillos del archivo local de Natural Earth usan M x,y … Z.
export function contornos(limites: Record<string, string>) {
  return Object.values(limites).flatMap((d) =>
    d
      .split("M")
      .slice(1)
      .map((anillo) =>
        Array.from(anillo.matchAll(/([\d.-]+),([\d.-]+)/g), ([, x, y]) =>
          posicion({ x: Number(x), y: Number(y) }),
        ),
      ),
  );
}

function suave(t: number, inicio: number, fin: number) {
  const f = Math.min(1, Math.max(0, (t - inicio) / (fin - inicio)));
  return f * f * (3 - 2 * f);
}
function mezclar(a: number, b: number, f: number) {
  return a + (b - a) * f;
}
export const pais = 0.71;
export function camara(
  ancho: number,
  alto: number,
  t: number,
  destino?: Punto,
) {
  const giro = suave(t, 0, 0.48);
  const entrada = suave(t, 0.34, pais);
  const detalle = suave(t, pais, 1);
  const centro = destino && geografico(destino);
  const lon = mezclar(
    mezclar(-37, -74, giro) * rad,
    centro?.lon ?? -74 * rad,
    detalle,
  );
  const lat = mezclar(
    mezclar(6, 4.3, entrada) * rad,
    (centro?.lat ?? 4.3 * rad) - 0.24 * rad,
    detalle,
  );
  const lado = Math.max(1, Math.min(ancho, alto));
  const mundo = lado * (0.45 + 0.045 * giro);
  const nacional = Math.max(
    1,
    Math.min(ancho / 17.2, (alto - 108) / 18.6) / rad,
  );
  const regional = Math.min(ancho / 3.75, (alto - 108) / 3.6) / rad;
  const radio =
    mundo * (nacional / mundo) ** entrada * (regional / nacional) ** detalle;
  const cx = ancho / 2,
    cy = alto / 2;
  const sinL = Math.sin(lon),
    cosL = Math.cos(lon),
    sinB = Math.sin(lat),
    cosB = Math.cos(lat);
  function proyectar(p: Vector) {
    const z = p.z * cosL + p.x * sinL;
    return {
      x: cx + radio * (p.x * cosL - p.z * sinL),
      y: cy - radio * (p.y * cosB - z * sinB),
      z: p.y * sinB + z * cosB,
    };
  }
  return {
    cx,
    cy,
    radio,
    proyectar,
    mapa: suave(entrada, 0.25, 0.88),
    detalle,
  };
}

const grilla: Vector[][] = [];
for (let lon = -180; lon < 180; lon += 15) {
  grilla.push(
    Array.from({ length: 61 }, (_, i) => vector(lon * rad, (i * 3 - 90) * rad)),
  );
}
for (let lat = -75; lat <= 75; lat += 15) {
  grilla.push(
    Array.from({ length: 121 }, (_, i) =>
      vector((i * 3 - 180) * rad, lat * rad),
    ),
  );
}

export function dibujar(
  ctx: CanvasRenderingContext2D,
  cam: ReturnType<typeof camara>,
  puntos: Vector[],
  zonas: Vector[][],
  color: (token: string) => string,
) {
  const { cx, cy, radio: r, proyectar, mapa } = cam;
  ctx.clearRect(0, 0, cx * 2, cy * 2);
  ctx.save();
  if (mapa < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - mapa;
    const fondo = ctx.createRadialGradient(
      cx - r * 0.35,
      cy - r * 0.42,
      0,
      cx,
      cy,
      r,
    );
    fondo.addColorStop(0, color("--fondo"));
    fondo.addColorStop(0.84, color("--tenue"));
    fondo.addColorStop(1, color("--linea"));
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = fondo;
    ctx.fill();
    ctx.strokeStyle = color("--croma-border-strong");
    ctx.stroke();
    ctx.clip();
    ctx.beginPath();
    for (const linea of grilla) {
      let visible = false;
      for (const p of linea) {
        const { x, y, z } = proyectar(p);
        if (z > 0) {
          if (visible) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        visible = z > 0;
      }
    }
    ctx.strokeStyle = color("--croma-dot");
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = color("--tinta-suave");
    const paso = Math.min(2.8, Math.max(1.48, r / 132));
    for (const p of puntos) {
      const { x, y, z } = proyectar(p);
      if (z <= 0) continue;
      const lado = paso * (0.55 + 0.55 * z);
      ctx.globalAlpha = (1 - mapa) * (0.32 + 0.62 * z);
      ctx.fillRect(x - lado / 2, y - lado / 2, lado, lado);
    }
    ctx.restore();
  }

  ctx.lineJoin = "round";
  ctx.strokeStyle = color("--croma-border-strong");
  ctx.fillStyle = color("--tenue");
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (const anillo of zonas) {
    for (const [i, p] of anillo.entries()) {
      const { x, y } = proyectar(p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.globalAlpha = mapa;
  ctx.fill();
  ctx.globalAlpha = 0.42 + 0.58 * mapa;
  ctx.stroke();
  ctx.restore();
}
// Reservar primero el rótulo seleccionado. En una agrupación densa se omiten
// nombres secundarios antes de tapar el foco o superponer dos leyendas.
type Sitio = Punto & { nombre: string; r: number };
type Etiqueta = Punto & {
  sitio: Sitio;
  ancho: number;
  alto: number;
  tipo: "activo" | "epicentro" | "ciudad";
};
export function distribuir(
  ancho: number,
  alto: number,
  foco: Sitio,
  vecinas: Sitio[],
  origen?: Punto,
  desplazamiento = 8,
) {
  const colocadas: Etiqueta[] = [];
  function colocar(sitio: Sitio, tipo: Etiqueta["tipo"], dy: number) {
    const h = tipo === "epicentro" ? 44 : 28;
    const w = Math.min(
      ancho - 16,
      Math.max(62, sitio.nombre.length * 6.8 + 22),
    );
    const izquierda = tipo === "epicentro" || sitio.x + 44 + w > ancho - 8;
    for (const offset of [dy, -dy, -55, 55, -100, 100]) {
      for (const lado of izquierda ? [-1, 1] : [1, -1]) {
        const x = Math.max(
          8,
          Math.min(ancho - w - 8, sitio.x + (lado === 1 ? 42 : -42 - w)),
        );
        const y = Math.max(
          68 + h / 2,
          Math.min(alto - 56 - h / 2, sitio.y + offset),
        );
        if (
          colocadas.some(
            (e) =>
              x < e.x + e.ancho + 6 &&
              x + w + 6 > e.x &&
              Math.abs(y - e.y) < (e.alto + h) / 2 + 6,
          )
        )
          continue;
        if (
          [foco, sitio].some(
            (p) =>
              p.x > x - p.r - 8 &&
              p.x < x + w + p.r + 8 &&
              Math.abs(y - p.y) < h / 2 + p.r + 8,
          )
        )
          continue;
        colocadas.push({ x, y, ancho: w, alto: h, sitio, tipo });
        return;
      }
    }
  }
  colocar(foco, "activo", desplazamiento);
  if (origen)
    colocar(
      { ...origen, nombre: "San José del Palmar", r: 6 },
      "epicentro",
      -70,
    );
  for (const s of vecinas) {
    if (Math.hypot(s.x - foco.x, s.y - foco.y) > 28)
      colocar(s, "ciudad", s.y < foco.y ? -54 : 12);
  }
  return colocadas;
}
