import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { identidadCuenta } from "@/components/mesa/cuenta";
import { auth } from "@/lib/auth";
import "@/components/mesa/mesa.css";
import { redirect } from "next/navigation";
import { Navegacion } from "@/components/navegacion";
import { sesionActual } from "@/lib/sesion";
import { salir } from "../entrar/acciones";

export const metadata: Metadata = {
  title: "Mesa de Control · Control Vivo",
};

export default async function LayoutMesa({ children }: LayoutProps<"/mesa">) {
  const sesion = await sesionActual();
  if (!sesion) {
    redirect("/entrar");
  }
  const { nombre, etiqueta } = await identidadCuenta(
    sesion,
    async () => (await auth.api.getSession({ headers: await headers() }))?.user,
  );
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-linea bg-superficie">
        <div className="mv-barra">
          <Link href="/" className="mv-marca">
            <svg aria-hidden="true" viewBox="0 0 32 32">
              <rect width="32" height="32" rx="9" fill="currentColor" />
              <path
                d="M5 16h6l3-7 4 14 3-7h6"
                fill="none"
                stroke="var(--superficie)"
                strokeWidth="2.7"
                strokeLinejoin="round"
              />
            </svg>
            Control Vivo
          </Link>
          <Navegacion />
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex max-w-60 flex-col items-end text-right leading-tight wrap-anywhere">
              {nombre && (
                <span className="text-[14px] font-medium">{nombre}</span>
              )}
              <span className="text-[12px] text-tinta-suave">{etiqueta}</span>
            </div>
            <form action={salir}>
              <button
                type="submit"
                className="min-h-11 rounded-full border border-linea px-3.5 text-[13px] font-medium hover:bg-tenue"
              >
                Salir
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </div>
    </div>
  );
}
