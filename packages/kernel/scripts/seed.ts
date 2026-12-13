/**
 * Carga el espacio de demostración: una emergencia ficticia con sus rubros.
 * Todos los nombres, NIT y montos son inventados. Es idempotente.
 *
 * Exporta sus datos (`WORKSPACE_DEMO`, `NOMBRE_DEMO`, `RUBROS`) para que el
 * escenario de demostración verifique el punto de partida contra la misma
 * fuente. Solo escribe cuando se corre directamente (`bun run db:seed`).
 */
import { repartoValido } from "@control-vivo/ontology";
import { cerrarPool, conTransaccion } from "../src/db";

export const WORKSPACE_DEMO = "11111111-1111-4111-8111-111111111111";
export const NOMBRE_DEMO = "Emergencia de demostración";

export interface RubroSemilla {
  codigo: string;
  nombre: string;
  frente: string;
  urgencia: number;
  topeBps: number;
  pisoBps: number;
  esReserva?: boolean;
}

export const RUBROS: readonly RubroSemilla[] = [
  {
    codigo: "AGUA",
    nombre: "Agua y saneamiento",
    frente: "Vida y salud",
    urgencia: 1,
    topeBps: 1500,
    pisoBps: 1000,
  },
  {
    codigo: "ALIMENTACION",
    nombre: "Alimentación",
    frente: "Vida y salud",
    urgencia: 1,
    topeBps: 1500,
    pisoBps: 1000,
  },
  {
    codigo: "SALUD",
    nombre: "Salud",
    frente: "Vida y salud",
    urgencia: 1,
    topeBps: 1500,
    pisoBps: 1000,
  },
  {
    codigo: "AYUDA_NO_ALIMENTARIA",
    nombre: "Ayuda humanitaria no alimentaria",
    frente: "Atención humanitaria",
    urgencia: 2,
    topeBps: 800,
    pisoBps: 0,
  },
  {
    codigo: "ALOJAMIENTO",
    nombre: "Alojamiento temporal",
    frente: "Atención humanitaria",
    urgencia: 2,
    topeBps: 1000,
    pisoBps: 0,
  },
  {
    codigo: "ESCOMBROS",
    nombre: "Remoción de escombros y demoliciones",
    frente: "Recuperación",
    urgencia: 3,
    topeBps: 800,
    pisoBps: 0,
  },
  {
    codigo: "VIAS",
    nombre: "Vías y transporte",
    frente: "Recuperación",
    urgencia: 3,
    topeBps: 800,
    pisoBps: 0,
  },
  {
    codigo: "SERVICIOS",
    nombre: "Servicios públicos y energía",
    frente: "Recuperación",
    urgencia: 3,
    topeBps: 700,
    pisoBps: 0,
  },
  {
    codigo: "EDUCACION",
    nombre: "Educación",
    frente: "Comunidad",
    urgencia: 4,
    topeBps: 400,
    pisoBps: 0,
  },
  {
    codigo: "LOGISTICA",
    nombre: "Logística y operación",
    frente: "Operación",
    urgencia: 5,
    topeBps: 500,
    pisoBps: 0,
  },
  {
    codigo: "RESERVA",
    nombre: "Reserva",
    frente: "Operación",
    urgencia: 6,
    topeBps: 500,
    pisoBps: 0,
    esReserva: true,
  },
];

if (!repartoValido(RUBROS.map((rubro) => rubro.topeBps))) {
  throw new Error("Los topes de la semilla no suman 100 %");
}

if (import.meta.main) {
  const creados = await conTransaccion(async (tx) => {
    await tx.query(
      `insert into workspaces (id, nombre, perfil)
       values ($1, $2, 'fondo_milagro')
       on conflict (id) do nothing`,
      [WORKSPACE_DEMO, NOMBRE_DEMO],
    );
    let nuevos = 0;
    for (const rubro of RUBROS) {
      const fila = await tx.query(
        `insert into rubros (workspace_id, codigo, nombre, frente, urgencia, es_reserva, tope_bps, piso_bps)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (workspace_id, codigo) do nothing`,
        [
          WORKSPACE_DEMO,
          rubro.codigo,
          rubro.nombre,
          rubro.frente,
          rubro.urgencia,
          rubro.esReserva ?? false,
          rubro.topeBps,
          rubro.pisoBps,
        ],
      );
      nuevos += fila.rowCount ?? 0;
    }
    return { confirmar: true, valor: nuevos };
  });

  await cerrarPool();
  console.log(
    `Espacio de demostración ${WORKSPACE_DEMO}: ${creados} rubros nuevos.`,
  );
}
