"use client";

import { type FormEvent, useId, useState } from "react";
import {
  AVISO_WHATSAPP,
  ERROR_ENVIO,
  normalizarTelefono,
} from "@/lib/acceso-telefono";
import { authCliente } from "@/lib/auth-cliente";
import { mensajeDeIngreso } from "@/lib/errores-acceso";

export const CAMPO =
  "h-11 w-full rounded-lg border border-linea bg-superficie px-3 text-[15px] outline-none focus-visible:border-tinta focus-visible:ring-2 focus-visible:ring-tinta/20";
export const BOTON =
  "inline-flex h-11 w-full items-center justify-center rounded-full px-5 text-[14px] font-semibold active:scale-[0.97] disabled:opacity-50";

export function IngresoConCorreo() {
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
      window.location.assign("/entrar");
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

export function IngresoSocial({
  google,
  whatsapp,
}: {
  google: boolean;
  whatsapp: boolean;
}) {
  const idErrorWhatsApp = useId();
  const [errorGoogle, avisarGoogle] = useState("");
  const [telefono, cambiar] = useState("");
  const [codigo, escribir] = useState("");
  const [destino, enviado] = useState("");
  const [error, avisar] = useState("");
  const [ocupado, esperar] = useState(false);
  const numeroContacto = process.env.NEXT_PUBLIC_CONTROL_VIVO_WA_NUMERO ?? "";
  // El número público puede venir sin «+» (por ejemplo 12053515343).
  const contacto =
    normalizarTelefono(numeroContacto) ??
    normalizarTelefono(`+${numeroContacto.replace(/\D/g, "")}`);
  async function continuar(e: FormEvent) {
    e.preventDefault();
    const numero = normalizarTelefono(telefono);
    if (!numero) {
      avisar("Escribe un número de teléfono válido.");
      return;
    }
    esperar(true);
    avisar("");
    try {
      if (destino) {
        const res = await authCliente.phoneNumber.verify({
          phoneNumber: destino,
          code: codigo,
        });
        if (res.error)
          avisar(
            "No se pudo verificar el código. Revisa los seis dígitos o solicita otro código.",
          );
        else window.location.assign("/entrar?ingreso=1");
      } else {
        const res = await authCliente.phoneNumber.sendOtp({
          phoneNumber: numero,
        });
        if (res.error)
          avisar(
            res.error.status === 429
              ? "Espera un minuto para pedir otro código."
              : res.error.code === "ENVIO_WHATSAPP"
                ? AVISO_WHATSAPP
                : ERROR_ENVIO,
          );
        else enviado(numero);
      }
    } catch {
      avisar(destino ? "No se pudo verificar el código." : ERROR_ENVIO);
    } finally {
      esperar(false);
    }
  }
  return (
    <>
      {whatsapp && (
        <section
          aria-labelledby="titulo-whatsapp"
          className="flex flex-col gap-4 rounded-hoja border border-linea bg-superficie p-5"
        >
          <h2 id="titulo-whatsapp" className="font-semibold">
            Entrar con WhatsApp
          </h2>
          <form onSubmit={continuar} className="flex flex-col gap-4">
            <label>
              Teléfono
              <input
                type="tel"
                aria-describedby={
                  error && !destino ? idErrorWhatsApp : undefined
                }
                autoComplete="tel"
                required
                className={CAMPO}
                value={telefono}
                disabled={Boolean(destino) || ocupado}
                onChange={(e) => cambiar(e.target.value)}
              />
            </label>
            {destino && (
              <label>
                Código de seis dígitos
                <input
                  className={CAMPO}
                  aria-describedby={error ? idErrorWhatsApp : undefined}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  required
                  value={codigo}
                  onChange={(e) => escribir(e.target.value)}
                />
              </label>
            )}
            {error && (
              <p id={idErrorWhatsApp} role="alert">
                {error}
              </p>
            )}
            {!destino && contacto && (
              <p className="text-sm text-tinta-suave">
                ¿Primera vez con este número? WhatsApp solo nos deja enviarte el
                código después de que nos escribas. Toca{" "}
                <a
                  className="underline"
                  href={`https://wa.me/${contacto.slice(1)}?text=ENTRAR`}
                >
                  Escribir ENTRAR por WhatsApp
                </a>
                , envía el mensaje y vuelve aquí a pedir tu código.
              </p>
            )}
            <button
              type="submit"
              className={`${BOTON} bg-tinta text-fondo`}
              disabled={ocupado}
            >
              {destino ? "Verificar código" : "Recibir código"}
            </button>
            {destino && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  enviado("");
                  escribir("");
                  avisar("");
                }}
              >
                Cambiar número
              </button>
            )}
          </form>
        </section>
      )}
      {google && (
        <section>
          <button
            type="button"
            className={`${BOTON} border border-linea`}
            onClick={async () => {
              avisarGoogle("");
              try {
                const res = await authCliente.signIn.social({
                  provider: "google",
                  callbackURL: "/entrar?ingreso=1",
                });
                if (res.error) avisarGoogle("No se pudo entrar con Google.");
              } catch {
                avisarGoogle("No se pudo entrar con Google.");
              }
            }}
          >
            Entrar con Google
          </button>
          {errorGoogle && <p role="alert">{errorGoogle}</p>}
        </section>
      )}
    </>
  );
}
