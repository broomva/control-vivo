// Cada cuadro se reconstruye desde el tiempo absoluto. Coordenadas en píxeles de salida.
// Mantener el mismo rasterizado de las letras grandes al saltar al cierre
// y al recorrer todos los cuadros. El lienzo también se relee para el vidrio.
const ctx = document.querySelector("canvas").getContext("2d", {
  willReadFrequently: true,
});
const paper = "#fdfcfc",
  ink = "#09090b",
  muted = "#59544f",
  line = "#d7d2cc",
  tint = "#f5f3f1";
const red = "#dc2626",
  amber = "#b45309",
  green = "#15803d";
const assets = {};
const clamp = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => 1 - (1 - clamp(n)) ** 5;
const move = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const mix = (a, b, p) => a + (b - a) * p;
const tau = 2 * Math.PI;
function box(x, y, w, h, color, r = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function dot(x, y, r, color = ink) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}
function stroke(path, color = ink, w = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke(path);
}
function rule(x, y, u, v, color = line, w = 1) {
  const p = new Path2D();
  p.moveTo(x, y);
  p.lineTo(u, v);
  stroke(p, color, w);
}
function label(
  copy,
  x,
  y,
  size = 36,
  weight = 550,
  color = ink,
  align = "left",
  max = 1620,
  mono = false,
) {
  ctx.font = `${weight} ${size}px ${mono ? "Victor" : "Geist"}`;
  ctx.letterSpacing = `${size * (mono ? 0.02 : -0.028)}px`;
  ctx.textBaseline = "middle";
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(copy, x, y, max);
}
function meta(copy, x, y, align = "left", color = muted) {
  label(copy, x, y, 26, 500, color, align, 1550, true);
}
function pill(copy, x, y, active = true) {
  ctx.font = "550 27px Geist";
  ctx.letterSpacing = "-0.75px";
  const width = ctx.measureText(copy).width;
  const w = Math.max(120, width + 60);
  box(x, y - 29, w, 58, active ? ink : tint, 29);
  label(copy, x + w / 2, y, 27, 550, active ? paper : ink, "center", w - 30);
}
function status(copy, x, y, color) {
  dot(x, y, 9, color);
  label(copy, x + 24, y, 34, 600);
}
function grid(x, y, w, h) {
  for (let i = x; i < x + w; i += 30)
    for (let j = y; j < y + h; j += 30) dot(i, j, 1.35, line);
}
// Curva cúbica del Atlas. El punto se evalúa sobre la misma curva que el trazo.
function ribbon(x, y, u, v, t, width = 8, color = ink, phase = 0) {
  const mid = (x + u) / 2;
  const p = new Path2D();
  p.moveTo(x, y);
  p.bezierCurveTo(mid, y, mid, v, u, v);
  const g = ctx.createLinearGradient(x, y, u, v);
  g.addColorStop(0, "#a59f97");
  g.addColorStop(0.48, "#ebe8e4");
  g.addColorStop(1, "#a59f97");
  stroke(p, g, width);
  const a = (t / 3 + phase) % 1;
  const px = x * (1 - a) ** 3 + 3 * mid * a * (1 - a) + u * a ** 3;
  const py = mix(y, v, move(a));
  dot(px, py, 7, color);
}
function lens(copy, x, y, w, t) {
  ctx.save();
  ctx.shadowColor = "rgba(9,9,11,.14)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  box(x, y, w, 114, "#f5f3f190", 25);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, 114, 25);
  ctx.clip();
  ctx.filter = "blur(20px) saturate(185%)";
  ctx.drawImage(ctx.canvas, x, y, w, 114, x, y, w, 114);
  ctx.filter = "none";
  const g = ctx.createLinearGradient(x, y, x, y + 114);
  g.addColorStop(0, "#ffffffae");
  g.addColorStop(0.54, "#eeebe588");
  g.addColorStop(1, "#ffffffb8");
  box(x, y, w, 114, g);
  const a = x - 100 + (w + 200) * ((t / 4) % 1);
  const rim = ctx.createLinearGradient(a - 100, y, a + 100, y);
  rim.addColorStop(0, "#d7d2cc");
  rim.addColorStop(0.5, "white");
  rim.addColorStop(1, "#d7d2cc");
  box(x, y, w, 3, rim);
  box(a - 65, y + 3, 130, 1, "#ffffff");
  ctx.restore();
  label(copy, x + w / 2, y + 57, 46, 650, ink, "center", w - 34);
}
function caption(copy) {
  ctx.font = "500 42px Geist";
  ctx.letterSpacing = "0px";
  const words = copy.split(" ");
  const rows = [copy];
  if (ctx.measureText(copy).width > 1300) {
    let best = 1;
    for (let i = 1; i < words.length; i++) {
      if (
        Math.abs(words.slice(0, i).join(" ").length - copy.length / 2) <
        Math.abs(words.slice(0, best).join(" ").length - copy.length / 2)
      )
        best = i;
    }
    rows.splice(
      0,
      1,
      words.slice(0, best).join(" "),
      words.slice(best).join(" "),
    );
  }
  const w = Math.max(...rows.map((s) => ctx.measureText(s).width)) + 72;
  if (w > 1720) throw Error(copy);
  const h = rows.length * 52 + 28;
  box(960 - w / 2, 950 - h / 2, w, h, ink, 16);
  for (const [i, s] of rows.entries()) {
    label(
      s,
      960,
      950 + (i - (rows.length - 1) / 2) * 52,
      42,
      500,
      paper,
      "center",
    );
  }
}
function frame(section, source) {
  box(0, 0, 1920, 1080, paper);
  for (const x of [80, 1840]) rule(x, 0, x, 1080);
  for (const y of [110, 856]) {
    rule(0, y, 1920, y);
    for (const x of [80, 1840]) dot(x, y, 4, muted);
  }
  label(section, 128, 59, 32, 650);
  meta(source, 1792, 59, "right");
}
function sismo(t) {
  frame("Control Vivo", "Colombia · Reconstrucción");
  label("Sismo", 155, 255, 58, 550, muted);
  label(film.fecha, 145, 400, 141, 700);
  const end = mix(510, 1760, move(t / 4));
  for (let x = 160; x <= 1760; x += 16)
    rule(x, 598, x, 598 + (x % 80 ? 10 : 25));
  const pulse = new Path2D();
  let tip = 656;
  for (let x = 160; x < end; x += 2) {
    const d = x - 650;
    const h = Math.exp(-((d / 190) ** 2)) * Math.sin(d / 9) * Math.cos(d / 33);
    tip = 656 + 118 * h;
    pulse.lineTo(x, tip);
  }
  stroke(pulse, ink, 4);
  dot(end, tip, 9);
  meta("Aportes", 160, 520);
  if (t >= 2) meta("Pago", 1110, 520);
  if (t >= 4) meta("Control posterior", 1760, 520, "right", red);
  if (t >= 6) lens("¿Qué revisar antes de pagar?", 385, 641, 905, t);
}
function contratos(t) {
  label(film.contratos, 145, 300, 192, 700);
  label("contratos en la búsqueda", 160, 429, 52);
  meta("Filtro de texto · SISMO / TERREMOTO", 162, 506);
  const n = film.cantidad,
    cols = Math.ceil(Math.sqrt(n * 1.2));
  const step = 602 / cols;
  for (let i = 0; i < n; i++) {
    const x = 1130 + (i % cols) * step,
      y = 205 + Math.floor(i / cols) * step;
    dot(x, y, step * 0.265, i / n < ease(t / 3) ? ink : line);
  }
  rule(160, 567, 1010, 567);
  for (const [i, [title, value]] of [
    ["Contratado", film.valor],
    ["Pagado al corte", film.pagado],
  ].entries()) {
    const y = 631 + i * 94;
    meta(title, 160, y);
    label(`$${value}`, 1005, y, 48, 650, ink, "right", 550);
  }
  meta(`COP · Corte del ${film.corte}`, 1128, 773);
}
function privacidad(t) {
  label("Identidad protegida", 150, 237, 92, 700);
  label(film.naturales, 155, 464, 141, 700);
  label("contratos con personas naturales", 160, 593, 43, 540);
  meta(`Corte · ${film.corte}`, 160, 680);
  grid(978, 346, 783, 380);
  for (const [i, name] of ["Nombre", "Documento"].entries()) {
    const y = 417 + i * 190;
    label(name, 965, y, 32, 550);
    ribbon(1175, y, 1335, 512, t, 7, muted, i / 2);
  }
  lens("Persona natural", 1328, 455, 430, t);
  if (t >= 5.8) status("Señales para revisión humana", 980, 755, amber);
}
function cupo(t) {
  const p = move((t - 6) / 1.8);
  label(
    p < 0.5 ? "Educación · Cupo vigente" : "Educación · Retiro de un aporte",
    155,
    231,
    84,
    700,
  );
  const total = 1230 - 525 * p;
  const tope = total * 0.76;
  const left = 480,
    used = 605;
  for (const [i, [name, w]] of [
    ["Fondo", total],
    ["Tope del rubro", tope],
    ["Contratado", used],
  ].entries()) {
    const y = 401 + i * 132;
    label(name, 158, y, 39, 550);
    box(left, y - 22, 1240, 44, tint, 8);
    box(left, y - 22, w, 44, i === 1 ? muted : ink, 8);
  }
  rule(left + tope, 474, left + tope, 731, ink, 2);
  dot(left + tope, 475, 7);
  if (used > tope) {
    box(left + tope, 643, used - tope, 44, red, 3);
    status(
      t < 10
        ? "Sin respaldo · Rubro congelado"
        : "Compra de kits escolares bloqueada · Rubro congelado",
      left + 10,
      786,
      red,
    );
  } else meta("Mismo porcentaje · el tope cambia con el total", left, 786);
}
function rescate(t) {
  label("Recuperar el cupo", 155, 238, 86, 700);
  grid(170, 354, 1595, 345);
  const p = move((t - 0.7) / 2.1);
  for (const [i, name] of ["Reserva", "Educación"].entries()) {
    const x = 160 + i * 1000;
    label(name, x, 421, 51, 620);
    box(x, 513, 570, 52, tint, 8);
    const w = i ? 330 + 167 * p : 475 - 167 * p;
    box(x, 513, w, 52, i ? ink : muted, 8);
    if (i) {
      rule(x + 407, 485, x + 407, 604, ink, 3);
      meta("Contratado", x + 407, 638, "center");
    }
  }
  rule(755, 539, 1120, 539, muted, 2);
  dot(755 + 365 * p, 539, 10);
  if (t < 2.8) pill("Reasignar porcentaje", 160, 746);
  else
    status(
      "Transporte de kits escolares · Asignación permitida",
      170,
      746,
      green,
    );
}
function factura(t, confirmada) {
  label("Registrar factura", 155, 230, 88, 700);
  pill("Simular", 160, 362, !confirmada);
  pill("Confirmar", 375, 362, confirmada);
  for (let i = 0; i < 2; i++) {
    const x = 165 + i * 368;
    box(x, 454, 304, 318, tint, 14);
    meta(i ? "Repetida" : "Registrada", x + 30, 509);
    for (let j = 0; j < 4; j++)
      rule(
        x + 32,
        568 + j * 33,
        x + (j === 1 ? 180 : 255),
        568 + j * 33,
        line,
        6,
      );
    box(x + 31, 710, 170, 13, muted, 5);
  }
  ribbon(840, 607, 1092, 607, t, 6, ink);
  const result = t >= (confirmada ? 0.65 : 3.4);
  if (!result) {
    label("Validando factura…", 1114, 608, 50);
    return;
  }
  status("Factura duplicada", 1120, 496, red);
  label("Bloqueada", 1106, 593, 79, 670);
  rule(1110, 655, 1730, 655);
  meta(
    confirmada
      ? "Intento registrado en la espina"
      : "Simulación · Sin cambios guardados",
    1110,
    714,
  );
}
function espina(t) {
  label("El bloqueo queda registrado", 152, 234, 85, 700);
  label(
    "Espina de eventos · Cada huella digital incluye la anterior",
    160,
    341,
    39,
    500,
    muted,
  );
  grid(160, 402, 1590, 328);
  for (const [i, [name, state]] of [
    ["Asignación", "Aprobada"],
    ["Factura", "Registrada"],
    ["Duplicado", "Bloqueado"],
  ].entries()) {
    const x = 350 + i * 593;
    if (i) ribbon(x - 425, 545, x - 170, 545, t, 5, ink, i / 3);
    box(x - 170, 461, 340, 168, tint, 14);
    label(name, x, 519, 43, 650, ink, "center");
    meta(state, x, 582, "center", i === 2 ? red : muted);
    if (i && t > i * 0.85) meta("hash", x - 297, 485, "center");
  }
  if (t >= 3) status("Cadena verificada", 170, 767, green);
}
function comprobacion(t, titulo, objeto, regla, resultado, color, mostrar) {
  label(titulo, 155, 232, 84, 700);
  const y = 535;
  grid(160, 350, 1600, 340);
  ribbon(605, y, 735, y, t, 8, ink);
  ribbon(1185, y, 1310, y, t, 8, color, 0.32);
  const list = [
    ["Solicitud", objeto],
    ["Control", regla],
    ["Decisión", resultado],
  ];
  for (const [i, [nombre, valor]] of list.entries()) {
    const x = 380 + i * 580;
    meta(nombre, x, 393, "center");
    if (i === 2 && !mostrar) {
      label("En consulta…", x, y, 38, 550, muted, "center");
      continue;
    }
    if (i === 2) lens(valor, x - 230, y - 57, 460, t);
    else {
      box(x - 225, y - 55, 450, 110, paper, 20);
      label(valor, x, y, 43, 610, ink, "center", 426);
    }
    dot(x, 651, 8, i === 2 ? color : ink);
  }
  if (mostrar) {
    const detalle = {
      "Revisión humana": "Comparar el precio antes de decidir",
      "Sin aprobación": "Se puede reservar, pero no contratar ni pagar",
      "Pago bloqueado": "La factura por sí sola no autoriza el giro",
      Seguimiento: "La constancia identifica el aporte al fondo",
    };
    status(detalle[resultado], 170, 766, color);
  }
}
function territorio(t) {
  label("Territorio", 150, 257, 90, 700);
  label(`${film.municipios} municipios`, 155, 417, 62, 600);
  label(`${film.entidades} entidades`, 155, 510, 62, 600);
  meta("Sedes de las entidades contratantes", 158, 635);
  meta(`Corte · ${film.corte}`, 158, 702);
  if (!film.mapa || !film.puntos.length) return;
  meta("Geografía · DANE / Natural Earth", 158, 762);
  ctx.save();
  ctx.translate(970, 145);
  ctx.scale(1.24, 1.24);
  for (const path of Object.values(film.mapa)) {
    const p = new Path2D(path);
    ctx.fillStyle = tint;
    ctx.fill(p);
    stroke(p, "#a59f97", 0.8);
  }
  for (const [i, [lon, lat]] of film.puntos.entries()) {
    dot(
      (lon + 82) * 30,
      (14 - lat) * 30,
      3.8,
      i / film.puntos.length < ease(t / 2) ? ink : line,
    );
  }
  ctx.restore();
}
function certificado(t) {
  label("Aporte privado", 155, 322, 83, 700);
  meta("Seguimiento del aporte", 161, 436);
  ribbon(165, 575, 980, 575, t, 9);
  dot(165, 575, 10);
  box(975, 251, 740, 457, line, 16);
  box(977, 253, 736, 453, "white", 15);
  meta("Control Vivo", 1040, 337);
  rule(1040, 389, 1640, 389);
  label("Constancia de aporte trazable", 1038, 472, 40, 650, ink, "left", 617);
  rule(1040, 553, 1615, 553, line, 3);
  status("Verificar constancia", 1050, 624, green);
}
function cierre(t) {
  frame(`GovTech Hackathon ${film.fecha.slice(-4)}`, "Colombia");
  for (let i = 0; i < 11; i++)
    ribbon(80, 298 + i * 37, 580, 480, t, 3, ink, i / 11);
  label("Control Vivo", 620, 470, 172, 700, ink, "left", 1120);
  label("Equipo J&C   ·   Reconstrucción   ·   PNUD", 632, 628, 46, 550, muted);
  meta("control-vivo.vercel.app", 635, 734);
}
const product = {
  prioridad: [1, "Prioridad", cupo],
  retiro: [1, "Prioridad", (t) => cupo(t + 6)],
  rescate: [1, "Prioridad", rescate],
  precio: [
    2,
    "Sobrecostos",
    (t) =>
      comprobacion(
        t,
        "¿Cuánto cuesta cada botiquín?",
        "Botiquines",
        "Precio unitario",
        "Por revisar",
        amber,
        false,
      ),
  ],
  referencia: [
    2,
    "Sobrecostos",
    (t) =>
      comprobacion(
        t,
        "Falta una referencia comparable",
        "Botiquines",
        "Sin referencia",
        "Revisión humana",
        amber,
        true,
      ),
  ],
  trayectoria: [
    3,
    "Trayectoria",
    (t) =>
      comprobacion(
        t,
        "¿Quién provee los módulos?",
        "Proveedor nuevo",
        "Sin contratos reportados",
        "Revisión",
        amber,
        false,
      ),
  ],
  revision: [
    3,
    "Trayectoria",
    (t) =>
      comprobacion(
        t,
        "Proveedor en revisión",
        "Reserva con alerta",
        "Precalificación",
        "Sin aprobación",
        red,
        true,
      ),
  ],
  factura: [4, "Factura duplicada", (t) => factura(t * 0.6, false)],
  coincidencia: [4, "Factura duplicada", (t) => factura(t + 3.5, false)],
  simular: [4, "Factura duplicada", (t) => factura(t + 4, false)],
  confirmar: [4, "Factura duplicada", (t) => factura(t, true)],
  espina: [4, "Factura duplicada", (t) => espina(t * 3.3)],
  entrega: [
    5,
    "Soporte del pago",
    (t) =>
      comprobacion(
        t,
        "¿Quién recibió los kits?",
        "Kits escolares",
        "Entrega",
        "Pago bloqueado",
        red,
        false,
      ),
  ],
  giro: [
    5,
    "Soporte del pago",
    (t) =>
      comprobacion(
        t,
        "Falta la constancia de recibido",
        "Factura registrada",
        "Sin recibido",
        "Pago bloqueado",
        red,
        true,
      ),
  ],
  aporte: [
    0,
    "Vista ciudadana",
    (t) =>
      comprobacion(
        t,
        "Aportantes",
        "Aporte vigente",
        "Constancia",
        "Seguimiento",
        green,
        true,
      ),
  ],
  certificado: [0, "Vista ciudadana", certificado],
  atlas: [0, "Atlas público", contratos],
  territorio: [0, "Atlas · Sedes de las entidades", territorio],
  privacidad: [0, "Atlas · Datos abiertos", privacidad],
};
const graphics = { sismo, cierre };
window.renderAt = (seconds) => {
  const { copy } = film.cues.findLast((c) => c.start <= seconds);
  const { id, start } = film.timeline.findLast((c) => c.start <= seconds);
  const t = seconds - start;
  ctx.save();
  if (product[id]) {
    const [chapter, title, draw] = product[id];
    const img = assets[id];
    const source =
      chapter || id === "aporte" || id === "certificado"
        ? "Demostración"
        : film.fuente;
    const heading = chapter
      ? `Antes de pagar · ${chapter} de 5 · ${title}`
      : title;
    frame(heading, img ? source : `Esquema · ${source}`);
    if (chapter) {
      for (let i = 0; i < 5; i++)
        box(965 + 65 * i, 55, 54, 7, i < chapter ? ink : line, 4);
    }
    if (!img && chapter === 3) meta("RUES simulado", 1792, 766, "right");
    if (img) {
      const scale =
        Math.min(1680 / img.width, 740 / img.height) *
        (0.98 + 0.02 * move(t / 4));
      const w = img.width * scale,
        h = img.height * scale;
      ctx.drawImage(img, 960 - w / 2, 483 - h / 2, w, h);
    } else draw(t);
  } else graphics[id](t);
  caption(copy);
  ctx.restore();
};
async function ready() {
  await Promise.all([
    document.fonts.load("700 60px Geist"),
    document.fonts.load("500 24px Victor"),
    ...Object.entries(film.images).map(async ([name, url]) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      assets[name] = image;
    }),
  ]);
  await document.fonts.ready;
  window.renderAt(Number(new URLSearchParams(location.search).get("t") || 0));
  window.__ready = true;
}
ready();
