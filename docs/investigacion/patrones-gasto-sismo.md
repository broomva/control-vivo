# Patrones de riesgo en el gasto real del sismo del 10 de agosto de 2026

El equipo documentó esta investigación el 12 de diciembre de 2026 con datos públicos del SECOP I y II y del RUES. Se consultaron con Croma como herramienta de investigación, fuera del camino crítico (D-04).

**Alcance de este documento.** Recoge los patrones y las reglas que salen de contratos reales, **sin nombres de empresas, personas ni números de contrato** (D-06 en `MEMORY/DECISIONS.md` y la regla de datos ficticios de `AGENTS.md`). El detalle con nombres y referencias se queda fuera del repositorio. Las cifras de la investigación externa se reservan para el análisis. Cada señal requiere revisar los soportes antes de sacar conclusiones.

---

## 1. El universo revisado

**Investigación externa.** La nota «consulta del autor, no reproducible desde este repositorio; fecha de corte no registrada» aplica a toda la tabla. El periodo de firma y la fecha de redacción no permiten deducir cuándo se consultaron los datos.

| Dato reportado | Fuente según las notas de investigación | Corte |
|---|---|---|
| 1.252 contratos cuyo objeto menciona el sismo, firmados del 10 de agosto al 7 de diciembre de 2026 por 173 entidades, por unos $307.600 millones con adiciones | SECOP I y II, consulta de contratos vía Croma | Sin registrar |
| 75 % del valor contratado por urgencia manifiesta | SECOP I y II, misma consulta de contratos | Sin registrar |
| 94 % del valor contratado por entidades territoriales | SECOP I y II, misma consulta de contratos | Sin registrar |
| 9 procesos del patrimonio autónomo de reconstrucción por unos $7.226 millones, sin adjudicación reportada | SECOP, consulta de procesos vía Croma. Dos patrimonios de la fiduciaria comparten NIT y se distinguen por descripción | Sin registrar |

**Por qué difieren los totales.** La investigación reunió 1.252 contratos de SECOP I y II sin fecha de corte registrada. El Atlas contó **979 contratos de SECOP II por COP 237.978.857.557** al **12 de diciembre de 2026**. Su [filtro](../../apps/web/public/datos/sismo/meta.json) busca «sismo» o «terremoto» en el objeto o en la descripción del proceso desde el 10 de agosto de 2026. Los [registros del Atlas](../../apps/web/public/datos/sismo/contratos.json) pueden incluir coincidencias incidentales.

Los anexos escaneados o comprimidos dificultan la lectura automática de los precios unitarios (E-05). Conviene contrastarlos con una tabla de referencias revisada.

---

## 2. Patrones encontrados

### P1 · Proporciones repetidas entre cotizaciones

Las notas describen dos casos en ciudades distintas.

- **Alquiler de maquinaria (municipio A):** en 36 de 36 ítems, la cotización del segundo oferente es **exactamente la del ganador × 1,08**. El tercero es igual al ganador o el ganador × 1,2 en 22 ítems. El promedio incluyó un valor 10 veces mayor que los demás.
- **Equipos de cómputo (institución educativa B):** en 9 de 9 ítems comparables, una cotización es la ganadora **× 1,12 a 1,15** y la otra **× 1,26 a 1,30**. Las dos perdedoras comparten el texto de la ficha técnica palabra por palabra. Uno de los cotizantes tiene como actividad principal los materiales de construcción.

**Hipótesis a verificar.** ¿Se usó el precio ganador como base del estudio de mercado? Las proporciones repetidas justifican revisar las cotizaciones originales y sus fechas.

### P2 · Un mismo certificado de disponibilidad (CDP) para varios compromisos

- Dos contratos vigentes con el mismo objeto y proveedor citan un CDP cuyo valor equivale al de un contrato. Un tercer contrato cita el mismo CDP y coincide en objeto y clausulado.
- **Hipótesis a verificar.** ¿Los tres contratos cubren el mismo servicio y periodo? Para establecer si hubo pagos repetidos hay que cotejar entregas, facturas y giros.

### P3 · Valor del contrato frente a ingresos y patrimonio

| Caso | Valor del contrato frente al proveedor (RUES, último año) |
|---|---|
| Obra de taludes | **14 veces** sus ingresos. Empresa constituida 26 meses antes, con ingresos de $0 el año anterior |
| Suministro de personal temporal | **15 veces** sus ingresos y **23 veces** su patrimonio. Su registro de proponentes (RUP) perdió efectos dos veces por no renovarlo |
| Vehículos de salud | **7,6 veces** su patrimonio. La actividad registrada (práctica médica) no corresponde al objeto |
| Alquiler de maquinaria | 2,8 veces sus ingresos, sumado al patrón P1 |

### P4 · Inscripción posterior al sismo

- El proveedor figura inscrito después del sismo y pocos días antes de firmar. La consulta no mostró ingresos ni historial previo.
- Las notas relacionan el convenio interadministrativo con una cotización de transporte de un tercero. **Hipótesis a verificar.** ¿El proveedor actuó como intermediario? Hay que comprobar quién prestó el servicio y a quién se pagó.
- En otro convenio del mismo proveedor, por un valor 10 veces mayor, la consulta no mostró anexos ni supervisor.

### P5 · Tiempo entre el sismo y la contratación por urgencia

- Hay contratos directos de más de $15.000 millones firmados **102 días después** del sismo, con base en un segundo decreto de urgencia expedido 46 días después del evento.

### P6 · Valor acumulado de las órdenes por beneficiario

- En un programa de materiales con un tope cercano a $4 millones por beneficiario, las órdenes sumaban cerca de $8 millones por persona en 4 casos con dos órdenes. En otros casos, varias órdenes sumaban hasta el tope. Hay que verificar las entregas efectivas.

### P7 · Dos registros de una póliza

- La misma póliza (mismo número, mismo documento, mismo valor, misma fecha) aparece en **dos registros** del SECOP.

### P8 · Saltos de precio entre productos equivalentes

| Producto | Diferencia |
|---|---|
| Teja de zinc de 3,05 m, calibre 33-34 | Cotización regional de $37.100 frente a una orden de compra previa de $106.194 y un catálogo público de $130.900 (**hasta 3,5 veces**) |
| Legumbre en bolsa de 500 g dentro del mismo kit | Fríjol a **4,6 veces** el precio de la lenteja |
| Diésel por galón (control) | 1,08 veces entre dos municipios con dos meses de diferencia. |

---

## 3. Reglas propuestas para el kernel

Son candidatas. Cada una es una acción o un control antes de comprometer o de pagar. La decisión es del orquestador.

| # | Regla | Cuándo se dispara | Nivel sugerido | Pieza del reto |
|---|---|---|---|---|
| R1 | **Cotizaciones proporcionales** | La razón precio_cotizante / precio_ganador es casi constante entre ítems (desviación estándar menor a 0,02) en 2 o más cotizaciones | bloqueo hasta justificar | sobreprecio |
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

1. **R1:** tres cotizaciones de 10 ítems; la B es exactamente la A × 1,08 y la C es la A × 1,20. Se espera una alerta por cotizaciones proporcionales. Variante: la B es la A × (1,08 ± ruido aleatorio de 3%). No se espera alerta.
2. **R2:** un CDP de 7.200.000 con dos asignaciones de 7.200.000. La segunda debe quedar bloqueada.
3. **R3 + R4:** un proveedor ficticio constituido hace 40 días, con ingresos de 0 y un contrato de 2.000.000.000. Se espera alerta, y bloqueo por la combinación.
4. **R7:** un beneficiario con tope de 4.000.000 recibe una orden de 4.000.000 y luego otra de 3.998.000. La segunda debe quedar bloqueada.
5. **R9:** dos contratos con el mismo proveedor, objeto y valor, con 10 días de diferencia y números distintos. Se espera alerta.
