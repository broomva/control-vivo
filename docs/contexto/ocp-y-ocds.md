# Control Vivo frente a los indicadores de riesgo de OCP y el estándar OCDS

Aporte del carril de QA (Jc), 13 dic 2026. Muestra que cada regla de Control Vivo responde a un indicador internacional de riesgo en contratación pública, y dónde Control Vivo va más allá: actúa **antes** del pago.

## Fuente

- Open Contracting Partnership (OCP), *Red Flags in Public Procurement: A guide to using data to detect and mitigate risks* (2024): 73 indicadores con código R001 a R073. https://open-contracting.org/wp-content/uploads/2024/12/OCP2024-RedFlagProcurement-1.pdf
- OCP es la autora del estándar de datos OCDS (Open Contracting Data Standard).
- «Empresa recién creada» **no** es un indicador de OCP: es una regla propia de Control Vivo (`EMPRESA_RECIENTE`).

## 1. Cada regla de Control Vivo y su indicador de OCP

| Código OCP | Nombre en la guía | Regla de Control Vivo | Momento |
|---|---|---|---|
| R046 | Bidder is debarred or on sanctions list | `PROVEEDOR_LISTA_RESTRICTIVA` (lista simulada), revisada en cada paso de la compra | Inscribir, asignar, facturar, recibir y girar |
| R045 | Bidder is not listed in business registries | Verificación RUES (simulada o con Croma) | Inscribir |
| R048 | Heterogeneous supplier | `PROVEEDOR_ACTIVIDAD_AJENA` (CIIU frente al rubro) | Asignar |
| R017 | Unreasonably low or high line item | Sobrecosto frente a la banda de precios de TVEC | Asignar |
| R068 | Contract transactions exceed contract amount | Lo facturado no supera lo asignado; el giro no supera lo recibido | Facturar y girar |
| R067 | Delivery failure | `ENTREGA_PARCIAL` y `SIN_RECIBIDO` (se retiene lo pendiente) | Girar |

Sin equivalente en OCP, aportes propios de Control Vivo: `CUPO_EXCEDIDO` (el cupo dinámico del reto) y `FACTURA_DUPLICADA`.

**Pendiente:** R011, *Splitting purchases to avoid procurement thresholds* (fraccionamiento). Se mediría con varias asignaciones al mismo proveedor y rubro, en pocos días, que juntas pasan un umbral. Hoy no existe.

## 2. Los mismos indicadores sobre los contratos reales del sismo

Calculado por QA sobre la foto de SECOP II del Atlas (`apps/web/public/datos/sismo/`, corte del 12 dic 2026, `main` `5c25cb6`). Son 979 contratos encontrados por palabras clave («sismo» o «terremoto», firmados desde el 10 ago 2026), así que es una aproximación.

| Código OCP | Qué mide | Valor en el corte |
|---|---|---|
| R013 | Uso alto de modalidades no competitivas | 937 de 979 contratos son de contratación directa (95,7 %), con el 89,3 % del valor |
| R018 | Una sola oferta recibida | 20 de 966 procesos con dato (poco significativo en contratación directa, donde no hay convocatoria) |
| R064 | Contratos con modificaciones | 206 contratos con algún evento de modificación registrado; 74 con días adicionados |
| R069 | Adiciones en valor | 9 contratos con adición en valor (la fuente no trae el monto adicionado) |
| R068 | Pagado mayor que lo contratado | 0 contratos. Al corte se ha pagado el 8,5 % y facturado el 11,5 % del valor contratado |

Además, 769 de los 979 contratos son con personas naturales. Se muestran solo agregados, sin nombre ni documento.

Ninguna señal prueba una irregularidad: son alertas para revisar.

## 3. Por qué hace falta Control Vivo aunque existan estas herramientas

- OCP mantiene **Cardinal**, una librería abierta que calcula señales de riesgo sobre datos OCDS de cualquier país: https://cardinal.readthedocs.io/en/latest/cli/indicators/index.html
- Sus 11 indicadores (R003, R018, R024, R025, R028, R030, R035, R036, R038, R048 y R058) comparan sobre todo ofertas entre competidores. Con el 95,7 % de contratación directa en el sismo, solo aplicarían R018 y R048.
- Además, todos se calculan **después** de publicado el contrato.
- **Conclusión:** las herramientas internacionales miden la competencia, y en la emergencia casi no la hay. Ese hueco lo llena Control Vivo, con control previo por cupo, proveedor, factura y recibido.

## 4. OCDS en Colombia

- Colombia publicó SECOP I, SECOP II y TVEC en OCDS solo de enero de 2011 a abril de 2022. El registro de OCP lo marca como «no longer updated by the publisher»: https://data.open-contracting.org/en/publication/61
- Por eso los contratos del sismo de 2026 **no** están en OCDS publicado, y Cardinal no se puede aplicar directo a los datos actuales.
- No hay una explicación pública de por qué se dejó de publicar: no se atribuye una causa.
- **Equivalencia del ciclo de Control Vivo con las etapas de OCDS:**

  | Etapa OCDS | Control Vivo |
  |---|---|
  | planning | Compromisos de los actores y rubros con tope |
  | tender | No aplica: compra directa |
  | awards | Asignación con proveedor validado |
  | contracts | Aprobación por otra persona |
  | implementation | Pagos (`transactions`), recibidos (`milestones`) y facturas (`documents`) |

- **Control Vivo ya exporta en OCDS 1.1** (PR #50, en `main` desde `6ef089a`): las compras de la Vista Ciudadana se descargan en `/api/publico/ocds`, con nombres solo de personas jurídicas declaradas y sin documentos. Frase para el pitch: «Colombia publicó en OCDS hasta 2022; Control Vivo exporta la emergencia en ese estándar desde el día uno».

## 5. Cita verificada para el pitch

OCP, lecciones de la pandemia de COVID-19: los países que compraron de forma más abierta compraron mejor, y los que no lo hicieron pagaron dos veces. https://www.open-contracting.org/2020/10/23/open-contracting-lessons-from-the-covid-19-pandemic/
