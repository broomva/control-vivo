import Link from "next/link";
import { redirect } from "next/navigation";
import { sesionActual } from "@/lib/sesion";

export default async function Entrar() {
  if (await sesionActual()) redirect("/mesa");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-14">
      <h1 className="text-4xl font-bold tracking-tight">Mesa de Control</h1>
      <p>
        El acceso a la Mesa requiere una sesión institucional activa. Los
        contratos publicados en SECOP se pueden consultar sin iniciar sesión.
      </p>
      <Link href="/atlas" className="underline">
        Consultar el Atlas →
      </Link>
      <Link href="/">Volver al inicio</Link>
    </main>
  );
}
