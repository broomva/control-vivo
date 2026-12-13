"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { authCliente } from "@/lib/auth-cliente";
import { mensajeDeIngreso } from "@/lib/errores-acceso";

export const CAMPO =
  "h-11 w-full rounded-lg border border-linea bg-superficie px-3 text-[15px] outline-none focus-visible:border-tinta focus-visible:ring-2 focus-visible:ring-tinta/20";
export const BOTON =
  "inline-flex h-11 w-full items-center justify-center rounded-full px-5 text-[14px] font-semibold active:scale-[0.97] disabled:opacity-50";

export function IngresoConCorreo() {
  const router = useRouter();
  const idCorreo = useId();
  const idClave = useId();
  const idError = useId();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setEnviando(true);
    setError(null);
    try {
      const { error: fallo } = await authCliente.signIn.email({
        email: String(datos.get("correo") ?? "").trim(),
        password: String(datos.get("contrasena") ?? ""),
      });
      if (fallo) {
        setError(mensajeDeIngreso(fallo));
        return;
      }
      router.push("/mesa");
      router.refresh();
    } catch {
      setError(mensajeDeIngreso(null));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={idCorreo} className="text-[14px] font-medium">
          Correo institucional
        </label>
        <input
          id={idCorreo}
          name="correo"
          type="email"
          autoComplete="username"
          required
          aria-describedby={error ? idError : undefined}
          className={CAMPO}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={idClave} className="text-[14px] font-medium">
          Contraseña
        </label>
        <input
          id={idClave}
          name="contrasena"
          type="password"
          autoComplete="current-password"
          required
          aria-describedby={error ? idError : undefined}
          className={CAMPO}
        />
      </div>
      {error ? (
        <p
          id={idError}
          role="alert"
          className="rounded-lg bg-bloqueo-tenue px-3 py-2 text-[14px]"
        >
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={enviando}
        className={`${BOTON} bg-tinta text-fondo`}
      >
        {enviando ? "Entrando…" : "Entrar a la Mesa"}
      </button>
    </form>
  );
}
