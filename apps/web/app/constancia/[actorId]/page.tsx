import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { DocumentoConstancia } from "@/components/constancia/documento";
import { Imprimir } from "@/components/constancia/imprimir";
import { tituloDe } from "@/lib/constancia";
import { paginaDeLaSolicitud } from "@/lib/constancia/solicitud";

export async function generateMetadata({
  params,
}: PageProps<"/constancia/[actorId]">): Promise<Metadata> {
  const { actorId } = await params;
  return {
    title: tituloDe(await paginaDeLaSolicitud(actorId)),
  };
}

/**
 * Constancia de aporte, con la misma regla de acceso que la Vista Ciudadana.
 * Existe solo con compromiso vigente positivo; si no, la ruta lleva al
 * seguimiento del aporte, que no es una constancia. Otros casos: 404.
 */
export default async function PaginaConstancia({
  params,
}: PageProps<"/constancia/[actorId]">) {
  await connection();
  const { actorId } = await params;
  const pagina = await paginaDeLaSolicitud(actorId);
  if (!pagina) {
    notFound();
  }
  if (pagina.tipo === "seguimiento") {
    redirect(`/constancia/${pagina.actorId}/seguimiento`);
  }
  const { constancia } = pagina;
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <nav className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/vista"
          className="text-[14px] font-medium text-tinta-suave hover:text-tinta"
        >
          ← Vista ciudadana
        </Link>
        <span className="flex items-center gap-4">
          <Link
            href={`/constancia/${constancia.actor.actorId}/seguimiento`}
            className="text-[14px] font-medium underline underline-offset-2"
          >
            Seguimiento del aporte
          </Link>
          <Imprimir />
        </span>
      </nav>
      <DocumentoConstancia
        constancia={constancia}
        urlVerificacion={`/constancia/${constancia.actor.actorId}/verificar?codigo=${constancia.codigo}`}
      />
    </main>
  );
}
