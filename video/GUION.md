# Control Vivo · Guion de grabación

Corte de 01:52 a 24 fps, 1920 × 1080. El punto que recorre el plano representa el dinero. Se detiene cuando falta cupo y vuelve a moverse al explicar una operación permitida. Los cortes siguen las decisiones. Dejar que el público lea cada resultado antes de pasar al siguiente.

## Locución y planos

Grabar en español de Colombia, con voz conversada. Entrar en cada marca y respirar al final de la frase. La tercera columna alimenta tanto los subtítulos como la hoja de grabación. Leer **locucion.txt** después de preparar el corte. El montaje sustituye {fecha} y {contratos} con el filtro y el total de la instantánea pública. No leer rótulos ni acotaciones.

| Entrada | Plano | Locución | Acción de cámara o captura |
| --- | --- | --- | --- |
| 00:00 | sismo | El {fecha} tembló en Colombia. | El pulso cruza la fecha y deja una línea horizontal. |
| 00:05 | sismo | La ayuda urge. El control suele llegar tarde. | El pulso se adelanta a la marca de control. |
| 00:09 | contratos | La búsqueda del sismo en SECOP II arroja {contratos} contratos. | La línea se abre en una trama de contratos. Sostener el total. |
| 00:15 | contratos | ¿Podemos seguir también la plata del fondo de reconstrucción? | Abrir el plano al valor contratado y al corte de los datos. |
| 00:19 | brecha | Para el fideicomiso del Fondo Milagro solo aparecen registros de valor cero. | Interrumpir el recorrido en la publicación de SECOP II. |
| 00:24 | brecha | Con esos registros no podemos rastrear sus giros. | Mantener visible el tramo sin información. |
| 00:28 | motor | Control Vivo revisa cada peso antes de moverlo. | La misma línea llega al motor y espera. |
| 00:32 | motor | Todas las entidades pasan por el mismo control. | Convergen los aportes en una sola compuerta. |
| 00:36 | cupo | El tope de cada rubro es un porcentaje del fondo. | La marca de tope sigue al total. |
| 00:41 | cupo | Si se retira un aporte, el tope baja de inmediato. | Encoger el fondo y el tope. Mantener fijo lo usado. |
| 00:46 | bloqueo | Esta compra supera el cupo disponible. | Mesa de Control. Encuadrar la solicitud y el cupo. |
| 00:49 | bloqueo | El sistema la bloquea antes de apartar la plata. | Sostener el motivo y el saldo intacto. |
| 00:53 | bloqueo | Para atender la urgencia, el equipo puede reasignar porcentajes. | Mostrar la opción de reasignar sin confirmar. |
| 00:57 | controles | Comparamos precios con compras públicas y revisamos al proveedor. | Acercamiento a referencia y registro mercantil. |
| 01:01 | controles | Simulamos las consultas al RUES y a la DIAN. | Distinguir proveedor y CUFE de la factura. |
| 01:05 | alerta | Una factura parecida a otra genera una alerta. | Abrir el motivo de revisión en la Mesa. |
| 01:09 | alerta | Otra persona revisa el caso y registra su decisión. | Sostener la bandeja del aprobador y el campo de motivo. |
| 01:13 | espina | Cada decisión queda enlazada a la anterior con una huella digital. | Encadenar los eventos por hash. |
| 01:18 | flujo | ¿Quién aportó y quién recibió los recursos? | Atlas de la Mesa. Abrir el flujo del fondo. |
| 01:22 | flujo | El fondo reúne los aportes y muestra los pagos por etapa. | Resaltar el rubro y el receptor. Conservar la nota sobre el fondo común. |
| 01:26 | territorio | El mapa ubica a las entidades que contrataron. | Atlas público. Seleccionar un municipio. |
| 01:30 | cobertura | En la Mesa vemos qué necesidades faltan por cubrir en cada municipio. | Corte a cobertura municipal del fondo de demostración. |
| 01:35 | ciudadana | Cualquier persona puede consultar la Vista ciudadana sin iniciar sesión. | Mostrar cabecera y rubros de la portada pública. |
| 01:40 | certificado | El donante privado puede verificar su constancia de aporte. | Acercamiento a la verificación de la constancia. |
| 01:45 | cierre | Control Vivo. Equipo J&C. Reconstrucción, PNUD. | Firma del equipo. Dejar respirar la última imagen. |
| 01:52 | fin | | Fin exclusivo. |

Dos posibles remates para discutir con el equipo, fuera del montaje y sin aprobar como lema. Si eligen uno, sustituir la última locución y conservar los créditos en pantalla.

- A. «Antes de asignar, revisamos. Después, cualquiera puede seguir el gasto».
- B. «¿Qué pasó con el fondo? Consultemos los pagos por etapa..

## Capturas del domingo · 08:00–10:00 COT

Usar el sitio desplegado en https://control-vivo.vercel.app. Preparar recortes horizontales legibles. Una captura PNG por nombre, sin barras del navegador. Para una acción, guardar el resultado estable. El encuadre conserva la imagen completa dentro de 1680 × 740. Las tomas sin archivo llevan la marca «Esquema». Las capturas sustituyen el esquema automáticamente.

| Archivo | Tiempo | Qué dejar visible |
| --- | --- | --- |
| bloqueo.png | 00:46–00:57 | Apartar cupo, respuesta de cupo excedido, disponible y alternativa de reasignación. |
| alerta.png | 01:05–01:13 | Factura parecida en revisión, rol aprobador y motivo. Una duplicada exacta se bloquea y corresponde a otro caso. |
| flujo.png | 01:18–01:26 | /mesa/atlas?vista=fondo con recorrido seleccionado, aportante, rubro, receptor y pago. |
| territorio.png | 01:26–01:30 | /atlas?vista=territorio con mapa, municipio y fuente SECOP II. |
| cobertura.png | 01:30–01:35 | /mesa/atlas?vista=cobertura con necesidad, cobertura y faltante. |
| ciudadana.png | 01:35–01:40 | / sin sesión. Renovar la cabecera provisional con rubros y saldos respaldados por la semilla. |
| certificado.png | 01:40–01:45 | /constancia/[actorId] con el título y la opción de verificar. Ocultar el aportante y los códigos. |

Usar únicamente el espacio de demostración para la Mesa. Recortar u ocultar con máscara opaca personas, empresas, identificadores, correos y valores que no provengan de los datos del repositorio. Mantener los avisos de simulación. Si hace falta iniciar sesión, pedir la captura al responsable. Distinguir siempre señales para revisión humana de decisiones de la plataforma. El mapa muestra la sede de quien contrata. Los aportes entran a una bolsa común. El flujo muestra montos por etapa sin atribuir un pago concreto a una donación. La constancia documenta el aporte y su registro. La entidad receptora autorizada expide el certificado tributario.

La cifra de contratos corresponde a la búsqueda por palabras en SECOP II desde la fecha del sismo. El valor contratado no es el valor del Fondo Milagro. La observación sobre el fideicomiso está documentada en [Fuentes de datos](../docs/fuentes-de-datos.md). No implica ausencia de gasto.


## Preparar, revisar y exportar

Desde la raíz del repositorio, con Bun, Node, Python, FFmpeg y las skills locales filmcraft y motion-lab instaladas bajo `~/.claude/skills` (o `SKILLS_DIR`).

```sh
cd video
bun install --frozen-lockfile
./node_modules/.bin/playwright install chromium --only-shell
bun run preparar
```

El comando crea `~/.local/state/govtech-2026/video/capturas/` y muestra la carpeta única del corte. En ella quedan `locucion.txt`, el HTML autónomo en `escena/index.html` y un PNG por frase. Para inspeccionar un instante, abrir el HTML con `?t=49`. El mapa provisional lee la geometría del Atlas desde el árbol local o desde `origin/feat/atlas-visual`. Si ambas fuentes faltan, el plano muestra solo los totales. Geometría de Natural Earth y cabeceras de DIVIPOLA, DANE, adaptadas por el Atlas bajo [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/).

Guardar los PNG aprobados en `capturas/`. Para mostrar cambios dentro de un plano, añadir opcionalmente una captura por frase con su marca de entrada. Por ejemplo, `bloqueo-0046.png` para la solicitud, `bloqueo.png` para la respuesta y `bloqueo-0053.png` para la reasignación. Cada variante solo reemplaza su frase. Ejecutar `bun run preparar` de nuevo, revisar las previas y confirmar que la hoja coincide con el audio humano antes de mezclar.

- `bun run render` permite esquemas para el ensayo.
- `bun run render --final` exige las capturas base. Revisar a mano la procedencia y los datos visibles. El control automático solo comprueba presencia y decodificación.
- El render usa un trabajador y deja `anim.mp4` mudo con subtítulos integrados, cuadros extraídos por plano, `manifest.json` y `filmcraft.json`. Cada ejecución usa otra carpeta. Conservar estos archivos fuera de Git.

Para la voz del equipo, grabar una pista completa desde el inicio, incluida la pausa final. Desde la carpeta del corte, con la pista ya sincronizada, usar el siguiente comando y revisar el resultado con audífonos.

```sh
ffmpeg -i anim.mp4 -i voz.wav -map 0:v -map 1:a -c:v copy -af apad -shortest -c:a aac -b:a 192k -movflags +faststart con-voz.mp4
```
