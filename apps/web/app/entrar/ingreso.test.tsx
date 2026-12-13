import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

test("explica desde el inicio que la primera vez se escribe ENTRAR por WhatsApp", async () => {
  process.env.NEXT_PUBLIC_CONTROL_VIVO_WA_NUMERO = "+573001112233";
  const { IngresoSocial } = await import("./ingreso");
  const marcado = renderToStaticMarkup(
    <IngresoSocial google={false} whatsapp={true} />,
  );
  expect(marcado).toContain("¿Primera vez con este número?");
  expect(marcado).toContain("https://wa.me/573001112233?text=ENTRAR");
  expect(marcado).toContain("Recibir código");
});
