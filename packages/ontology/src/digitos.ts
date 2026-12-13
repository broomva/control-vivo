// Unicode asigna los dígitos Nd en bloques contiguos de diez, de cero a nueve.
export function digitosAscii(texto: string): string {
  return texto.replace(/\p{Nd}/gu, (digito) => {
    if (digito <= "9") return digito;
    const cp = digito.codePointAt(0) as number;
    let inicio = cp;
    while (/\p{Nd}/u.test(String.fromCodePoint(inicio - 1))) inicio--;
    return String((cp - inicio) % 10);
  });
}
