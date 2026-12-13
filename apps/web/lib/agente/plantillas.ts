/**
 * Los únicos textos fijos que el agente puede enviar. Cada respuesta es una
 * secuencia de estos literales y de hechos calculados por el servidor; ningún
 * carácter escrito por un modelo ni por una persona llega al cuerpo.
 */
export const LITERALES = {
  respaldo_seguro:
    "No pude verificar la respuesta. Puede consultar la información en Control Vivo.",
  // Comunes
  separador: ": ",
  coma: ", ",
  punto: ".",
  y_mas: "Y otros ",
  mas_fin: " más.",
  recorte: "La lista sigue en el enlace.",
  ver: "Ver: ",
  contratoProveedor: " contrato por ",
  contratosProveedor: " contratos por ",
  secop: "Registros públicos de SECOP, corte ",
  congelado: " (congelado: sobre su tope)",
  // Ayuda
  ayuda:
    "Control Vivo responde sobre el gasto de la emergencia. Responda con el número de una opción:",
  menu_punto: ". ",
  menu_resumen: "Resumen del plan",
  menu_rubro: "Un rubro",
  menu_contratos_sismo: "Contratos del sismo en SECOP",
  menu_municipio: "Un municipio en SECOP",
  menu_proveedor: "Buscar un proveedor registrado",
  menu_metrica: "Meta del reto",
  menu_mis_pendientes: "Pendientes de su rol",
  menu_alertas: "Alertas abiertas",
  menu_rubro_estado: "Estado de un rubro",
  // Resumen
  resumen_total: "Total comprometido por los aportantes: ",
  resumen_rubros: "Por rubro, tope y disponible:",
  resumen_tope: ": tope ",
  resumen_disponible: ", disponible ",
  resumen_aportantes: "Aportantes:",
  resumen_sin_respaldo: "Compromisos sin respaldo por retiros: ",
  // Rubro
  rubro_tope: "Tope: ",
  rubro_del_total: " del total, ",
  rubro_usado: "Usado: ",
  rubro_disponible: "Disponible: ",
  rubro_compras: "Compras registradas: ",
  rubro_asignado: ", por ",
  // Contratos del sismo
  sismo_contratos: "Contratos: ",
  sismo_valor: "Valor contratado: ",
  sismo_pagado: "Pagado según SECOP: ",
  sismo_entidades: "Entidades contratantes: ",
  sismo_municipios: "Municipios: ",
  sismo_modalidades: "Participación en el valor por modalidad:",
  sismo_contratos_de: " contratos, ",
  sismo_otras: "Otras modalidades: ",
  // Municipio
  municipio_proveedores: "Proveedores: ",
  // Proveedor
  proveedor_hay: "Proveedores registrados que coinciden: ",
  proveedor_compras: " compras, ",
  proveedor_asignados: " asignados",
  proveedor_ninguno: "Ningún proveedor registrado coincide con la búsqueda.",
  // Meta del reto
  metrica_titulo:
    "Porcentaje del gasto asociado a un proveedor validado, un rubro aprobado, una factura y un recibido:",
  metrica_de: " de ",
  metrica_asignados: " asignados.",
  metrica_sin_gasto: "Sin gasto registrado: no hay nada que medir.",
  metrica_falta: "Lo que falta, por causa:",
  causa_proveedor: "Proveedor no validado: ",
  causa_rubro: "Rubro congelado sobre su tope: ",
  causa_compra_revision: "Compra retenida en revisión antes de facturar: ",
  causa_factura_revision: "Factura retenida en revisión: ",
  causa_sin_factura: "Sin factura: ",
  causa_sin_recibido: "Facturado sin recibido: ",
  metrica_limite:
    "Mide los registros de esta plataforma. En los registros públicos de SECOP no se puede medir.",
  // Fuera de alcance
  fuera_de_alcance:
    "Esa consulta está fuera de lo que responde este canal. Pida el menú para ver las opciones.",
  // Pendientes
  pendientes_aprobar: "Compras apartadas por aprobar: ",
  pendientes_girar: "Facturas con saldo para girar: ",
  pendientes_recibir: "Compras contratadas sin recibido completo: ",
  pendientes_facturar: "Compras contratadas sin factura completa: ",
  pendientes_congelados: "Rubros congelados que piden reasignar topes: ",
  pendientes_por: ", por ",
  pendientes_nada: "Nada pendiente para su rol.",
  pendientes_auditor:
    "El rol de auditoría no tiene acciones de escritura: no tiene pendientes.",
  // Alertas
  alertas_total: "Alertas abiertas: ",
  alertas_ninguna: "No hay alertas abiertas.",
  // Estado de un rubro
  estado_apartada: "Apartado: ",
  estado_contratada: "Contratado: ",
  estado_pagada: "Pagado: ",
  estado_sin_respaldo: "Sin respaldo: ",
} as const;

export type IdLiteral = keyof typeof LITERALES;
