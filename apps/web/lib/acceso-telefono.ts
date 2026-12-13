export const AVISO_WHATSAPP =
  "Para recibir el código, primero escríbenos ENTRAR por WhatsApp";

export function normalizarTelefono(valor: string) {
  const limpio = valor.trim().replace(/[\s()-]/g, "");
  const numero = /^\d{10}$/.test(limpio)
    ? `+57${limpio}`
    : limpio.replace(/^(?:00|(?=57\d{10}$))/, "+");
  return /^\+[1-9]\d{7,14}$/.test(numero) ? numero : null;
}

export const ERROR_ENVIO = "No pudimos enviar el código, intenta de nuevo";
