// Cada cuadro se reconstruye desde el tiempo absoluto. Coordenadas en píxeles de salida.
const ctx = document.querySelector("canvas").getContext("2d");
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
  frame("Colombia", "Emergencia · Reconstrucción");
  label("Sismo", 155, 255, 58, 550, muted);
  label(film.fecha, 145, 400, 141, 700);
  const end = mix(510, 1760, move(t / 6));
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
  if (t > 4.8) {
    const lag = mix(220, 1210, move((t - 4.8) / 3.6));
    dot(lag, 737, 8, amber);
    meta("Control", lag + 20, 738);
    meta("Ayuda", 1760, 706, "right");
  }
}
function contratos(t) {
  frame("SECOP II · Datos abiertos", `Corte · ${film.corte}`);
  label(film.contratos, 145, 355, 239, 700);
  label("contratos en la búsqueda", 160, 515, 55);
  meta("Filtro de texto · SISMO / TERREMOTO", 162, 601);
  const n = film.cantidad;
  const cols = Math.ceil(Math.sqrt(n * 1.2));
  const step = 620 / cols;
  for (let i = 0; i < n; i++) {
    const x = 1090 + (i % cols) * step,
      y = 203 + Math.floor(i / cols) * step;
    dot(x, y, step * 0.265, i / n < ease(t / 3) ? ink : line);
  }
  if (t > 4) {
    meta("Las señales orientan la revisión humana.", 1090, 783);
    rule(160, 666, 924, 666);
    meta("Valor contratado · COP", 160, 715);
    label(`$${film.valor}`, 157, 783, 60, 650);
  }
}
function brecha(t) {
  frame("SECOP II · Fideicomiso", "Registros públicos");
  label("Fondo Milagro", 155, 281, 116, 700);
  meta("Valor reportado", 165, 440);
  meta("Giros posteriores", 1260, 440);
  label("Registros en cero", 160, 530, 66, 600);
  label("Sin detalle abierto", 1255, 530, 54, 550, muted);
  rule(166, 652, 940, 652, ink, 4);
  dot(166 + 774 * move(t / 3), 652, 11);
  for (let x = 970; x < 1750; x += 28) rule(x, 652, x + 11, 652, line, 3);
  rule(940, 610, 940, 694, ink, 4);
  dot(940, 652, 10, amber);
}
function motor(t) {
  frame("Control Vivo", "Motor de control");
  label("Antes de asignar", 155, 245, 103, 700);
  grid(160, 365, 1600, 400);
  for (const [i, name] of [
    "Sector público",
    "Cooperación",
    "Sector privado",
  ].entries()) {
    const y = 440 + i * 130;
    box(145, y - 37, 330, 74, paper);
    label(name, 160, y, 36);
    ribbon(465, y, 865, 570, t, 12, ink, i * 0.32);
  }
  rule(1250, 570, 1575, 570, muted, 3);
  if (t > 3.9) dot(1250 + 325 * move((t - 3.9) / 2.5), 570, 9, green);
  lens("Control Vivo", 840, 513, 420, t);
  label("Asignación", 1600, 570, 36, 600);
}
function cupo(t) {
  frame("Mesa de Control · Cupo dinámico", "Esquema · Demostración");
  const p = move((t - 5) / 1.5);
  label(p < 0.5 ? "Entra un aporte" : "Se retira un aporte", 155, 241, 91, 700);
  const total = mix(900, 1230, move(t / 2.2)) - 525 * p;
  const tope = total * 0.76;
  const left = 480,
    used = 605;
  for (const [i, [name, w]] of [
    ["Fondo", total],
    ["Tope del rubro", tope],
    ["Usado", used],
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
      "Sin respaldo · Se congelan las nuevas asignaciones",
      left + 10,
      786,
      red,
    );
  } else meta("Mismo porcentaje · el tope cambia con el total", left, 786);
}
function bloqueo(t) {
  label("Apartar cupo", 150, 243, 94, 700);
  meta("Alimentación", 158, 364);
  const p = move(t / 2.5);
  box(160, 459, 1560, 76, tint, 12);
  box(160, 459, 750, 76, ink, 12);
  box(910, 459, 785 * p, 76, "#a59f97", 8);
  if (p > 0.7) box(1460, 459, Math.max(0, 785 * p - 550), 76, red, 8);
  rule(1460, 376, 1460, 584, ink, 3);
  meta("Tope", 1458, 341, "center");
  meta("Usado", 160, 587);
  meta("Nueva solicitud", 913, 587);
  if (t >= 2.5) status("Asignación bloqueada · Cupo excedido", 170, 736, red);
  if (t >= 6.7) pill("Reasignar porcentaje", 1260, 736);
}
function controles(t) {
  frame("Control Vivo · Verificaciones", "Demostración");
  label("¿Qué se revisa?", 150, 239, 91, 700);
  for (const [i, [subject, check, tag]] of [
    ["Precio unitario", "Compras públicas comparables", "Referencia"],
    ["Proveedor", "Registro mercantil · RUES", "Simulación"],
    ["Factura", "Formato del CUFE · DIAN", "Simulación"],
  ].entries()) {
    const y = 415 + i * 142;
    rule(155, y - 70, 1765, y - 70);
    label(subject, 160, y, 46, 620);
    label(check, 645, y, 40, 450, muted);
    pill(tag, 1460, y, i === 0);
    if (t >= [0, 1.9, 4][i]) dot(1420, y, 7, i === 0 ? ink : muted);
  }
}
function alerta(t) {
  label("Revisión de factura", 150, 235, 90, 700);
  for (let i = 0; i < 2; i++) {
    const x = 170 + i * 370;
    box(x, 379, 300, 335, tint, 14);
    meta(i ? "Recibida" : "Registrada", x + 30, 436);
    for (let j = 0; j < 4; j++)
      rule(
        x + 32,
        504 + j * 33,
        x + (j === 1 ? 180 : 255),
        504 + j * 33,
        line,
        6,
      );
    box(x + 31, 645, 170, 13, muted, 5);
  }
  ribbon(840, 536, 1100, 536, t, 4, amber);
  status("Revisión humana", 1120, 400, amber);
  label("Mismo emisor", 1110, 494, 56, 640);
  label("Mismo valor", 1110, 565, 56, 640);
  if (t >= 3.7) {
    rule(1110, 635, 1730, 635);
    meta("Aprobador · Registrar motivo", 1110, 691);
  }
}
function espina(t) {
  frame("Auditoría · Espina de eventos", "Separación de funciones");
  label("¿Quién tomó la decisión?", 152, 243, 93, 700);
  label(
    "Quien solicita no puede aprobar su propia asignación.",
    160,
    338,
    38,
    500,
    muted,
  );
  grid(160, 360, 1580, 402);
  const nodes = ["Solicitud", "Revisión", "Decisión"];
  for (const [i, name] of nodes.entries()) {
    const x = 350 + i * 593;
    if (i) ribbon(x - 425, 545, x - 170, 545, t, 5, ink, i / 3);
    box(x - 170, 464, 340, 162, tint, 14);
    label(name, x, 521, 43, 650, ink, "center");
    meta(["Ordenador", "Aprobador", "Registro"][i], x, 581, "center");
    if (i && t > i * 0.85) meta("hash", x - 297, 485, "center");
  }
}
function flujo(t) {
  label("Flujo del fondo", 150, 225, 88, 700);
  grid(167, 333, 1600, 445);
  const nodes = [
    [145, ["Público", "Privado", "Cooperante"]],
    [580, ["Fondo"]],
    [1040, ["Agua", "Alimentación"]],
    [1490, ["Proveedor"]],
  ];
  for (const [j, [x, names]] of nodes.entries()) {
    const y = (i) => 548 + (i - (names.length - 1) / 2) * 163;
    for (const [i, name] of names.entries()) {
      if (j === 0) ribbon(x + 256, y(i), 580, 548, t, 14, ink, i / 3);
      if (j === 2) {
        ribbon(836, 548, x, y(i), t, 16, ink, i / 2);
        ribbon(x + 256, y(i), 1490, 548, t, 13, ink, i / 2);
      }
      box(x, y(i) - 45, 256, 90, j === 1 ? ink : tint, 14);
      label(name, x + 128, y(i), 34, 610, j === 1 ? paper : ink, "center", 235);
    }
  }
  meta("Fondo común · Montos por etapa", 160, 785);
  if (t >= 3.8) {
    rule(1618, 593, 1618, 676, green, 3);
    status("Pagado", 1540, 709, green);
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
function cobertura(t) {
  label("Cobertura municipal", 155, 240, 92, 700);
  meta("Necesidad registrada", 165, 400);
  label("Agua y saneamiento", 160, 489, 59, 650);
  rule(166, 574, 1720, 574);
  ribbon(520, 705, 1040, 705, t, 8);
  label("Solicitado", 160, 704, 49, 600);
  lens("Falta por cubrir", 1030, 648, 590, t);
}
function ciudadana() {
  label("Vista ciudadana", 155, 264, 105, 700);
  for (const [i, name] of [
    "Agua y saneamiento",
    "Alimentación",
    "Salud",
  ].entries()) {
    const y = 448 + i * 115;
    label(name, 162, y, 46, 550);
    meta("Tope   /   Usado   /   Disponible", 1690, y, "right");
    rule(160, y + 55, 1700, y + 55);
  }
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
}
const product = {
  bloqueo: ["Mesa de Control", "Demostración", bloqueo],
  alerta: ["Mesa de Control", "Demostración", alerta],
  flujo: ["Atlas · Flujo del fondo", "Demostración", flujo],
  territorio: ["Atlas · Contratos por municipio", "SECOP II", territorio],
  cobertura: ["Mesa de Control · Necesidades", "Demostración", cobertura],
  ciudadana: ["Control Vivo · Acceso público", "Demostración", ciudadana],
  certificado: ["Control Vivo · Aportes", "Demostración", certificado],
};
const graphics = {
  sismo,
  contratos,
  brecha,
  motor,
  cupo,
  controles,
  espina,
  cierre,
};
window.renderAt = (seconds) => {
  const { id, copy, time } = film.cues.findLast((c) => c.start <= seconds);
  const t = seconds - film.shots[id];
  ctx.save();
  if (product[id]) {
    const [title, source, draw] = product[id];
    const img = assets[`${id}-${time.replace(":", "")}`] ?? assets[id];
    frame(title, img ? source : `Esquema · ${source}`);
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
