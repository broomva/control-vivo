import Link from "next/link";
import type { ReactNode } from "react";

export function Ciudadana({
  children,
  atlas = false,
  clase = "",
}: {
  children: ReactNode;
  atlas?: boolean;
  clase?: string;
}) {
  return (
    <main
      className={`riel flex w-full flex-1 flex-col gap-8 px-4 py-5 sm:px-6 sm:py-8 ${clase}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-linea pb-4">
        <Link href="/" className="text-[17px] font-bold tracking-tight">
          Control Vivo
        </Link>
        <nav
          className="flex items-center gap-1 max-sm:order-last max-sm:w-full sm:mr-auto"
          aria-label="Vista ciudadana"
        >
          {[
            ["/vista", "Vista ciudadana"],
            ["/atlas", "Atlas"],
          ].map(([href, texto]) => {
            const activo = atlas === (href === "/atlas");
            return (
              <Link
                key={href}
                href={href}
                aria-current={activo ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full px-4 text-[14px] font-medium ${activo ? "bg-tinta text-white" : "text-tinta-suave hover:bg-tenue"}`}
              >
                {texto}
              </Link>
            );
          })}
        </nav>
        <Link
          href="/entrar"
          className="inline-flex min-h-11 items-center rounded-full border border-linea bg-superficie px-4 text-[14px] font-medium hover:bg-tenue"
        >
          Mesa de Control →
        </Link>
      </header>
      {children}
    </main>
  );
}
