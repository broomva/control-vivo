// Solo para la voz. La hoja y los subtítulos conservan la grafía original.
const siglas = new Map([
  ["SECOP II", "Secóp dos"],
  ["SECOP I", "Secóp uno"],
  ["SECOP", "Secóp"],
  ["RUES", "Rúes"],
  ["DIAN", "Dián"],
  ["PNUD", "Penud"],
  ["J&C", "jota y ce"],
]);
const palabras = new RegExp(`\\b(?:${[...siglas.keys()].join("|")})\\b`, "gu");
const bajos =
  "cero un dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiún veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".split(
    " ",
  );
const decenas =
  "treinta cuarenta cincuenta sesenta setenta ochenta noventa".split(" ");
const centenas =
  "ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos".split(
    " ",
  );

// Los números de la narración preceden a sustantivos masculinos (pesos, contratos).
function cardinal(n) {
  if (n < 30n) return bajos[n];
  if (n < 100n)
    return decenas[n / 10n - 3n] + (n % 10n ? ` y ${bajos[n % 10n]}` : "");
  if (n === 100n) return "cien";
  if (n < 1000n)
    return centenas[n / 100n - 1n] + (n % 100n ? ` ${cardinal(n % 100n)}` : "");
  for (const [base, uno, varios] of [
    [10n ** 12n, "un billón", "billones"],
    [10n ** 6n, "un millón", "millones"],
    [1000n, "mil", "mil"],
  ]) {
    if (n < base) continue;
    const grupo = n / base;
    return (
      (grupo === 1n ? uno : `${cardinal(grupo)} ${varios}`) +
      (n % base ? ` ${cardinal(n % base)}` : "")
    );
  }
  throw Error("Número inválido");
}
export function pronunciar(texto) {
  return texto
    .replace(palabras, (s) => siglas.get(s))
    .replace(
      /(?:(COP\s*\$?|\$)\s*)?(\d+(?:\.\d{3})*)(?:\s+(COP|pesos?))?/gu,
      (_, prefijo, digitos, sufijo) => {
        const n = BigInt(digitos.replaceAll(".", ""));
        if (!prefijo && !sufijo) return cardinal(n);
        if (n === 1n) return "un peso";
        const de = n > 0n && n % 1000000n === 0n ? " de" : "";
        return `${cardinal(n)}${de} pesos`;
      },
    );
}
