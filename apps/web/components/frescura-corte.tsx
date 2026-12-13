import { formatearFrescuraSecop } from "@/lib/corte";

export function FrescuraCorte({
  sincronizadoEn,
  respaldo,
  ahora,
}: {
  sincronizadoEn: string | null | undefined;
  respaldo: string;
  ahora?: Date;
}) {
  const etiqueta = formatearFrescuraSecop(sincronizadoEn, ahora);
  if (!etiqueta || !sincronizadoEn) {
    return <>{respaldo}</>;
  }
  return <time dateTime={sincronizadoEn}>{etiqueta}</time>;
}
