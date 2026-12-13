// El fragmento no llega al servidor. También puede cambiar tras hidratar.
export function escucharVista(
  eventos: EventTarget,
  ubicacion: Pick<Location, "hash" | "search" | "replace">,
  signal: AbortSignal,
) {
  function conservarAncla() {
    if (ubicacion.hash === "#vista")
      ubicacion.replace(`/vista${ubicacion.search}#vista`);
  }
  conservarAncla();
  eventos.addEventListener("hashchange", conservarAncla, { signal });
}
