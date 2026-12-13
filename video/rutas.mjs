import { resolve } from "node:path";

export function carpetaSalida() {
  return resolve(
    import.meta.dirname,
    process.env.CONTROL_VIVO_VIDEO_SALIDA?.trim() || ".salida",
  );
}

export function carpetaSkills() {
  const dir = process.env.SKILLS_DIR?.trim();
  if (!dir)
    throw Error(
      "Falta SKILLS_DIR. Indique la carpeta que contiene filmcraft, motion-lab y soundcraft.",
    );
  return resolve(import.meta.dirname, dir);
}
