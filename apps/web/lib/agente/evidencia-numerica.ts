// Las fechas se comparan como unidades completas; sus días y meses no son conteos.
const meses =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
    " ",
  );
const marcadorLista = /^ *(\d+)[.)] +(.*)$/u;
const iniciaContinuacion = new RegExp(
  `^(?:[%\\d]|(?:de|del|mill[oó]n|millones|mil|bill[oó]n|billones|pesos|COP|contratos|proveedores|entidades|hogares|habitantes|viviendas|personas|${meses.join("|")})\\b)`,
  "iu",
);

// Solo se omiten índices de una secuencia completa 1…N. Las líneas de
// continuación conservan todo su contenido y siguen pasando por la guarda.
export function textoSinIndicesDeLista(texto: string): string {
  const lineas = texto.split(/\r\n|[\n\r\u2028\u2029]/u);
  let indices: number[] = [];
  let consecutivos = true;

  function cerrarLista() {
    const esLista = consecutivos && indices.length >= 2;
    for (const i of indices) {
      const marca = marcadorLista.exec(lineas[i]);
      if (!marca) continue;
      const contenido = marca[2].trimStart();
      const visible = contenido.replace(/^[*_\x60]+/u, "").trimStart();
      if (iniciaContinuacion.test(visible)) {
        // "11. de agosto" conserva el 11 como día; el punto no debe
        // convertir una fecha o un porcentaje en un conteo independiente.
        lineas[i] = marca[1] + " " + visible;
      } else if (esLista && visible) {
        lineas[i] = contenido;
      }
    }
    indices = [];
    consecutivos = true;
  }

  for (const [i, linea] of lineas.entries()) {
    const marca = marcadorLista.exec(linea);
    if (marca) {
      indices.push(i);
      if (marca[1].length > 2 || marca[1] !== String(indices.length))
        consecutivos = false;
    } else if (linea.trim() && !/^[ \t]/u.test(linea)) {
      cerrarLista();
    }
  }
  cerrarLista();
  return lineas.join("\n");
}

const fechaNatural = new RegExp(
  `\\b(?:(\\d{1,2})\\s+de\\s+)?(${meses.join("|")})\\s+de\\s+(\\d{4})\\b`,
  "gi",
);
const fechaIso = /\b\d{4}-\d{2}-\d{2}\b/g;
const cifraEnTexto = /(?<![\p{L}\d])\d+(?:[.,;]\d+)*(?![\p{L}\d])/gu;
// `rubros` es la lista del tablero, no un código: sus montos son evidencia.
// Los códigos internos del rubro siguen fuera (`codigo`, `rubro`, `rubroId`).
export const campoExcluido =
  /(?:nit|ident|documento|c[eé]dula|tel|cel|m[oó]vil|token|clave|secret|cuenta|mail|correo|divipola|rubro(?!s$)|c[oó]digo)|^(?:id|contrato|limite|offset)$|Id$/i;
const campoCop = /Cop$/i;
// Conteos publicados por datos-publicos, las lecturas de la Mesa y las plantillas.
const camposConteo = new Set([
  "n",
  "cantidad",
  "total",
  "totalContratos",
  "totalAlertas",
  "totalMunicipios",
  "totalProveedores",
  "totalCoincidencias",
  "mostrados",
  "contratos",
  "proveedores",
  "entidades",
  "municipios",
  "evaluados",
  "marcados",
  "revisados",
  "alertas",
  "alertasAbiertas",
  "totalAlertasOperativas",
  "compras",
  "asignacionesVivas",
  "asignacionesAbiertas",
  "facturasPendientes",
  "intentosBloqueados",
  "compromisos",
  "contratosPrevios",
  "sanciones",
  "bloqueo",
  "revision",
  "aviso",
  "urgencia",
  "prioridad",
]);
const contextoNecesidad = new Set([
  "poblacion",
  "ipm",
  "hogares",
  "viviendasSinAcueducto",
]);
const totalesSecop = new Set([
  "contratosDeclaracionesContradictorias",
  "contratosPersonaNatural",
  "contratosSinDeclaracionVerificada",
  "proveedoresJuridicos",
]);
const montoParaRelacion = /^(facturado|pagado|valor)(TotalCoincidencias)?Cop$/;

const campoPorcentaje = /(?:porcentaje|percent|percentage|pct)$/i;

function decimal(crudo: string) {
  return crudo
    .replace(",", ".")
    .replace(/^(-?)0+(?=\d)/, "$1")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
}

function fechaCanonica(dia: string | undefined, mes: string, anio: string) {
  const prefijo =
    anio + "-" + String(meses.indexOf(mes.toLowerCase()) + 1).padStart(2, "0");
  return dia ? prefijo + "-" + dia.padStart(2, "0") : prefijo;
}

// Fracción decimal exacta: no se pierde precisión en montos superiores a MAX_SAFE_INTEGER.
function fraccionDecimal(cifra: string) {
  const [entero, decimales = ""] = cifra.split(".");
  return {
    unidades: BigInt(entero + decimales),
    divisor: 10n ** BigInt(decimales.length),
  };
}
type Medida = ReturnType<typeof fraccionDecimal> & { clave: string };
export function crearEvidenciaNumerica() {
  return {
    numeros: {
      conteo: new Set<string>(),
      cop: new Set<string>(),
      porcentaje: new Set<string>(),
    },
    fechasExactas: new Set<string>(),
    web: {
      conteo: new Set<string>(),
      porcentaje: new Set<string>(),
      moneda: new Set<string>(),
    },
    cifrasTexto: new Set<string>(),
    magnitudes: new Set<string>(),
    grupos: [] as Medida[][],
    montosPorObjeto: [] as bigint[][],
    montosPorColumna: [] as bigint[][],
  };
}
type Evidencia = ReturnType<typeof crearEvidenciaNumerica>;

export function registrarTexto(e: Evidencia, texto: string) {
  const sinFechas = texto
    .replace(fechaIso, (iso) => {
      e.fechasExactas.add(iso);
      return " ";
    })
    .replace(fechaNatural, (_, dia, mes, anio) => {
      e.fechasExactas.add(fechaCanonica(dia, mes, anio));
      return " ";
    });
  for (const m of sinFechas.matchAll(/\bmagnitud\s+(\d+(?:[.,;]\d+)?)/gi))
    e.magnitudes.add(decimal(m[1].replace(";", ",")));
  for (const m of sinFechas.matchAll(cifraEnTexto)) {
    if (/^(?:19|20)\d{2}$/.test(m[0])) e.fechasExactas.add(m[0]);
    e.cifrasTexto.add(decimal(m[0].replace(";", ",")));
  }
}

// La misma gramática clasifica la cifra de la fuente y la de la respuesta.
const citas =
  /(?:(US\$|[$€£]|\b(?:COP|USD|EUR|GBP))\s*)?(\d+(?:[.,]\d+)*)(?:\s+(mil\s+millones|millones|mill[oó]n|billones|bill[oó]n|mil)\b)?(?:\s*(%|por\s+ciento\b|(?:de\s+)?(?:COP|pesos|USD|d[oó]lares|EUR|euros|GBP|libras)\b))?/gi;

function moneda(marca: string) {
  if (/USD|US\$|d[oó]lares/i.test(marca)) return "USD";
  if (/EUR|€/i.test(marca)) return "EUR";
  if (/GBP|£|libras/i.test(marca)) return "GBP";
  return "COP";
}

export function registrarFragmento(e: Evidencia, texto: string) {
  // Las fechas se respaldan completas. Sus componentes no acreditan precios ni conteos.
  const sinFechas = texto
    .replace(fechaIso, (fecha) => {
      e.fechasExactas.add(fecha);
      return " ";
    })
    .replace(fechaNatural, (_, dia, mes, anio) => {
      e.fechasExactas.add(fechaCanonica(dia, mes, anio));
      return " ";
    });
  for (const cita of sinFechas.matchAll(citas)) {
    const [, prefijo, crudo, escala, unidad] = cita;
    const antes = sinFechas.slice(0, cita.index);
    const despues = sinFechas.slice(cita.index + cita[0].length);
    if (escala || /[\p{L}\d]$/u.test(antes) || /^[\p{L}\d]/u.test(despues))
      continue;
    const signo = /[-−]\s*$/.test(antes) ? "-" : "";
    const valor = decimal(
      signo + crudo.replace(/\.(?=\d{3}(?:[.,]|$))/g, "").replace(",", "."),
    );
    if (unidad && /%|ciento/i.test(unidad)) e.web.porcentaje.add(valor);
    else if (prefijo || unidad)
      e.web.moneda.add(moneda(unidad || prefijo) + ":" + valor);
    else e.web.conteo.add(valor);
  }
}

export function registrarMedida(
  e: Evidencia,
  crudo: string,
  clave: string,
  padre: string,
  grupo?: Medida[],
) {
  if (!/^-?\d+(?:[.,]\d+)?$/.test(crudo)) return;
  const canonico = decimal(crudo);
  if (/bps$/i.test(clave))
    e.numeros.porcentaje.add(String(Number(canonico) / 100));
  else if (campoPorcentaje.test(clave)) e.numeros.porcentaje.add(canonico);
  else if (campoCop.test(clave)) {
    e.numeros.cop.add(canonico);
    if (montoParaRelacion.test(clave))
      grupo?.push({ clave, ...fraccionDecimal(canonico) });
    if (/^[1-9]\d*$/.test(canonico)) return BigInt(canonico);
  } else if (
    camposConteo.has(clave) ||
    (padre === "contextoNecesidad" && contextoNecesidad.has(clave)) ||
    (padre === "totales" && totalesSecop.has(clave))
  ) {
    e.numeros.conteo.add(canonico);
  }
}

function respaldaPorcentaje(e: Evidencia, valor: string, contexto: string) {
  if (e.numeros.porcentaje.has(valor)) return true;
  const clase = /pagad|pagos?/i.test(contexto)
    ? /^pagad|^pagos?/i
    : /facturad/i.test(contexto)
      ? /^facturad/i
      : null;
  const citado = fraccionDecimal(valor);
  return e.grupos.some((grupo) =>
    grupo.some((a) => {
      if (clase && !clase.test(a.clave)) return false;
      if (!/^(?:facturado|pagado)/.test(a.clave)) return false;
      const base = a.clave.replace(/^(?:facturado|pagado)/, "");
      return grupo.some((b) => {
        const permitido =
          b.clave === "valor" + base ||
          (a.clave.startsWith("facturado") && b.clave === "pagado" + base);
        if (!permitido || b.unidades <= 0n) return false;
        const denominador = a.divisor * b.unidades;
        const diferencia =
          100n * a.unidades * b.divisor * citado.divisor -
          citado.unidades * denominador;
        const margen = denominador; // Media unidad de la última cifra citada.
        return -margen <= 2n * diferencia && 2n * diferencia <= margen;
      });
    }),
  );
}

// Trabajar con enteros conserva la precisión de los montos COP y de la última cifra citada.
function montoEscalado(e: Evidencia, cifra: string, ceros: number) {
  const { unidades: citado, divisor: precision } = fraccionDecimal(cifra);
  const escala = 10n ** BigInt(ceros);
  for (const cop of e.numeros.cop) {
    if (!/^\d+$/.test(cop)) continue;
    const monto = BigInt(cop) * precision;
    if (
      monto / escala === citado ||
      (monto * 2n + escala) / (2n * escala) === citado
    )
      return true;
  }
  const exacto = citado * escala;
  return (
    exacto % precision === 0n && montoDerivado(e, String(exacto / precision))
  );
}

// Cada posición corresponde a una ruta distinta. Se consulta antes de insertar
// para que un campo no pueda sumarse consigo mismo.
function esParDerivado(
  montos: bigint[],
  citado: bigint,
  permiteResta: boolean,
) {
  const anteriores = new Set<bigint>();
  for (const monto of montos) {
    if (anteriores.has(citado - monto)) return true;
    if (
      permiteResta &&
      (anteriores.has(monto - citado) || anteriores.has(monto + citado))
    )
      return true;
    anteriores.add(monto);
  }
  return false;
}

function montoDerivado(e: Evidencia, valor: string) {
  if (!/^\d+$/.test(valor)) return false;
  const citado = BigInt(valor);
  return (
    e.montosPorObjeto.some((montos) => esParDerivado(montos, citado, true)) ||
    e.montosPorColumna.some((montos) => esParDerivado(montos, citado, false))
  );
}

export function cifrasRespaldadas(
  texto: string,
  e: Evidencia,
  alRechazar?: (texto: string, inicio: number, cita: string) => void,
): boolean {
  const rechazar = (fuente: string, inicio: number, cita: string) => {
    alRechazar?.(fuente, inicio, cita);
    return false;
  };
  let fechasValidas = true;
  const verificarFecha = (
    fecha: string,
    cita: string,
    inicio: number,
    fuente: string,
  ) => {
    if (
      ![...e.fechasExactas].some(
        (f) => f === fecha || f.startsWith(fecha + "-"),
      )
    ) {
      if (fechasValidas) rechazar(fuente, inicio, cita);
      fechasValidas = false;
    }
    return " ";
  };
  const sinFechas = texto
    .replace(fechaIso, (iso, inicio, fuente) =>
      verificarFecha(iso, iso, inicio, fuente),
    )
    .replace(fechaNatural, (cita, dia, mes, anio, inicio, fuente) =>
      verificarFecha(fechaCanonica(dia, mes, anio), cita, inicio, fuente),
    );
  if (!fechasValidas) return false;

  // Una secuencia larga debe corresponder completa a un solo valor. Conservamos
  // comas decimales y las reglas posteriores de unidad, porcentaje y escala.
  let secuenciasValidas = true;
  const resto = sinFechas.replace(
    /\d+(?:[.\p{Zs}\p{Pd}]+\d+){2,}/gu,
    (secuencia, inicio, fuente) => {
      const digitos = secuencia.replace(/\D/g, "");
      if (digitos.length < 7) return secuencia;
      if (
        !Object.values(e.numeros).some((valores) => valores.has(digitos)) &&
        !e.cifrasTexto.has(digitos) &&
        !e.web.conteo.has(digitos) &&
        !e.web.porcentaje.has(digitos) &&
        !["COP", "USD", "GBP", "EUR"].some((m) =>
          e.web.moneda.has(m + ":" + digitos),
        ) &&
        !montoDerivado(e, digitos)
      ) {
        if (secuenciasValidas) rechazar(fuente, inicio, secuencia);
        secuenciasValidas = false;
      }
      return digitos;
    },
  );
  if (!secuenciasValidas) return false;

  for (const m of resto.matchAll(citas)) {
    const [, prefijo, crudo, escala, unidad] = m;
    const antes = resto.slice(0, m.index);
    const despues = resto.slice(m.index + m[0].length);
    const signo = /[-−]\s*$/.test(antes) ? "-" : "";
    const cifra = crudo.replace(/\.(?=\d{3}(?:[.,]|$))/g, "").replace(",", ".");
    if (!/^\d+(?:\.\d+)?$/.test(cifra)) return rechazar(resto, m.index, m[0]);
    const valor = decimal(signo + cifra);
    if (unidad && /%|ciento/i.test(unidad)) {
      const contexto =
        /^\s*(?:(?:del?\s+)?(?:valor|monto)\s+)?(?:pagad[oa]s?|facturad[oa]s?)\b/i.exec(
          despues,
        )?.[0] ??
        /(?:pagad[oa]s?|pagos?|facturad[oa]s?)\s*(?:el|un|:)?\s*$/i.exec(
          antes,
        )?.[0] ??
        "";
      if (
        !(!escala && e.web.porcentaje.has(valor)) &&
        !respaldaPorcentaje(e, valor, contexto)
      )
        return rechazar(resto, m.index, m[0]);
    } else if (/magnitud\s*$/i.test(antes)) {
      if (!e.magnitudes.has(valor)) return rechazar(resto, m.index, m[0]);
    } else if (escala) {
      const ceros = /^mil$/i.test(escala)
        ? 3
        : /^mil\s/i.test(escala)
          ? 9
          : /^bill/i.test(escala)
            ? 12
            : 6;
      const esConteo =
        /^\s+(?:de\s+)?(?:contratos|personas|habitantes|hogares|proveedores|entidades|viviendas)\b/i.test(
          despues,
        );
      if (signo) return rechazar(resto, m.index, m[0]);
      if (esConteo && !prefijo && !unidad) {
        const { unidades, divisor } = fraccionDecimal(cifra);
        const escalado = unidades * 10n ** BigInt(ceros);
        if (
          escalado % divisor !== 0n ||
          !e.numeros.conteo.has(String(escalado / divisor))
        )
          return rechazar(resto, m.index, m[0]);
      } else if (!montoEscalado(e, cifra, ceros))
        return rechazar(resto, m.index, m[0]);
    } else if (prefijo || unidad) {
      const divisa = moneda(unidad || prefijo);
      if (
        !e.web.moneda.has(divisa + ":" + valor) &&
        (divisa !== "COP" ||
          (!e.numeros.cop.has(valor) && !montoDerivado(e, valor)))
      )
        return rechazar(resto, m.index, m[0]);
    } else if (
      /^(?:19|20)\d{2}$/.test(crudo) &&
      !/^\s+(?:contratos|habitantes|hogares|proveedores|entidades)\b/i.test(
        despues,
      )
    ) {
      verificarFecha(crudo, m[0], m.index, resto);
    } else if (
      !e.web.conteo.has(valor) &&
      !e.numeros.conteo.has(valor) &&
      !e.cifrasTexto.has(valor)
    )
      return rechazar(resto, m.index, m[0]);
  }
  return fechasValidas;
}
