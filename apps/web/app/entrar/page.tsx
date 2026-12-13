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
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-6 py-14">
      <div className="flex flex-col gap-3">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-[15px] font-bold tracking-tight"
        >
          Control Vivo
        </Link>
        <h1 className="text-4xl font-bold tracking-tight">Mesa de Control</h1>
        <p className="text-[15px] leading-relaxed text-tinta-suave">
          La Mesa muestra el cupo de cada rubro y las alertas de las facturas.
          Como ciudadano entrarás a la Vista Ciudadana. Para entrar a la Mesa
          necesitas un rol asignado. Los contratos publicados en SECOP se
          consultan sin iniciar sesión.
        </p>
        <Link
          href="/vista"
          className="font-semibold underline underline-offset-4"
        >
          Consultar contratos sin iniciar sesión
        </Link>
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
        className="flex flex-col gap-4 rounded-hoja border border-linea bg-superficie p-5"
      >
        <h2 id="titulo-correo" className="text-[15px] font-semibold">
          Entrar con correo y contraseña
        </h2>
        <IngresoConCorreo />
      </section>
      <nav aria-label="Otras vistas" className="flex flex-col gap-1">
        <Link
          href="/atlas"
          className="inline-flex min-h-11 items-center underline"
        >
          Consultar el Atlas →
        </Link>
        <Link href="/" className="inline-flex min-h-11 items-center">
          Volver al inicio
        </Link>
      </nav>
    </main>
  );
}
