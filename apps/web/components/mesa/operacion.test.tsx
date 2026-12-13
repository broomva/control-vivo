import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { type Lectura, nombreVisible, operacion } from "./indicadores";
import { Agente, Decisiones } from "./operacion";

function vacia(): Lectura {
  return {
    tablero: {
      workspaceId: "prueba",
      nombre: "Prueba",
      perfil: "fondo_milagro",
      totalComprometidoCop: "0",
      rubros: [],
      facturadoCop: "0",
      facturadoEnRevisionCop: "0",
      alertasAbiertas: 0,
      actualizadoEn: "2026-12-12T21:30:00Z",
    },
    vista: { compras: [], alertas: [] },
  };
}
function html(pagina: Lectura) {
  return renderToStaticMarkup(
    <>
      <Decisiones rol="ordenador" pagina={pagina} fuente="Mesa" />
      <Agente pagina={pagina} fuente="Mesa" />
    </>,
  );
}

test("sin operaciones se ofrece registrar la primera asignación sin gráficos en cero", () => {
  const pagina = vacia();
  expect(operacion(pagina).activa).toBe(false);
  const resultado = html(pagina);
  expect(resultado).toContain("Registrar asignación");
  expect(resultado).toContain('href="/mesa/acciones"');
  expect(resultado).not.toContain('id="cupos"');
  expect(resultado).not.toContain('id="actividad"');
  expect(resultado).not.toContain("$ 0");
  expect(
    renderToStaticMarkup(
      <Decisiones pagina={pagina} rol="coordinador" fuente="Mesa" />,
    ),
  ).toContain("Registrar actor");
});

test("con operaciones se conservan los estados del cupo y solo se cuentan las facturas pendientes", () => {
  const pagina = vacia();
  Object.assign(pagina.tablero, {
    totalComprometidoCop: "1000",
    alertasAbiertas: 2,
    facturadoEnRevisionCop: "90",
  });
  pagina.tablero.rubros.push({
    rubroId: "agua",
    codigo: "agua",
    nombre: "Agua",
    frente: "Atención",
    esReserva: false,
    topeBps: 5000,
    topeCop: "500",
    apartadaCop: "200",
    contratadaCop: "300",
    pagadaCop: "150",
    disponibleCop: "0",
    sinRespaldoCop: "150",
    congelado: true,
  });
  pagina.vista.compras = [
    {
      aprobada: true,
      facturas: [
        { estado: "en_revision" },
        { estado: "rechazada" },
        { estado: "validada" },
      ],
    },
    { aprobada: false, facturas: [] },
  ];
  expect(operacion(pagina)).toMatchObject({
    activa: true,
    porAprobar: 1,
    enRevision: 1,
    usado: "650",
    topes: "500",
  });
  const resultado = html(pagina);
  for (const esperado of [
    'id="cupos"',
    'href="/mesa/alertas"',
    'href="/mesa/acciones"',
    "$ 90 pendientes",
    "$ 150 sin respaldo",
    "bg-pagada",
    "bg-contratada",
    "rayado-apartada",
    "bg-libre",
    "rayado-bloqueo",
  ])
    expect(resultado).toContain(esperado);
  expect(resultado).not.toContain("Registrar asignación");
  expect(resultado).not.toContain("Reproducción del motor");
  const reproduccion = renderToStaticMarkup(
    <Decisiones pagina={pagina} rol="auditor" fuente="Mesa" conReproduccion />,
  );
  expect(reproduccion).toContain("Reproducción del motor");
  expect(reproduccion).toContain("contratos reales de SECOP II");
  expect(reproduccion).toContain("no representan saldos públicos");
  expect(reproduccion).toContain("Pagado por la Mesa");
});

test("la actividad cuenta solo avisos del agente y descarta todo dato de contacto y texto", () => {
  const pagina = vacia();
  const fecha = "2026-12-12T21:30:00Z";
  const mensaje = {
    codigo: "AGENTE_MENSAJE",
    accion: "agente.mensaje",
    fecha,
    telefono: "+570000000000",
    texto: "texto privado",
    hash: "huella privada",
  };
  pagina.vista.alertas = [
    mensaje,
    { ...mensaje, accion: null },
    { codigo: "AGENTE_NOTA", accion: "agente.nota", fecha },
  ];
  pagina.tablero.alertasAbiertas = pagina.vista.alertas.length;
  const resultado = html(pagina);
  expect(resultado).toContain("1 de notas y 1 de mensajería");
  expect(resultado).not.toContain('id="cupos"');
  for (const dato of [mensaje.telefono, mensaje.texto, mensaje.hash])
    expect(resultado).not.toContain(dato);
});

test("un número de documento nunca hace de nombre", () => {
  expect(nombreVisible("000.000.000-0")).toBe("");
  expect(nombreVisible("Nombre según la fuente")).toBe(
    "Nombre según la fuente",
  );
});
