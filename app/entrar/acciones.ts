"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { entrarComoDemo } from "@/lib/demo";
import { esRol } from "@/lib/sesion";

export async function entrar(datos: FormData) {
  const rol = datos.get("rol");
  if (!esRol(rol)) {
    redirect("/entrar");
  }
  await entrarComoDemo(rol, await headers());
  redirect("/mesa");
}

export async function salir() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/entrar");
}
