import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Documento } from "@/components/constancia/documento";
import { Imprimir } from "@/components/constancia/imprimir";
import { leerConstanciaPublica } from "@/lib/constancia";
import { WORKSPACE_DEMO } from "@/lib/sesion";

export const metadata: Metadata = {
  title: "Constancia de aporte trazable · Control Vivo",
};

/**
 * Constancia pública de un aportante, con la misma regla de acceso que la
 * Vista Ciudadana: el espacio publicado, sin sesión. Solo personas jurídicas
 * y sin datos personales; cualquier otro caso es 404.
 */
export default async function PaginaConstancia({
  params,
}: PageProps<"/constancia/[actorId]">) {
  await connection();
  const { actorId } = await params;
  const constancia = await leerConstanciaPublica(WORKSPACE_DEMO, actorId);
  if (!constancia) {
    notFound();
  }
  const urlVerificacion = constancia.codigo
    ? `/constancia/${constancia.actor.actorId}/verificar?codigo=${constancia.codigo}`
    : null;
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      <nav className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/"
          className="text-[14px] font-medium text-tinta-suave hover:text-tinta"
        >
          ← Vista ciudadana
        </Link>
        <Imprimir />
      </nav>
      <Documento constancia={constancia} urlVerificacion={urlVerificacion} />
    </main>
  );
}
