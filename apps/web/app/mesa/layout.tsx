import Link from "next/link";
import { nombreVisible } from "@/components/mesa/indicadores";
import "@/components/mesa/mesa.css";
import { redirect } from "next/navigation";
import { Navegacion } from "@/components/navegacion";
import { sesionActual } from "@/lib/sesion";
import { salir } from "../entrar/acciones";

export default async function LayoutMesa({ children }: LayoutProps<"/mesa">) {
  const sesion = await sesionActual();
  if (!sesion) {
    redirect("/entrar");
  }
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
            <div className="flex flex-col items-end leading-tight">
              <span className="text-[14px] font-medium">
                {nombreVisible(sesion.nombre)}
              </span>
              <span className="font-mono text-[12px] text-tinta-suave">
                {sesion.usuario.rol}
              </span>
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
