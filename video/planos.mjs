// El reloj de la voz viene de locucion.txt. Las capturas pueden cambiar
// dentro de una frase sin dividir ni repetir una toma de voz.
export const planos = {
  "00:00": "sismo",
  "00:09": "prioridad",
  "00:15": "retiro",
  "00:21": "rescate",
  "00:26": "precio",
  "00:32": "referencia",
  "00:37": "trayectoria",
  "00:42": "revision",
  "00:48": "factura",
  "00:52": "coincidencia",
  "00:55": "simular",
  "00:57": "confirmar",
  "01:02": "entrega",
  "01:08": "giro",
  "01:14": "aporte",
  "01:18": "atlas",
  "01:24": "cierre",
  "01:30": "fin",
};
export const insertos = {
  60: "espina",
  76: "certificado",
  80: "territorio",
  82: "privacidad",
};

export function leerGuion(texto) {
  const cues = texto
    .trimEnd()
    .split("\n")
    .map((line) => {
      const time = line.slice(0, 5);
      const copy = line.slice(7);
      const id = planos[time];
      if (
        !id ||
        /\d/.test(copy) ||
        line !== (id === "fin" ? time : `${time}  ${copy}`)
      )
        throw Error(`Revisar marca o cifra en ${time}`);
      const [m, s] = time.split(":").map(Number);
      return { time, start: m * 60 + s, id, copy };
    });
  if (
    cues[0].start !== 0 ||
    cues.at(-1).id !== "fin" ||
    cues.at(-1).start > 90 ||
    cues.length !== Object.keys(planos).length
  )
    throw Error("Revisar duración o planos del guion");
  for (const [i, c] of cues.slice(0, -1).entries()) {
    const hold = cues[i + 1].start - c.start;
    if (!c.copy.trim() || Array.from(c.copy).length > 15 * hold)
      throw Error(
        `Revisar locución en ${c.time} (máximo 15 caracteres por segundo)`,
      );
  }
  return cues;
}
