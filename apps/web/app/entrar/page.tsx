import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { googleConfigurado } from "@/lib/acceso-proveedores";
import { auth } from "@/lib/auth";
import { sesionActual } from "@/lib/sesion";
import { salir } from "./acciones";
import { IngresoConCorreo, IngresoSocial } from "./ingreso";

export const metadata = { title: "Entrar a la Mesa · Control Vivo" };

export default async function Entrar({
  searchParams,
}: {
  searchParams: Promise<{ ingreso?: string }>;
}) {
  const sesion = await auth.api.getSession({ headers: await headers() });
  const ciudadano = sesion?.user.rol === "ciudadano";
  if (ciudadano && (await searchParams).ingreso === "1") redirect("/vista");
  if (!ciudadano && (await sesionActual())) redirect("/mesa");
  return (
    <main className="riel flex w-full flex-1 flex-col">
      <header className="flex items-center justify-between border-b border-linea px-6 py-3 sm:px-10">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-lg font-bold tracking-tight"
        >
          Control Vivo
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-sm text-tinta-suave hover:underline"
        >
          Volver al inicio
        </Link>
      </header>
      <div className="my-auto grid gap-8 px-6 py-8 sm:px-10 lg:grid-cols-2 lg:items-center lg:gap-16 lg:py-16">
        <div className="mx-auto flex w-full max-w-md flex-col gap-6">
          <div>
            <h1 className="text-[42px] leading-none font-bold tracking-[-0.045em] sm:text-6xl">
              Mesa de Control
            </h1>
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-tinta-suave">
              Para entrar a la Mesa necesitas un rol asignado. Si entras como
              ciudadano, irás a la Vista Ciudadana.
            </p>
          </div>
          {sesion && (
            <section className="flex flex-col gap-3 rounded-hoja border border-linea p-5">
              <h2 className="font-semibold">
                {ciudadano
                  ? "Ya entraste como ciudadano"
                  : "Tienes una sesión abierta"}
              </h2>
              {ciudadano && (
                <Link className="underline" href="/vista">
                  Ir a la Vista Ciudadana
                </Link>
              )}
              <form action={salir}>
                <button className="min-h-11 underline" type="submit">
                  Salir
                </button>
              </form>
            </section>
          )}
          {!ciudadano && (
            <IngresoSocial
              whatsapp={Boolean(
                process.env.KAPSO_API_KEY?.trim() &&
                  process.env.KAPSO_PHONE_NUMBER_ID?.trim(),
              )}
              google={Boolean(googleConfigurado())}
            />
          )}
          <section
            aria-labelledby="titulo-correo"
            className="flex flex-col gap-5 border-t border-linea pt-6"
          >
            <h2 id="titulo-correo" className="text-[15px] font-semibold">
              Entrar con correo y contraseña
            </h2>
            <IngresoConCorreo />
          </section>
        </div>
        <aside
          aria-labelledby="titulo-consulta"
          className="overflow-hidden rounded-hoja border border-linea bg-tenue"
        >
          <div
            aria-hidden="true"
            className="h-36 bg-[url('/landing/umbral-fijo.webp')] bg-cover bg-center sm:h-56 lg:h-72"
          />
          <div className="p-6 sm:p-8">
            <h2
              id="titulo-consulta"
              className="text-3xl font-semibold tracking-tight"
            >
              El gasto de la emergencia
            </h2>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-tinta-suave">
              En la Mesa puedes revisar el cupo de cada rubro y las alertas de
              las facturas. Los contratos publicados en SECOP son de consulta
              pública.
            </p>
            <nav
              aria-label="Consultas públicas"
              className="mt-5 flex flex-col border-t border-linea pt-2 text-sm font-semibold"
            >
              <Link
                href="/vista"
                className="flex min-h-11 items-center justify-between gap-3 hover:underline"
              >
                Consultar contratos sin iniciar sesión{" "}
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/atlas"
                className="flex min-h-11 items-center justify-between gap-3 hover:underline"
              >
                Consultar el Atlas <span aria-hidden="true">→</span>
              </Link>
            </nav>
          </div>
        </aside>
      </div>
    </main>
  );
}
