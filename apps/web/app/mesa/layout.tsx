import { redirect } from "next/navigation";
import { Navegacion } from "@/components/navegacion";
import { Etiqueta } from "@/components/nivel";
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
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          <div className="flex flex-wrap items-center gap-5">
            <span className="text-[17px] font-bold tracking-tight">
              Control Vivo
            </span>
            <Navegacion />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Etiqueta>Demo · datos ficticios</Etiqueta>
            <div className="flex flex-col items-end leading-tight">
              <span className="text-[14px] font-medium">{sesion.nombre}</span>
              <span className="font-mono text-[12px] text-tinta-suave">
                {sesion.usuario.rol}
              </span>
            </div>
            <form action={salir}>
              <button
                type="submit"
                className="h-8 rounded-full border border-linea px-3.5 text-[13px] font-medium hover:bg-tenue"
              >
                Salir
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-6 py-8">
        {children}
      </div>
    </div>
  );
}
