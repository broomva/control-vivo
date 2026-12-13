# Control Vivo frente a los indicadores de riesgo de OCP y el estándar OCDS

Aporte del carril de QA (Jc), 13 dic 2026. Muestra qué señales de riesgo de la guía internacional de OCP tienen una regla parecida en Control Vivo, y dónde Control Vivo va más allá: actúa **antes** del pago.

## Fuente

- Open Contracting Partnership (OCP), *Red Flags in Public Procurement: A guide to using data to detect and mitigate risks* (2024): 73 indicadores con código R001 a R073. https://open-contracting.org/wp-content/uploads/2024/12/OCP2024-RedFlagProcurement-1.pdf
- OCP es la autora del estándar de datos OCDS (Open Contracting Data Standard).
- «Empresa recién creada» **no** es un indicador de OCP: es una regla propia de Control Vivo (`EMPRESA_RECIENTE`).

## 1. Señales de OCP con una regla parecida en Control Vivo

Son **analogías**, no el mismo cálculo: OCP define cada indicador sobre datos publicados de contratación, y Control Vivo aplica una regla parecida antes de mover el dinero. Tampoco es el cálculo de la librería Cardinal.

| Código OCP | Nombre en la guía | Señal parecida en Control Vivo | Momento |
|---|---|---|---|
| R046 | Bidder is debarred or on sanctions list | `PROVEEDOR_LISTA_RESTRICTIVA` (lista simulada), revisada en cada paso de la compra | Inscribir, asignar, facturar, recibir y girar |
| R045 | Bidder is not listed in business registries | Verificación RUES (simulada o con Croma) | Inscribir |
| R048 | Heterogeneous supplier | `PROVEEDOR_ACTIVIDAD_AJENA`. OCP mide la variedad de lo que un proveedor gana entre contratos; Control Vivo compara su actividad declarada (CIIU) con el rubro | Asignar |
| R017 | Unreasonably low or high line item | Sobrecosto frente a la banda de precios de TVEC. OCP cubre las dos colas (muy bajo o muy alto); Control Vivo revisa solo el precio alto | Asignar |
| R068 | Contract transactions exceed contract amount | Lo facturado no supera lo asignado; el giro no supera lo recibido | Facturar y girar |
| R067 | Delivery failure | `ENTREGA_PARCIAL` y `SIN_RECIBIDO` (se retiene lo pendiente). OCP compara la entrega con una fecha debida; Control Vivo, con la cantidad contratada | Girar |

Sin equivalente en OCP, aportes propios de Control Vivo: `CUPO_EXCEDIDO` (el cupo dinámico del reto) y `FACTURA_DUPLICADA`.

**Pendiente:** R011, *Splitting purchases to avoid procurement thresholds* (fraccionamiento). Se mediría con varias asignaciones al mismo proveedor y rubro, en pocos días, que juntas pasan un umbral. Hoy no existe.

## 2. Los mismos indicadores sobre los contratos reales del sismo

Calculado por QA sobre la foto de SECOP II del Atlas (`apps/web/public/datos/sismo/`, corte del 12 dic 2026, `main` `5c25cb6`). Son 979 contratos encontrados por palabras clave («sismo» o «terremoto», firmados desde el 10 ago 2026), así que es una aproximación.

| Código OCP | Qué mide | Valor en el corte |
|---|---|---|
| R013 | Uso alto de modalidades no competitivas (OCP lo mide **por comprador**) | En el conjunto: 937 de 979 contratos son de contratación directa (95,7 %), con el 89,3 % del valor. No se calculó por comprador |
| R018 | Una sola oferta en un proceso abierto o selectivo | 20 de 966 procesos con dato tienen una sola oferta: 11 de contratación directa con ofertas, 6 de mínima cuantía y 3 de régimen especial con ofertas. Solo los de mínima cuantía se acercan a la definición de OCP |
| R064 | Contratos con modificaciones | 206 contratos con algún evento de modificación registrado; 74 con días adicionados |
| R069 | Adiciones en valor | 9 contratos con eventos de cambio de valor: 10 eventos, de los que 4 están publicados, 1 cancelado y 5 sin versión. La fuente no trae el monto adicionado |
| R068 | Pagado mayor que lo contratado | 0 contratos. Al corte se ha pagado el 8,5 % y facturado el 11,5 % del valor contratado |

Además, 769 de los 979 contratos están clasificados como de personas naturales en el Atlas (incluye 4 contratos con otro tipo de documento, que se enmascaran en esa categoría). Se muestran solo agregados, sin nombre ni documento.

Ninguna señal prueba una irregularidad: son alertas para revisar.

## 3. Por qué hace falta Control Vivo aunque existan estas herramientas

- OCP mantiene **Cardinal**, una librería abierta que calcula señales de riesgo sobre datos OCDS de cualquier país: https://cardinal.readthedocs.io/en/latest/cli/indicators/index.html
- Sus 11 indicadores (R003, R018, R024, R025, R028, R030, R035, R036, R038, R048 y R058) comparan sobre todo ofertas entre competidores, y con el 95,7 % de contratación directa en el sismo la mayoría tendría poco que medir. No verificamos uno por uno cuáles aplicarían: R003, por ejemplo, puede usar solo las fechas del proceso.
- Además, todos se calculan **después** de publicado el contrato.
- **Conclusión:** las herramientas internacionales miden sobre todo la competencia y trabajan después de publicado el contrato; en la emergencia casi no hay competencia. Ese hueco lo llena Control Vivo, con control previo por cupo, proveedor, factura y recibido.

## 4. OCDS en Colombia

- En el registro de OCP, **esa publicación** de Colombia (SECOP I, SECOP II y TVEC en OCDS) cubre de enero de 2011 a abril de 2022 y está marcada como «no longer updated by the publisher»: https://data.open-contracting.org/en/publication/61. No buscamos a fondo si existe otra publicación posterior.
- En esa publicación no están los contratos del sismo de 2026, así que Cardinal no se puede aplicar directo sobre ella.
- No encontramos una explicación pública de por qué dejó de actualizarse; no se atribuye una causa.
- **Equivalencia del ciclo de Control Vivo con las etapas de OCDS:**

  | Etapa OCDS | Control Vivo |
  |---|---|
  | planning | Compromisos de los actores y rubros con tope |
  | tender | No aplica: compra directa |
  | awards | Asignación con proveedor validado |
  | contracts | Aprobación por otra persona |
  | implementation | Pagos (`transactions`), recibidos (`milestones`) y facturas (`documents`) |

- **Control Vivo ya exporta en OCDS 1.1** (PR #50, en `main` desde `6ef089a`): las compras de la Vista Ciudadana se descargan en `/api/publico/ocds`, con nombres solo de personas jurídicas declaradas y sin documentos. Frase para el pitch: «La publicación de Colombia en OCDS que registra OCP llega hasta 2022; Control Vivo exporta la emergencia en ese estándar desde el día uno».
