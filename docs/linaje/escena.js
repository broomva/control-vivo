// Linaje de agentes de Control Vivo: escena determinista dibujada en canvas.
// window.renderAt(t) dibuja el instante t (segundos) sin depender del reloj,
// así la misma escena sirve para el video (render cuadro a cuadro) y para la
// página interactiva (reproducir y desplazar).
(() => {
  const D = window.LINAJE;
  const W = 1920;
  const H = 1080;
  const C = {
    fondo: "#fdfcfc",
    elevado: "#f5f3f1",
    tinta: "#09090b",
    suave: "#59544f",
    tenue: "#a59f97",
    linea: "#ebe8e4",
    ok: "#15803d",
    aviso: "#b45309",
  };
  const DURACION = 68;
  const AREAS = [
    ["agente", "Agente de WhatsApp"],
    ["motor", "Motor de control"],
    ["datos", "Datos públicos"],
    ["vistas", "Mesa, Vista, Atlas y portada"],
    ["qa", "Pruebas, documentos y entrega"],
  ];
  const HOSTS = ["Mac", "gcp-1", "gcp-3", "gcp-4", "Holon"];
  const HOST_NOTA = {
    Mac: "equipo local",
    "gcp-1": "flota en la nube",
    "gcp-3": "flota en la nube",
    "gcp-4": "flota en la nube",
    Holon: "delegado en la nube",
  };

  const cv = document.getElementById("film");
  const x = cv.getContext("2d");

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (v) => {
    const k = clamp(v);
    return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
  };
  const prog = (t, a, b) => ease((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const font = (px, peso = 500, mono = false) =>
    `${peso} ${px}px ${mono ? "M" : "G"}, ${mono ? "ui-monospace" : "system-ui"}, sans-serif`;
  function texto(s, px, X, Y, o = {}) {
    x.save();
    x.globalAlpha *= o.a ?? 1;
    x.font = font(px, o.peso ?? 500, o.mono);
    x.fillStyle = o.color ?? C.tinta;
    x.textAlign = o.align ?? "left";
    x.textBaseline = o.base ?? "alphabetic";
    if (o.ls) x.letterSpacing = `${o.ls}px`;
    x.fillText(s, X, Y);
    x.restore();
  }
  function linea(x1, y1, x2, y2, k, o = {}) {
    if (k <= 0) return;
    x.save();
    x.globalAlpha *= o.a ?? 1;
    x.strokeStyle = o.color ?? C.tenue;
    x.lineWidth = o.w ?? 1.5;
    if (o.dash) x.setLineDash(o.dash);
    x.beginPath();
    const mx = (x1 + x2) / 2;
    // curva suave de izquierda a derecha, recortada por k
    const N = 40;
    for (let i = 0; i <= N * k; i++) {
      const u = i / N;
      const a = (1 - u) ** 3;
      const b = 3 * (1 - u) ** 2 * u;
      const c = 3 * (1 - u) * u * u;
      const d = u ** 3;
      const px = a * x1 + b * mx + c * mx + d * x2;
      const py = a * y1 + b * y1 + c * y2 + d * y2;
      if (i === 0) x.moveTo(px, py);
      else x.lineTo(px, py);
    }
    x.stroke();
    x.restore();
  }
  // Forma por proveedor: Codex cuadrado, Claude círculo, Gemini rombo.
  function glifo(prov, X, Y, r, o = {}) {
    x.save();
    x.globalAlpha *= o.a ?? 1;
    x.beginPath();
    if (prov === "Codex") x.rect(X - r, Y - r, 2 * r, 2 * r);
    else if (prov === "Gemini") {
      x.moveTo(X, Y - r * 1.3);
      x.lineTo(X + r * 1.3, Y);
      x.lineTo(X, Y + r * 1.3);
      x.lineTo(X - r * 1.3, Y);
      x.closePath();
    } else x.arc(X, Y, r, 0, Math.PI * 2);
    x.fillStyle = o.fill ?? C.fondo;
    x.fill();
    x.lineWidth = o.w ?? 2;
    x.strokeStyle = o.stroke ?? C.tinta;
    x.stroke();
    x.restore();
  }
  function pastilla(X, Y, w, h, o = {}) {
    x.save();
    x.globalAlpha *= o.a ?? 1;
    x.beginPath();
    x.roundRect(X, Y, w, h, o.r ?? 14);
    x.fillStyle = o.fill ?? C.elevado;
    x.fill();
    if (o.stroke) {
      x.strokeStyle = o.stroke;
      x.lineWidth = o.w ?? 1.5;
      x.stroke();
    }
    x.restore();
  }
  function rotulo(t, s) {
    texto(s, 22, 96, 92, { color: C.suave, mono: true, a: t, ls: 1 });
  }

  // ---------- escena 1: título ----------
  function escTitulo(t) {
    const k = prog(t, 0.2, 1.6);
    const sal = 1 - prog(t, 4.2, 5);
    x.globalAlpha = sal;
    texto("CONTROL VIVO · HACKATÓN GOVTECH 2026", 22, 96, 380, {
      color: C.suave,
      mono: true,
      a: k,
      ls: 2,
    });
    texto("Así trabajaron los agentes", 92, 96, 490 + (1 - k) * 20, {
      peso: 600,
      a: k,
    });
    texto(
      "Un orquestador, carriles en paralelo en varias máquinas y revisión cruzada",
      36,
      96,
      560,
      {
        color: C.suave,
        a: prog(t, 0.9, 2.2),
      },
    );
    texto(
      "del sábado 12 de diciembre, 14:00, al domingo 13, 13:00 (hora de Colombia)",
      26,
      96,
      620,
      {
        color: C.tenue,
        mono: true,
        a: prog(t, 1.4, 2.6),
      },
    );
    x.globalAlpha = 1;
  }

  // ---------- escena 2: linaje ----------
  const lanes = D.lanes.map(([id, prov, host, foco, prs, arco], i) => ({
    id,
    prov,
    host,
    foco,
    prs,
    arco: !!arco,
    i,
  }));
  const porHost = {};
  for (const l of lanes) {
    if (!porHost[l.host]) porHost[l.host] = [];
    porHost[l.host].push(l);
  }
  const hostY = {};
  {
    let y = 132;
    for (const h of HOSTS) {
      const n = porHost[h]?.length ?? 0;
      const alto = Math.max(n * 22 + 18, 92);
      hostY[h] = { y0: y, y1: y + alto, yc: y + alto / 2 };
      y += alto + 6;
    }
  }
  const laneY = {};
  for (const h of HOSTS) {
    (porHost[h] ?? []).forEach((l, j) => {
      laneY[l.id] = hostY[h].y0 + 20 + j * 22;
    });
  }

  function nodoCaja(label, sub, X, Y, k, o = {}) {
    const w = o.w ?? 300;
    pastilla(X, Y - 44, w, 88, {
      a: k,
      fill: o.fill ?? C.elevado,
      stroke: o.stroke,
    });
    texto(label, 26, X + 22, Y - 4, {
      peso: 600,
      a: k,
      color: o.color ?? C.tinta,
    });
    texto(sub, 18, X + 22, Y + 24, {
      a: k,
      color: o.subColor ?? C.suave,
      mono: true,
    });
  }

  function escLinaje(t) {
    // t local 0..15
    const ent = prog(t, 0, 1);
    const sal = 1 - prog(t, 14.2, 15);
    x.globalAlpha = sal;
    rotulo(ent, "1 · LINAJE: QUIÉN LANZÓ A QUIÉN");
    const X0 = 96;
    const X1 = 470;
    const X2 = 860;
    const X3 = 1060;
    // equipo -> Carlos -> orquestador
    nodoCaja(
      "Equipo J&C",
      "mesa · WhatsApp · Granola",
      X0,
      300,
      prog(t, 0.2, 1.2),
      { w: 320 },
    );
    linea(X0 + 160, 344, X0 + 160, 456, prog(t, 0.8, 1.6), { color: C.tenue });
    nodoCaja("Carlos", "decide y aprueba", X0, 500, prog(t, 1, 2), { w: 320 });
    linea(X0 + 160, 544, X0 + 160, 656, prog(t, 1.6, 2.4), { color: C.tenue });
    nodoCaja(
      "Orquestador",
      "Claude Opus 5.5 · Mac",
      X0,
      700,
      prog(t, 1.8, 2.8),
      {
        w: 320,
        fill: C.tinta,
        color: C.fondo,
        subColor: "#d6d3d1",
      },
    );
    // orquestador -> máquinas
    HOSTS.forEach((h, j) => {
      const kH = prog(t, 2.6 + j * 0.35, 3.6 + j * 0.35);
      linea(X0 + 320, 700, X1, hostY[h].yc, kH, { color: C.tenue });
      pastilla(X1, hostY[h].y0, 250, hostY[h].y1 - hostY[h].y0, {
        a: kH,
        fill: C.elevado,
      });
      texto(h, 24, X1 + 20, hostY[h].y0 + 34, { peso: 600, a: kH });
      texto(HOST_NOTA[h], 15, X1 + 20, hostY[h].y0 + 56, {
        mono: true,
        color: C.suave,
        a: kH,
      });
      texto(
        `${porHost[h]?.length ?? 0} ${porHost[h]?.length === 1 ? "carril" : "carriles"}`,
        15,
        X1 + 20,
        hostY[h].y0 + 76,
        {
          mono: true,
          color: C.tenue,
          a: kH,
        },
      );
    });
    // máquinas -> carriles, en el orden en que se lanzaron
    lanes.forEach((l, j) => {
      const a = 4.4 + j * 0.24;
      const kL = prog(t, a, a + 0.8);
      const y = laneY[l.id];
      const p = D.parent[l.id];
      if (p && kL > 0) {
        x.save();
        x.globalAlpha *= kL * 0.9;
        x.strokeStyle = C.aviso;
        x.setLineDash([5, 5]);
        x.lineWidth = 1.5;
        x.beginPath();
        x.moveTo(X2 + 2, laneY[p]);
        x.quadraticCurveTo(X2 - 70, (laneY[p] + y) / 2, X2 + 2, y);
        x.stroke();
        x.restore();
      }
      linea(X1 + 250, hostY[l.host].yc, X2, y, kL, {
        color: l.arco ? C.ok : C.linea,
        w: l.arco ? 2 : 1.4,
      });
      glifo(l.prov, X2 + 12, y, 7, {
        a: kL,
        fill: l.arco ? C.ok : C.fondo,
        stroke: l.arco ? C.ok : C.tinta,
      });
      texto(l.id, 16, X2 + 34, y + 5, { mono: true, peso: 600, a: kL });
      texto(l.foco, 17, X3 - 40, y + 6, {
        a: kL,
        color: l.arco ? C.tinta : C.suave,
        peso: l.arco ? 600 : 400,
      });
      const prs = l.prs.length
        ? l.prs.map((n) => `#${n}`).join(" ")
        : "en curso";
      texto(prs, 15, 1830, y + 5, {
        mono: true,
        color: C.tenue,
        a: kL,
        align: "right",
      });
    });
    // leyenda
    const kLey = prog(t, 3, 4);
    const ly = 1046;
    [
      ["Codex", "Codex"],
      ["Claude", "Claude"],
      ["Gemini", "Gemini"],
    ].forEach(([p, s], j) => {
      glifo(p, 108 + j * 150, ly - 6, 8, { a: kLey });
      texto(s, 18, 128 + j * 150, ly, { a: kLey, color: C.suave });
    });
    glifo("Claude", 580, ly - 6, 8, { a: kLey, fill: C.ok, stroke: C.ok });
    texto("camino del agente proactivo", 18, 600, ly, {
      a: kLey,
      color: C.suave,
    });
    linea(880, ly - 6, 920, ly - 6, kLey, { color: C.aviso, dash: [5, 5] });
    texto("relanzado en otro proveedor o máquina", 18, 932, ly, {
      a: kLey,
      color: C.suave,
    });
    x.globalAlpha = 1;
  }

  // ---------- escena 3: línea de tiempo ----------
  const fusionados = D.prs
    .filter((p) => p.h !== null)
    .sort((a, b) => a.h - b.h);
  const HORAS = 23;
  const TX0 = 400;
  const TX1 = 1820;
  const fila = Object.fromEntries(AREAS.map(([k], i) => [k, 250 + i * 128]));
  const hx = (h) => TX0 + (h / HORAS) * (TX1 - TX0);
  // [texto, desplazamiento vertical, alineación, desplazamiento horizontal]
  const HITOS = {
    9: ["agente eve", 34, "center"],
    49: ["canal WhatsApp", 36, "center"],
    64: ["conversación y guarda", -24, "center"],
    79: ["ingreso por WhatsApp", 40, "right", -6],
    82: ["datos reales y Croma", -30, "right", -4],
    92: ["búsqueda web", -40, "right"],
    95: ["avisos proactivos", 44, "right"],
  };
  function escTiempo(t) {
    // t local 0..16
    const ent = prog(t, 0, 1);
    const sal = 1 - prog(t, 15.2, 16);
    x.globalAlpha = sal;
    rotulo(ent, "2 · LÍNEA DE TIEMPO: CADA PUNTO ES UN PULL REQUEST FUSIONADO");
    const ahora = lerp(0, HORAS, clamp((t - 1.2) / 11.5));
    // ejes
    AREAS.forEach(([k, nombre], i) => {
      const y = fila[k];
      const kA = prog(t, 0.3 + i * 0.12, 1.1 + i * 0.12);
      texto(nombre, 20, 96, y + 7, {
        a: kA,
        color: k === "agente" ? C.ok : C.suave,
        peso: k === "agente" ? 600 : 500,
      });
      linea(TX0, y, TX1, y, kA, { color: C.linea, w: 1 });
    });
    for (let h = 0; h <= HORAS; h += 1) {
      const hora = (14 + h) % 24;
      const kA = prog(t, 0.5, 1.3);
      x.save();
      x.globalAlpha *= kA * 0.6;
      x.fillStyle = C.linea;
      x.fillRect(hx(h), 210, 1, 640);
      x.restore();
      if (h % 2 === 0)
        texto(`${String(hora).padStart(2, "0")}:00`, 15, hx(h), 885, {
          mono: true,
          color: C.tenue,
          a: kA,
          align: "center",
        });
    }
    texto("sábado", 16, hx(0), 915, {
      mono: true,
      color: C.suave,
      a: prog(t, 0.5, 1.3),
    });
    texto("domingo", 16, hx(10), 915, {
      mono: true,
      color: C.suave,
      a: prog(t, 0.5, 1.3),
    });
    // cabezal
    x.save();
    x.globalAlpha *= ent;
    x.fillStyle = C.tinta;
    x.fillRect(hx(ahora), 200, 2, 660);
    x.restore();
    // puntos
    let n = 0;
    let rev = 0;
    let previo = null;
    for (const p of fusionados) {
      if (p.h > ahora) break;
      n += 1;
      rev += p.r;
      const edad = clamp((ahora - p.h) / 0.6);
      const r = 5 + Math.min(p.r, 6) * 1.6;
      const y = fila[p.a] + (((p.n * 37) % 9) - 4) * 6;
      const verde = p.a === "agente" || EN_ARCO.has(p.n);
      x.save();
      x.globalAlpha *= sal;
      x.beginPath();
      x.arc(hx(p.h), y, r * (0.4 + 0.6 * ease(edad)), 0, Math.PI * 2);
      x.fillStyle = verde ? C.ok : C.tinta;
      x.globalAlpha *= verde ? 0.95 : 0.55;
      x.fill();
      x.restore();
      if (verde) {
        if (previo)
          linea(previo[0], previo[1], hx(p.h), y, 1, {
            color: C.ok,
            w: 1.6,
            a: 0.5,
          });
        previo = [hx(p.h), y];
        const hit = HITOS[p.n];
        if (hit) {
          texto(`#${p.n} ${hit[0]}`, 17, hx(p.h) + (hit[3] ?? 0), y + hit[1], {
            a: ease(edad),
            color: C.ok,
            peso: 600,
            align: hit[2],
          });
        }
      }
    }
    // contadores (medidos en GitHub)
    const kC = prog(t, 0.8, 1.6);
    texto(String(n), 56, 1820, 1000, { peso: 600, a: kC, align: "right" });
    texto("pull requests fusionados", 18, 1820, 1030, {
      a: kC,
      color: C.suave,
      align: "right",
    });
    texto(String(rev), 56, 1500, 1000, { peso: 600, a: kC, align: "right" });
    texto("veredictos de revisión en esos PR", 18, 1500, 1030, {
      a: kC,
      color: C.suave,
      align: "right",
    });
    texto("tamaño del punto: veredictos de revisión en su PR", 16, 400, 985, {
      mono: true,
      color: C.tenue,
      a: prog(t, 2, 3),
    });
    x.globalAlpha = 1;
  }

  // ---------- escena 4: ciclo de entrega ----------
  const CICLO = [
    ["Carril", "escribe en su rama y su copia"],
    ["Pull request", "con pruebas y CI en verde"],
    ["Revisión cruzada", "otro proveedor, mismo SHA"],
    ["Correcciones", "vuelven al carril"],
    ["Fusión", "solo con CI verde y sin bloqueos"],
    ["Producción", "despliegue y prueba en vivo"],
  ];
  function escCiclo(t) {
    const ent = prog(t, 0, 1);
    const sal = 1 - prog(t, 9.2, 10);
    x.globalAlpha = sal;
    rotulo(ent, "3 · CÓMO LLEGA UN CAMBIO A PRODUCCIÓN");
    const cx = 760;
    const cy = 560;
    const R = 300;
    const pos = CICLO.map((_, i) => {
      const ang = -Math.PI / 2 + (i / CICLO.length) * Math.PI * 2;
      return [cx + Math.cos(ang) * R, cy + Math.sin(ang) * R];
    });
    x.save();
    x.globalAlpha *= prog(t, 0.4, 1.4);
    x.strokeStyle = C.linea;
    x.lineWidth = 2;
    x.beginPath();
    x.arc(cx, cy, R, 0, Math.PI * 2);
    x.stroke();
    x.restore();
    // fichas que recorren el ciclo
    for (let j = 0; j < 5; j++) {
      const u = ((t - 2.2) * 0.22 + j / 5) % 1;
      if (t < 2.2 + j * 0.3) continue;
      const ang = -Math.PI / 2 + u * Math.PI * 2;
      x.save();
      x.globalAlpha *= 0.9;
      x.beginPath();
      x.arc(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R, 7, 0, Math.PI * 2);
      x.fillStyle = C.ok;
      x.fill();
      x.restore();
    }
    CICLO.forEach(([a, b], i) => {
      const k = prog(t, 0.6 + i * 0.3, 1.4 + i * 0.3);
      const [px, py] = pos[i];
      pastilla(px - 170, py - 40, 340, 80, {
        a: k,
        fill: i === 2 ? C.tinta : C.elevado,
      });
      texto(a, 22, px, py - 4, {
        a: k,
        peso: 600,
        align: "center",
        color: i === 2 ? C.fondo : C.tinta,
      });
      texto(b, 15, px, py + 22, {
        a: k,
        align: "center",
        mono: true,
        color: i === 2 ? "#d6d3d1" : C.suave,
      });
    });
    const total = D.prs.length;
    const fus = fusionados.length;
    const revs = D.prs.reduce((s, p) => s + p.r, 0);
    const conRev = D.prs.filter((p) => p.r > 0).length;
    const kN = prog(t, 2.4, 3.4);
    texto(`${fus} de ${total}`, 72, 1240, 430, { peso: 600, a: kN });
    texto("pull requests fusionados", 22, 1240, 466, { a: kN, color: C.suave });
    texto(`${revs}`, 72, 1240, 590, { peso: 600, a: prog(t, 2.8, 3.8) });
    texto(`veredictos de revisión en ${conRev} pull requests`, 22, 1240, 626, {
      a: prog(t, 2.8, 3.8),
      color: C.suave,
    });
    texto("Quien escribe no revisa su propio trabajo.", 24, 1240, 740, {
      a: prog(t, 3.4, 4.4),
      peso: 600,
    });
    texto("Si una máquina o una cuenta se llena,", 20, 1240, 780, {
      a: prog(t, 3.8, 4.8),
      color: C.suave,
    });
    texto("el carril se relanza en otra.", 20, 1240, 808, {
      a: prog(t, 3.8, 4.8),
      color: C.suave,
    });
    x.globalAlpha = 1;
  }

  // ---------- escena 5: escala y costo ----------
  const fmtM = (n) =>
    `${(n / 1e6).toLocaleString("es-CO", { maximumFractionDigits: 0 })} M`;
  const fmtUsd = (n) => `US$ ${Math.round(n).toLocaleString("es-CO")}`;
  function escEscala(t) {
    const U = D.uso;
    const ent = prog(t, 0, 1);
    const sal = 1 - prog(t, 11.2, 12);
    x.globalAlpha = sal;
    rotulo(ent, "4 · ESCALA: TOKENS Y COSTO A PRECIO DE LISTA");
    const kT = prog(t, 0.4, 1.6);
    const totalB = (U.total_tokens / 1e9).toLocaleString("es-CO", {
      maximumFractionDigits: 2,
    });
    texto(`${totalB} mil millones`, 84, 96, 250, { peso: 600, a: kT });
    texto("de tokens leídos y escritos por los agentes", 24, 96, 292, {
      a: kT,
      color: C.suave,
    });
    texto(fmtUsd(U.total_usd), 84, 1100, 250, {
      peso: 600,
      a: prog(t, 0.8, 2),
    });
    texto("a precio de lista por token", 24, 1100, 292, {
      a: prog(t, 0.8, 2),
      color: C.suave,
    });
    const maxT = Math.max(...U.por_proveedor.map((p) => p.tokens));
    const maxU = Math.max(...U.por_proveedor.map((p) => p.usd));
    U.por_proveedor.forEach((p, i) => {
      const y = 420 + i * 130;
      const k = prog(t, 1.4 + i * 0.4, 3 + i * 0.4);
      glifo(p.p, 112, y - 8, 9, { a: k });
      texto(p.p, 30, 140, y + 2, { peso: 600, a: k });
      texto(`${p.sesiones} sesiones`, 17, 140, y + 32, {
        mono: true,
        color: C.suave,
        a: k,
      });
      // tokens
      x.save();
      x.globalAlpha *= k;
      x.fillStyle = C.tinta;
      x.fillRect(400, y - 22, ((560 * p.tokens) / maxT) * k, 30);
      x.restore();
      texto(fmtM(p.tokens), 18, 400 + ((560 * p.tokens) / maxT) * k + 12, y, {
        mono: true,
        a: k,
      });
      // costo
      x.save();
      x.globalAlpha *= k;
      x.fillStyle = C.ok;
      x.fillRect(1100, y - 22, ((480 * p.usd) / maxU) * k, 30);
      x.restore();
      texto(fmtUsd(p.usd), 18, 1100 + ((480 * p.usd) / maxU) * k + 12, y, {
        mono: true,
        a: k,
      });
    });
    texto("tokens", 16, 400, 372, {
      mono: true,
      color: C.tenue,
      a: prog(t, 1.2, 2),
    });
    texto("costo", 16, 1100, 372, {
      mono: true,
      color: C.tenue,
      a: prog(t, 1.2, 2),
    });
    const kN = prog(t, 3.4, 4.4);
    texto(
      `${U.sesiones} sesiones de agentes (contadas por modelo) · ${U.modelos.length} modelos · 3 proveedores`,
      22,
      96,
      850,
      { a: kN },
    );
    texto(
      "Precio de lista: Claude y Codex corrieron con suscripción, así que no es lo facturado; Gemini corrió por Vertex AI.",
      17,
      96,
      900,
      { a: kN, color: C.suave },
    );
    texto(
      "Medido en el Mac y en gcp-1. No incluye gcp-3, gcp-4 ni el delegado Holon, que no estaban accesibles al medir.",
      17,
      96,
      930,
      { a: kN, color: C.suave },
    );
    texto(
      "Primera medición (domingo 13:50). La cifra de Codex está inflada: con el medidor corregido baja a 307 M de tokens y US$ 191 (ver README).",
      17,
      96,
      960,
      { a: kN, color: C.suave },
    );
  }

  // ---------- escena 6: el agente proactivo ----------
  const ARCO = [
    ["L5", "Agente siempre activo", "eve en Vercel · #9"],
    ["L5", "Canal WhatsApp", "permisos por rol · #49"],
    ["L5b", "Guarda de salida", "conversación por usuario · #64"],
    ["L17", "Datos reales y Croma", "verifica proveedores · #82"],
    ["L26", "Búsqueda web", "fuentes por turno · #92"],
    ["L25", "Rutas de control", "a quién acudir · #91"],
    ["L31", "Avisos proactivos", "ronda de control · #95"],
    ["L36", "Caso y solicitud", "por competencia · en curso"],
  ];
  // El camino verde de la línea de tiempo es el del agente proactivo: los PR
  // del área agente y los que nombra esta escena (por ejemplo, #91).
  const EN_ARCO = new Set(
    ARCO.flatMap(([, , d]) =>
      [...d.matchAll(/#(\d+)/g)].map((m) => Number(m[1])),
    ),
  );
  function escArco(t) {
    const ent = prog(t, 0, 1);
    x.globalAlpha = 1;
    rotulo(ent, "5 · DE UN AGENTE QUE RESPONDE A UNO QUE SE ADELANTA");
    const W0 = 380;
    const paso = 430;
    const filaY = [330, 600];
    const pos = ARCO.map((_, i) => [
      110 + (i % 4) * paso,
      filaY[Math.floor(i / 4)],
    ]);
    ARCO.forEach(([id, a, b], i) => {
      const k = prog(t, 0.5 + i * 0.45, 1.3 + i * 0.45);
      const [X, Y] = pos[i];
      if (i > 0 && i % 4 !== 0)
        linea(pos[i - 1][0] + W0, Y + 75, X, Y + 75, k, { color: C.ok, w: 2 });
      if (i === 4 && k > 0) {
        const [px, py] = pos[3];
        x.save();
        x.globalAlpha *= k;
        x.strokeStyle = C.ok;
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(px + W0 / 2, py + 150);
        x.lineTo(px + W0 / 2, py + 195);
        x.lineTo(X + W0 / 2, py + 195);
        x.lineTo(X + W0 / 2, Y);
        x.stroke();
        x.restore();
      }
      const ultimo = i === ARCO.length - 1;
      pastilla(X, Y, W0, 150, {
        a: k,
        fill: ultimo ? C.fondo : C.elevado,
        stroke: ultimo ? C.ok : null,
        w: 2,
      });
      texto(id, 18, X + 24, Y + 42, {
        mono: true,
        a: k,
        color: C.ok,
        peso: 600,
      });
      texto(a, 28, X + 24, Y + 88, { a: k, peso: 600 });
      texto(b, 18, X + 24, Y + 122, { a: k, mono: true, color: C.suave });
    });
    texto(
      "Ninguno de estos agentes bloquea un pago: levantan la alerta para que actúe la entidad competente.",
      26,
      110,
      880,
      {
        a: prog(t, 4.8, 5.8),
        color: C.suave,
      },
    );
    texto("github.com/broomva/control-vivo", 30, 110, 960, {
      a: prog(t, 5.4, 6.4),
      mono: true,
      peso: 600,
    });
  }

  const ESCENAS = [
    [0, 5, escTitulo],
    [5, 20, escLinaje],
    [20, 36, escTiempo],
    [36, 46, escCiclo],
    [46, 58, escEscala],
    [58, DURACION, escArco],
  ];
  window.DURACION = DURACION;
  window.renderAt = async (t) => {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.fillStyle = C.fondo;
    x.fillRect(0, 0, W, H);
    for (const [a, b, f] of ESCENAS) if (t >= a && t < b + 0.001) f(t - a);
  };
  window.__ready = false;
  // allSettled: si una fuente no carga (por ejemplo desde file://), la escena
  // se dibuja con la fuente de respaldo en lugar de quedar en blanco.
  Promise.allSettled([
    document.fonts.load("500 52px G"),
    document.fonts.load("500 20px M"),
  ]).then(async () => {
    await document.fonts.ready;
    await window.renderAt(
      Number(new URLSearchParams(location.search).get("t") || 0),
    );
    window.__ready = true;
    window.dispatchEvent(new Event("linaje-listo"));
  });
})();
