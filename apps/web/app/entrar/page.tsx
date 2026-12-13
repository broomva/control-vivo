import Link from "next/link";
import { connection } from "next/server";
import { Etiqueta } from "@/components/nivel";
import { ingresoDemoActivo, type RolIngresoDemo } from "@/lib/demo";
import { entrar } from "./acciones";

const ROLES_DEMO: { rol: RolIngresoDemo; quien: string; hace: string }[] = [
  {
    rol: "coordinador",
    quien: "Lucía Arango",
    hace: "Define rubros y topes, registra actores y reasigna porcentajes.",
  },
  {
    rol: "ordenador",
    quien: "Andrés Quintero",
    hace: "Solicita asignaciones contra el cupo de cada rubro.",
  },
  {
    rol: "aprobador",
    quien: "Marta Celis",
    hace: "Aprueba asignaciones y pagos que quedaron en revisión.",
  },
  {
    rol: "receptor",
    quien: "Jhon Mosquera",
    hace: "Confirma en terreno lo que se recibió.",
  },
  {
    rol: "auditor",
    quien: "Sara Benítez",
    hace: "Revisa alertas y verifica la espina de eventos.",
  },
];

export default async function Entrar() {
  await connection();
  const activo = ingresoDemoActivo();
  // Apagado, la página no ofrece ningún botón: ni siquiera ocultos.
  const roles = activo ? ROLES_DEMO : [];
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-14">
      <div className="flex flex-col gap-3">
        <Link
          href="/vista"
          className="text-[13px] text-tinta-suave hover:underline"
        >
          ← Vista ciudadana
        </Link>
        <h1 className="text-4xl font-bold tracking-tight">Mesa de Control</h1>
        <p className="text-[16px] text-tinta-suave">
          Elige un rol para entrar al espacio de demostración. Cada rol ve solo
          las acciones que puede ejecutar.
        </p>
        <div>
          <Etiqueta>Usuarios y datos de demostración, ficticios</Etiqueta>
        </div>
      </div>
      {!activo ? (
        <p className="rounded-ficha bg-tenue px-4 py-4 text-[15px]">
          El ingreso de demostración está apagado en este entorno.
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {roles.map(({ rol, quien, hace }) => (
          <li key={rol}>
            <form
              action={entrar}
              className="flex h-full flex-col justify-between gap-4 rounded-ficha bg-tenue/70 px-4 py-4"
            >
              <input type="hidden" name="rol" value={rol} />
              <div className="flex flex-col gap-1">
                <span className="font-mono text-[12px] text-tinta-tenue">
                  {rol}
                </span>
                <span className="text-[16px] font-semibold">{quien}</span>
                <span className="text-[14px] text-tinta-suave">{hace}</span>
              </div>
              <button
                type="submit"
                className="h-10 rounded-full bg-tinta px-5 text-[14px] font-semibold text-white active:scale-[0.97]"
              >
                Entrar como {rol.replace("_", " ")}
              </button>
            </form>
          </li>
        ))}
      </ul>
    </main>
  );
}
