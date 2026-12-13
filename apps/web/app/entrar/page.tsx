import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { googleConfigurado } from "@/lib/acceso-proveedores";
import { auth } from "@/lib/auth";
import { IngresoConCorreo, IngresoSocial } from "./ingreso";

export const metadata = { title: "Entrar a la Mesa · Control Vivo" };

export default async function Entrar() {
  const sesion = await auth.api.getSession({ headers: await headers() });
  if (sesion) redirect(sesion.user.rol === "ciudadano" ? "/vista" : "/mesa");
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
      </div>
      <IngresoSocial google={Boolean(googleConfigurado())} />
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
