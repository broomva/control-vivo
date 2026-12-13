# Control Vivo · Guion ejecutable del corte 2

El render actual usa esta tabla. Para el corte 3, consultar el [storyboard](STORYBOARD.md), la [locución prevista](locucion.txt) y las [notas de producción](PRODUCCION.md). La composición del corte 3 se ajustará después de las capturas. Cada render genera su propia hoja de voz en la carpeta de salida.

Corte de 01:29 a 24 fps, 1920 × 1080. El recorrido empieza con una pregunta ciudadana. Después seguimos los kits escolares y una factura repetida en el escenario de demostración. Cada cambio de plano deja tiempo para leer el resultado.

## Locución y planos

La tercera columna del corte 2 alimenta los subtítulos y el archivo `locucion.txt` generado en la carpeta de cada corte. El [texto del corte 3](locucion.txt) se escribe a mano y se mantiene junto al storyboard. El montaje toma el total y la fecha de la instantánea publicada. La narración sintética en español de Colombia lee solo las frases de esa hoja.

| Entrada | Plano | Locución | Acción de cámara o captura |
| --- | --- | --- | --- |
| 00:00 | sismo | Tras el sismo, ¿cómo saber qué se pagó? | El pulso cruza la fecha. Presentar Control Vivo. |
| 00:05 | contratos | Al buscar el sismo en SECOP encontramos {contratos} contratos. | Distinguir el valor contratado del pagado al corte. |
| 00:11 | territorio | En el Atlas público vemos dónde están las entidades contratantes. | Acercarse al mapa de sedes por municipio. |
| 00:16 | privacidad | El Atlas permite consultar pagos y no muestra nombres de personas naturales. | Seleccionar un contrato anonimizado en el flujo observado. |
| 00:22 | privacidad | Las señales orientan la revisión humana. | Mantener el foco en los datos protegidos. |
| 00:26 | cupo | En Control Vivo, cada rubro tiene un porcentaje del fondo. | Pasar de datos abiertos al escenario de demostración. Fijar la marca de Educación. |
| 00:31 | cupo | Al retirar un aporte, baja el tope de Educación. | El tope se desplaza. Lo contratado permanece fijo. |
| 00:36 | cupo | El rubro queda sin respaldo suficiente y bloquea nuevas compras. | Mostrar el faltante y el intento bloqueado de comprar kits. |
| 00:41 | rescate | La coordinación pasa parte de la reserva a Educación. | Mostrar origen y destino de la reasignación. |
| 00:45 | rescate | Ya hay cupo para transportar los kits escolares. | Sostener la asignación permitida. |
| 00:49 | simular | Simulemos el registro de una factura repetida. | Seleccionar Simular en Registrar factura. |
| 00:53 | simular | Vemos el bloqueo sin guardar cambios. | La simulación no agrega eventos. |
| 00:57 | confirmar | Al confirmar, el sistema bloquea la factura y registra el intento. | Misma factura. Confirmar. Sostener el bloqueo. |
| 01:03 | espina | La cadena enlaza cada decisión, incluso los intentos bloqueados. | Destacar el intento en la espina y la verificación de la cadena. |
| 01:09 | controles | Este escenario simula las consultas al RUES y a la DIAN. | Identificar las verificaciones simuladas del proveedor y la factura. |
| 01:14 | controles | Con clave, un intermediario consulta ambas fuentes para personas jurídicas. | Identificar la capacidad disponible sin atribuirla al escenario. |
| 01:19 | certificado | El donante privado puede verificar su constancia de aporte. | Mostrar el acceso de verificación de la constancia. |
| 01:24 | cierre | Control Vivo. Equipo J&C. Reconstrucción, PNUD. | Firma del equipo y pausa final. |
| 01:29 | fin | | Fin exclusivo. |

Posibles remates para discutir con el equipo, fuera del corte. Si eligen uno, sustituir la última locución y conservar los créditos.

- A. «Antes de asignar, revisamos. Después, cualquiera puede seguir el gasto».
- B. «¿Qué se pagó tras el sismo? El Atlas está abierto».

## Capturas del domingo · 08:00–10:00 COT

Solo en esa ventana, usar https://control-vivo.vercel.app. Para la Mesa, solicitar las capturas al responsable de la sesión de demostración. Usar los resultados ya registrados en el escenario cuando sea posible. No alterar el fondo público para grabar. Las tomas sin archivo llevan la marca «Esquema». El montaje conserva cada PNG dentro de 1680 × 740.

| Archivo | Tiempo | Qué dejar visible |
| --- | --- | --- |
| contratos.png | 00:05–00:11 | /atlas?vista=flujo en modo observado, con la fuente, el corte, el valor contratado y el pagado. |
| territorio.png | 00:11–00:16 | /atlas?vista=territorio con mapa y sedes. |
| privacidad.png | 00:16–00:26 | Atlas ciudadano con una fila «Persona natural» y el pago. Si se muestra una señal, conservar su fuente y la fecha del registro cuando exista. |
| cupo.png | 00:26–00:41 | Educación antes del retiro. Incluir también cupo-0031.png tras el retiro y cupo-0036.png con el rubro congelado. |
| rescate.png | 00:41–00:49 | Traslado de Reserva a Educación y rescate-0045.png con el transporte permitido. |
| simular.png | 00:49–00:57 | /mesa/acciones, Registrar factura. Incluir simular-0053.png con el resultado de Simular. |
| confirmar.png | 00:57–01:03 | Resultado de Confirmar la misma factura duplicada. |
| espina.png | 01:03–01:09 | /mesa/espina, evento bloqueado y comprobación de la cadena. |
| certificado.png | 01:19–01:24 | /constancia/[actorId] con el título y la opción de verificar. |

Recortar u ocultar personas, empresas, identificadores, correos y cifras ajenas a la instantánea. Conservar avisos de simulación. El mapa muestra la sede de quien contrata. La constancia documenta el aporte sin atribuirle un pago particular.

Antes de exportar, actualizar la copia de trabajo con la instantánea publicada de `apps/web/public/datos/sismo/`. Verificar la fecha de corte y los totales del Atlas contra la hoja y las previas. El filtro textual puede incluir coincidencias incidentales. Ninguna señal implica una conclusión sobre un proveedor.

## Preparar, revisar y exportar

Usar Bun, Node.js 24.2.0 o posterior, Python y FFmpeg. Para renderizar o exportar con voz, definir `SKILLS_DIR` con la carpeta que contiene las skills públicas `filmcraft`, `motion-lab` y `soundcraft`. Las previas se pueden preparar sin ellas.

La salida predeterminada es `video/.salida/`. Para cambiarla, definir `CONTROL_VIVO_VIDEO_SALIDA` antes de preparar, renderizar y exportar la voz. Las rutas relativas de ambas variables parten de `video/`. Mantener la misma salida para reutilizar la caché.

Desde la raíz del repositorio, comprobar que Git ignora las cinco rutas de ejemplo y preparar las previas.

```sh
git check-ignore -v video/.salida/corte/locucion.txt video/capturas/ingreso.html video/voz.wav video/ensayo/demo.mp4 video/mesa.png
cd video
bun install --frozen-lockfile
./node_modules/.bin/playwright install chromium --only-shell
bun run preparar
```

El comando crea `capturas/` dentro de la salida y muestra la carpeta única del corte. En ella quedan `locucion.txt`, el HTML autónomo en `escena/index.html` y un PNG por frase. Para inspeccionar un instante, abrir el HTML con `?t=49`. El mapa provisional lee la geometría del Atlas desde el árbol local o desde `origin/main`. Si ambas fuentes faltan, el plano muestra solo los totales. Geometría de Natural Earth y cabeceras de DIVIPOLA, DANE, adaptadas por el Atlas bajo [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/).

Guardar los PNG aprobados en `capturas/`. Incluir las variantes con marca de entrada indicadas en la tabla. Se pueden agregar otras por frase. Por ejemplo, `rescate.png` muestra el traslado de porcentaje y `rescate-0045.png` la compra que ya cabe. Cada variante solo reemplaza su frase. Ejecutar `bun run preparar` de nuevo, revisar las previas y confirmar el texto público de la hoja antes de pedir la voz.

- `bun run render` permite esquemas para el ensayo.
- `bun run render --final` exige las capturas base y las variantes indicadas en la tabla. Revisar a mano la procedencia y los datos visibles. El control automático solo comprueba presencia y decodificación.
- El render usa un trabajador y deja `anim.mp4` mudo con subtítulos integrados, cuadros extraídos por plano, `manifest.json` y `filmcraft.json`. Cada ejecución usa otra carpeta. Conservar estos archivos fuera de Git.

## Narración sintética opcional

Ejecutar desde `video/`. El corte sin voz funciona sin credencial. Para la versión narrada, definir `CORTE` con la carpeta que imprimió el render y `VOZ` con el identificador de la voz elegida.

El equipo eligió Lumina, de acento colombiano, en la [biblioteca pública de ElevenLabs](https://elevenlabs.io/docs/eleven-creative/voices/voice-library/) y no clonó ninguna voz. Antes de la primera solicitud del corte 3, confirmar en la ficha de Lumina su procedencia y las condiciones de uso del plan según los [términos de la biblioteca](https://elevenlabs.io/vla).

Con la credencial de ElevenLabs ya disponible en la sesión, ejecutar los comandos siguientes. El paso de voz solo lee `ELEVENLABS_API_KEY` del entorno. Mantenerla fuera del repositorio y de los argumentos.

```sh
bun run voz listar
bun run voz muestras "$CORTE" "$VOZ"
bun run voz exportar "$CORTE" "$VOZ"
```

- `muestras` acepta hasta tres identificadores separados por espacios. Genera los dos primeros subtítulos por voz junto al corte. El paso es opcional.
- `exportar` compara la hoja con los subtítulos integrados en la composición y envía solo el texto de cada frase, con la pronunciación ajustada en `pronunciacion.mjs`. No envía imágenes, datos del tablero ni archivos. Usa Eleven Multilingual v2.
- Cada toma queda en `cache-voz/` dentro de la salida con una clave derivada de la voz, el texto, el modelo y sus parámetros. El registro local `consumo.jsonl` suma caracteres enviados, incluidas las muestras. Una toma reutilizada no se solicita de nuevo.
- Si falta la credencial, una toma no tiene sonido o se sale de su intervalo, la exportación se detiene. Si la frase es demasiado larga, acortarla en la tabla de este guion, volver a renderizar y exportar sobre el nuevo corte. Conservar intacta la hoja generada en la carpeta de salida.
- La mezcla conserva los cuadros originales y usa solo voz, a velocidad natural. Normaliza en dos pasadas para web y exporta AAC. Revisar `con-voz.mp4`, `voz.json` y `filmcraft.json` en la subcarpeta de mezcla que imprime el comando. Escuchar en particular el conteo de contratos, las siglas y el cierre.
- `bun run probar:voz` ejecuta las pruebas con un proveedor simulado y FFmpeg, sin consumir caracteres.
