# Patrones de riesgo en el gasto real del sismo del 10 de agosto de 2026

Investigación de Carlos Parra, 12 de diciembre de 2026, sobre datos públicos del SECOP I y II y del RUES. Se consultaron con Croma como herramienta de investigación, fuera del camino crítico (D-04).

**Alcance de este documento.** Recoge los patrones y las reglas que salen de contratos reales, **sin nombres de empresas, personas ni números de contrato** (D-06 en `MEMORY/DECISIONS.md` y la regla de datos ficticios de `AGENTS.md`). El detalle con nombres y referencias se queda fuera del repositorio. Las cifras de aquí describen la investigación: no son números del sistema y no deben aparecer en la interfaz.

---

## 1. El universo revisado

- **1.252 contratos** del SECOP que mencionan el sismo en su objeto, firmados entre el 10 de agosto y el 7 de diciembre de 2026. Suman unos **$307.600 millones** (valor con adiciones) y los firmaron **173 entidades**.
- El **75% del valor** se contrató por **urgencia manifiesta**, es decir, contratación directa sin concurso.
- El **94% del valor** lo contrataron entidades territoriales: alcaldías, gobernaciones y sus entidades.
- El patrimonio autónomo creado para la reconstrucción tenía, al corte, **9 procesos propios por unos $7.226 millones** (menos del 1% de su primer giro), ninguno adjudicado. Su NIT lo comparte con otro patrimonio autónomo de la misma fiduciaria, así que buscar solo por NIT mezcla los dos.
- **Límite técnico:** la mayoría de los anexos de precios del SECOP están escaneados o comprimidos. El precio unitario casi nunca se puede leer de forma automática (E-05). Por eso tiene sentido una tabla de precios de referencia curada.

---

## 2. Patrones encontrados

### P1 · Cotizaciones calcadas: las perdedoras son múltiplos de la ganadora

Aparece en dos entidades distintas, de dos ciudades distintas:

- **Alquiler de maquinaria (municipio A):** en 36 de 36 ítems, la cotización del segundo oferente es **exactamente la del ganador × 1,08**. El tercero es igual al ganador o el ganador × 1,2 en 22 ítems. Uno de los valores tenía un cero de más (10 veces el resto) y se promedió sin corregirlo.
- **Equipos de cómputo (institución educativa B):** en 9 de 9 ítems comparables, una cotización es la ganadora **× 1,12 a 1,15** y la otra **× 1,26 a 1,30**. Las dos perdedoras comparten el texto de la ficha técnica palabra por palabra. Uno de los cotizantes tiene como actividad principal los materiales de construcción.

**Lectura:** el estudio de mercado que debía probar que el precio era razonable se armó a partir del precio ganador.

### P2 · Un mismo certificado de disponibilidad (CDP) para varios compromisos

- Un CDP por el valor de **un** contrato respalda **dos** contratos idénticos con la misma persona, que siguen vigentes. Un tercer contrato con el mismo objeto copia el clausulado y cita ese mismo CDP.
- Si se ejecutan los tres, se paga tres veces el mismo servicio en el mismo periodo.

### P3 · El contrato supera con mucho la capacidad del proveedor

| Caso | Valor del contrato frente al proveedor (RUES, último año) |
|---|---|
| Obra de taludes | **14 veces** sus ingresos. Empresa constituida 26 meses antes, con ingresos de $0 el año anterior |
| Suministro de personal temporal | **15 veces** sus ingresos y **23 veces** su patrimonio. Su registro de proponentes (RUP) perdió efectos dos veces por no renovarlo |
| Vehículos de salud | **7,6 veces** su patrimonio. La actividad registrada (práctica médica) no corresponde al objeto |
| Alquiler de maquinaria | 2,8 veces sus ingresos, sumado al patrón P1 |

### P4 · Un proveedor creado después del desastre

- Un fondo mixto **inscrito en la cámara de comercio 8 días después del sismo y 3 días antes** de firmar un convenio con el municipio. No tenía ingresos ni historial.
- El convenio se presentó como "interadministrativo" (para "aunar esfuerzos"), pero en la práctica pagaba un servicio de transporte cotizado por un **tercero**: el fondo funcionaba como intermediario.
- Un segundo convenio con el mismo fondo, **10 veces más grande**, se publicó **sin ningún documento** y sin supervisor.

### P5 · Urgencia manifiesta tardía

- Hay contratos directos de más de $15.000 millones firmados **102 días después** del sismo, con base en un segundo decreto de urgencia expedido 46 días después del evento.

### P6 · Un beneficiario recibe más que el tope por persona

- En un programa de entrega de materiales con un tope de alrededor de $4 millones por beneficiario, **4 beneficiarios** recibieron cerca de $8 millones cada uno en dos órdenes. Una de esas dobles entregas se hizo el mismo día. Otros beneficiarios repartieron sus $4 millones en varias órdenes sin pasarse.

### P7 · El mismo pago registrado dos veces

- La misma póliza (mismo número, mismo documento, mismo valor, misma fecha) aparece en **dos registros** del SECOP.

### P8 · Saltos de precio entre productos equivalentes

| Producto | Diferencia |
|---|---|
| Teja de zinc de 3,05 m, calibre 33-34 | Cotización regional de $37.100 frente a una orden de compra previa de $106.194 y un catálogo público de $130.900 (**hasta 3,5 veces**) |
| Legumbre en bolsa de 500 g dentro del mismo kit | Fríjol a **4,6 veces** el precio de la lenteja |
| Diésel por galón (control) | 1,08 veces entre dos municipios con dos meses de diferencia. Es un precio de mercado normal |

---

## 3. Reglas propuestas para el kernel

Son candidatas. Cada una es una acción o un control antes de comprometer o de pagar. La decisión es del orquestador.

| # | Regla | Cuándo se dispara | Nivel sugerido | Pieza del reto |
|---|---|---|---|---|
| R1 | **Cotizaciones calcadas** | La razón precio_cotizante / precio_ganador es casi constante entre ítems (desviación estándar menor a 0,02) en 2 o más cotizaciones | bloqueo hasta justificar | sobreprecio |
| R2 | **CDP sobrecomprometido** | La suma de los compromisos asociados a un CDP supera su valor | bloqueo | cupo y cuadre |
| R3 | **Contrato frente a capacidad** | El valor supera 5 veces los ingresos o el patrimonio del proveedor en el último año | alerta | proveedor atípico |
| R4 | **Proveedor recién creado** | El proveedor se constituyó o inscribió hace menos de 90 días, o después del evento | alerta, y bloqueo si además R3 | proveedor atípico |
| R5 | **Actividad incongruente** | El código de actividad del proveedor no corresponde a la categoría del objeto | alerta (no bloqueo, para evitar falsos positivos) | proveedor atípico |
| R6 | **Urgencia tardía** | Contratación directa por urgencia firmada más de 60 días después del evento | alerta | flujo PNUD |
| R7 | **Tope por beneficiario** | La suma de las entregas a una misma persona supera el tope del programa | bloqueo | cupo por rubro |
| R8 | **Pago duplicado** | Mismo proveedor, mismo número de documento y mismo valor | bloqueo (ya cubierto por la unicidad de facturas) | factura repetida |
| R9 | **Mismo objeto repetido** | Mismo proveedor, mismo objeto y mismo valor en menos de 30 días, con números distintos | alerta | factura repetida |

**Nota sobre la señal de actividad del proveedor.** En la investigación aparecieron dos casos reales en que la actividad registrada no correspondía al objeto: un cotizante de materiales de construcción que ofrecía computadores y una empresa de práctica médica que vendía vehículos. Esto respalda mantener una versión de la señal **como alerta y no como bloqueo**, en lugar de retirarla del todo.

---

## 4. Casos de prueba sugeridos para QA (datos ficticios)

1. **R1:** tres cotizaciones de 10 ítems; la B es exactamente la A × 1,08 y la C es la A × 1,20. Se espera alerta de cotizaciones calcadas. Variante: la B es la A × (1,08 ± ruido aleatorio de 3%). No se espera alerta.
2. **R2:** un CDP de 7.200.000 con dos asignaciones de 7.200.000. La segunda debe quedar bloqueada.
3. **R3 + R4:** un proveedor ficticio constituido hace 40 días, con ingresos de 0 y un contrato de 2.000.000.000. Se espera alerta, y bloqueo por la combinación.
4. **R7:** un beneficiario con tope de 4.000.000 recibe una orden de 4.000.000 y luego otra de 3.998.000. La segunda debe quedar bloqueada.
5. **R9:** dos contratos con el mismo proveedor, objeto y valor, con 10 días de diferencia y números distintos. Se espera alerta.
