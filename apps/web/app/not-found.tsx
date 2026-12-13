import Link from "next/link";

export const metadata = { title: "Página no encontrada · Control Vivo" };

export default function NoEncontrada() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-14">
      <p className="font-mono text-sm text-tinta-suave">Control Vivo · 404</p>
      <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
        No encontramos esta página.
      </h1>
      <p>Revisa la dirección o busca el contrato en la Vista Ciudadana.</p>
      <nav className="flex flex-wrap gap-3" aria-label="Páginas públicas">
        <Link
          className="rounded-full bg-tinta px-5 py-3 font-medium text-white"
          href="/vista"
        >
          Ir a la Vista Ciudadana
        </Link>
        <Link className="rounded-full border border-linea px-5 py-3" href="/">
          Volver al inicio
        </Link>
      </nav>
    </main>
  );
}
