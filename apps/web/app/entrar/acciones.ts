"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { entrarComoDemo, puedeEntrarComoDemo } from "@/lib/demo";

export async function entrar(datos: FormData) {
  const rol = datos.get("rol");
  // Se decide en el servidor: apagado o con un rol sin ingreso, no entra.
  if (!puedeEntrarComoDemo(rol)) {
    redirect("/entrar");
  }
  await entrarComoDemo(rol, await headers());
  redirect("/mesa");
}

export async function salir() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/entrar");
}
