import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DocumentoSeguimiento } from "@/components/constancia/documento";
import { leerSeguimientoPublico, TITULO_SEGUIMIENTO } from "@/lib/constancia";
import { WORKSPACE_DEMO } from "@/lib/sesion";

export const metadata: Metadata = {
  title: `${TITULO_SEGUIMIENTO} · Control Vivo`,
};

/** Seguimiento del aporte: informativo, con o sin compromiso vigente. */
export default async function PaginaSeguimiento({
  params,
}: PageProps<"/constancia/[actorId]/seguimiento">) {
  await connection();
  const { actorId } = await params;
  const seguimiento = await leerSeguimientoPublico(WORKSPACE_DEMO, actorId);
  if (!seguimiento) {
    notFound();
  }
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <nav className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/"
          className="text-[14px] font-medium text-tinta-suave hover:text-tinta"
        >
          ← Vista ciudadana
        </Link>
        {seguimiento.hayConstancia ? (
          <Link
            href={`/constancia/${seguimiento.actor.actorId}`}
            className="text-[14px] font-medium underline underline-offset-2"
          >
            Constancia de aporte
          </Link>
        ) : null}
      </nav>
      <DocumentoSeguimiento seguimiento={seguimiento} />
    </main>
  );
}
