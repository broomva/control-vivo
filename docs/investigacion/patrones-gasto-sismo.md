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

Las notas agrupan observaciones de contratos y soportes externos. El Atlas no contiene todos esos documentos. Las preguntas indican qué revisar antes de interpretar cada señal.

### P1 · Proporciones repetidas entre cotizaciones

En varias cotizaciones se repite la misma diferencia porcentual frente al precio ganador a lo largo de los ítems. En otras coinciden los textos de las fichas técnicas.

**Hipótesis a verificar.** ¿Se usó el precio ganador como base del estudio de mercado? Conviene revisar las cotizaciones originales y sus fechas.

### P2 · Un mismo certificado de disponibilidad (CDP) para varios compromisos

Varios contratos del mismo proveedor citan un CDP cuyo valor equivale al de un solo contrato.

**Hipótesis a verificar.** ¿Se contrató más de una vez el mismo servicio para el mismo periodo? Hay que cotejar los compromisos, las entregas, las facturas y los giros.

### P3 · Valor del contrato frente a ingresos y patrimonio

En las empresas revisadas, el valor del contrato superaba los ingresos anuales o el patrimonio reportado en el RUES.

**Hipótesis a verificar.** ¿Con qué recursos contaba la empresa para cumplir el contrato? Hay que contrastar el periodo de los estados financieros con el plazo y las condiciones de ejecución.

### P4 · Inscripción posterior al sismo

Una empresa figura inscrita después del sismo y poco antes de firmar. Entre los soportes aparece una cotización de un tercero.

**Hipótesis a verificar.** ¿La empresa actuó como intermediaria? Hay que comprobar quién prestó el servicio y a quién se pagó.

### P5 · Tiempo entre el sismo y la contratación por urgencia

Las notas describen contratos directos por urgencia manifiesta firmados varios meses después del sismo.

**Hipótesis a verificar.** ¿Seguía vigente la causal en la fecha de firma? ¿Qué hechos cita el decreto de urgencia posterior al sismo que sirvió de fundamento?

### P6 · Valor acumulado de las órdenes por beneficiario

Al agrupar las órdenes por beneficiario, algunos totales superaban el tope del programa.

**Hipótesis a verificar.** ¿Lo recibido superó el tope? Antes de sumar hay que distinguir las órdenes ejecutadas de las anuladas o reemplazadas.

### P7 · Registros repetidos de un soporte

Varios registros coinciden en el número del soporte, la fecha y el valor.

**Hipótesis a verificar.** ¿Se registró varias veces un mismo soporte o hubo más de un pago? Para distinguirlos hay que consultar los comprobantes de giro.

### P8 · Diferencias de precios unitarios

Las notas registran diferencias de precio entre cotizaciones, órdenes de compra anteriores y catálogos públicos.

**Hipótesis a verificar.** ¿Persiste la diferencia al comparar la misma especificación, unidad de medida, fecha y lugar de entrega, incluidos los costos de transporte?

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

**Actividad del proveedor.** Una diferencia entre la actividad registrada y el objeto contractual amerita revisar los soportes antes de decidir (R5).

---

## 4. Casos de prueba sugeridos para QA (datos ficticios)

1. **R1:** tres cotizaciones de 10 ítems; la B es exactamente la A × 1,08 y la C es la A × 1,20. Se espera una alerta por cotizaciones proporcionales. Variante: la B es la A × (1,08 ± ruido aleatorio de 3%). No se espera alerta.
2. **R2:** un CDP de 7.200.000 con dos asignaciones de 7.200.000. La segunda debe quedar bloqueada.
3. **R3 + R4:** un proveedor ficticio constituido hace 40 días, con ingresos de 0 y un contrato de 2.000.000.000. Se espera alerta, y bloqueo por la combinación.
4. **R7:** un beneficiario con tope de 4.000.000 recibe una orden de 4.000.000 y luego otra de 3.998.000. La segunda debe quedar bloqueada.
5. **R9:** dos contratos con el mismo proveedor, objeto y valor, con 10 días de diferencia y números distintos. Se espera alerta.
