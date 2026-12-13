# Control Vivo · Corte 3

**90 segundos · 1920 × 1080 · 24 fps · español de Colombia.** La pregunta «¿qué revisar antes de pagar?» conecta cinco decisiones. El [storyboard](STORYBOARD.md) explica el montaje y las [notas de producción](PRODUCCION.md) vinculan cada plano con la función que se demuestra.

## Locución, subtítulos y capturas

Editar [locucion.txt](locucion.txt) para cambiar el texto. Es la fuente tanto de los subtítulos integrados como de la voz. Actualizar la columna de locución del storyboard en el mismo cambio. [planos.mjs](planos.mjs) vincula cada entrada con un plano y permite insertar otra captura durante una frase. El montaje rechaza textos de más de quince caracteres por segundo y cifras escritas en la locución. El último segundo permite terminar los créditos sin acelerar la voz.

Usar capturas aprobadas de https://control-vivo.vercel.app en la ventana prevista para el domingo, de 08:00 a 10:00 de Bogotá. Para la Mesa, solicitar las capturas al responsable de la sesión de demostración. Usar Simular o resultados ya registrados. Mantener el encuadre en 1680 × 740. Cada nombre de la tabla corresponde a un PNG en `capturas/` dentro de la carpeta de salida.

| Inicio | Archivo | Mostrar |
|---|---|---|
| 00:09 | prioridad.png | Necesidad priorizada y cupo de Educación. |
| 00:15 | retiro.png | Retiro del aporte y rubro congelado. |
| 00:21 | rescate.png | Reasignación desde Reserva y transporte permitido. |
| 00:26 | precio.png | Botiquines y precio unitario. |
| 00:32 | referencia.png | Falta de referencia comparable y revisión. |
| 00:37 | trayectoria.png | Proveedor sin contratos previos reportados. |
| 00:42 | revision.png | Reserva con alerta y requisito de precalificación. |
| 00:48 | factura.png | Registro de factura. |
| 00:52 | coincidencia.png | Coincidencia del emisor, número y tipo. |
| 00:55 | simular.png | Simulación del bloqueo sin guardar cambios. |
| 00:57 | confirmar.png | Intento de registro bloqueado. |
| 01:00 | espina.png | Evento y verificación de la cadena. |
| 01:02 | entrega.png | Factura de kits y ausencia de recibido. |
| 01:08 | giro.png | Pago bloqueado. |
| 01:14 | aporte.png | Vista ciudadana con datos de SECOP II. |
| 01:16 | certificado.png | Solo con aporte real y sesión autorizada. Omitir si no hay respaldo. |
| 01:18 | atlas.png | Datos reales de SECOP, fuente y corte. |
| 01:20 | territorio.png | Sedes de entidades y fuente de la señal, con fecha si existe. |
| 01:22 | privacidad.png | Nombres publicados por SECOP II en el flujo. |

Conservar los nombres publicados por SECOP II. Excluir correos, identificadores privados y cifras ajenas a la instantánea. Conservar avisos de simulación. El mapa muestra la sede de quien contrata. La constancia documenta el aporte sin atribuirle un pago particular.

Antes de exportar, actualizar la copia de trabajo con la instantánea publicada de `apps/web/public/datos/sismo/`. Verificar la fecha de corte y los totales del Atlas contra la instantánea y las previas. El filtro textual puede incluir coincidencias incidentales. Ninguna señal implica una conclusión sobre un proveedor.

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

El comando crea `capturas/` dentro de la salida y muestra la carpeta única del corte. En ella quedan `locucion.txt`, el HTML autónomo en `escena/index.html` y un PNG por plano. Para inspeccionar un instante, abrir el HTML con `?t=49`. El mapa provisional lee la geometría del Atlas desde el árbol local o desde `origin/main`. Si ambas fuentes faltan, el plano muestra solo los totales. Geometría de Natural Earth y cabeceras de DIVIPOLA, DANE, adaptadas por el Atlas bajo [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/).

Guardar los PNG aprobados en `capturas/` con los nombres de la tabla. Ejecutar `bun run preparar` de nuevo, revisar las previas y confirmar el texto público de la hoja antes de pedir la voz.

- `bun run render` permite esquemas para el ensayo.
- `bun run render --final` exige las capturas indicadas en la tabla. Revisar a mano la procedencia y los datos visibles. El control automático solo comprueba presencia y decodificación.
- El render usa un trabajador y deja `anim.mp4` mudo con subtítulos integrados, cuadros extraídos por plano, `manifest.json` y `filmcraft.json`. Cada ejecución usa otra carpeta. Conservar estos archivos fuera de Git.

## Narración sintética opcional

Ejecutar desde `video/`. El corte sin voz funciona sin credencial. Para la versión narrada, definir `CORTE` con la carpeta que imprimió el render y `VOZ` con el identificador de la voz elegida.

La voz elegida es **Lumina – Neutral and Clear** (`x5IDPSl4ZUbhosMmVFTk`), voz profesional de la [biblioteca de ElevenLabs](https://elevenlabs.io/app/voice-library?voiceId=x5IDPSl4ZUbhosMmVFTk). La cuenta y el catálogo identifican español colombiano (`es`, `es-CO`, `colombian`), uso informativo y educativo y español verificado para Eleven v4. El equipo seleccionó una voz compartida por su titular sin entrenar ni clonar voces. Se usa con la suscripción Creator, bajo los [términos del servicio](https://elevenlabs.io/terms-of-use) y el [anexo de la biblioteca](https://elevenlabs.io/vla). La suscripción de pago permite uso comercial sujeto a esas condiciones.

El identificador `eleven_v4` proviene de [GET /v1/models](https://elevenlabs.io/docs/api-reference/models/list) y de la [tabla de modelos](https://elevenlabs.io/docs/overview/models). Se pide español, estabilidad y similitud. La API de modelos y el catálogo indican un máximo de 100.000 caracteres por solicitud. La [página de precios de la API](https://elevenlabs.io/pricing/api) indica 10.000 y una tarifa de USD 0,08 por cada 1.000 caracteres. Las frases del corte caben en ambos límites. Los créditos descontados dependen del plan. Se mantiene [MP3 a 44,1 kHz y 128 kb/s](https://elevenlabs.io/docs/api-reference/text-to-speech/convert) como formato intermedio. La caché distingue modelos, voces, textos y ajustes.

Con la credencial de ElevenLabs ya disponible en la sesión, ejecutar los comandos siguientes. El paso de voz solo lee `ELEVENLABS_API_KEY` del entorno. Mantenerla fuera del repositorio y de los argumentos.

```sh
bun run voz listar
bun run voz muestras "$CORTE" "$VOZ"
bun run voz exportar "$CORTE" "$VOZ"
```

- `muestras` acepta hasta tres identificadores separados por espacios. Genera los dos primeros subtítulos por voz junto al corte. El paso es opcional.
- `exportar` compara la hoja con los subtítulos integrados en la composición y envía solo el texto de cada frase, con la pronunciación ajustada en `pronunciacion.mjs`. No envía imágenes, datos del tablero ni archivos. Usa Eleven v4.
- Cada toma queda en `cache-voz/` dentro de la salida con una clave derivada de la voz, el texto, el modelo y sus parámetros. El registro local `consumo.jsonl` suma caracteres enviados, incluidas las muestras. Una toma reutilizada no se solicita de nuevo.
- Si falta la credencial, una toma no tiene sonido o se sale de su intervalo, la exportación se detiene. Si la frase es demasiado larga, acortarla en el archivo fuente `video/locucion.txt`, volver a renderizar y exportar sobre el nuevo corte. Conservar intacta la hoja generada en la carpeta de salida.
- La mezcla conserva los cuadros originales y usa solo voz, a velocidad natural. Normaliza en dos pasadas para web y exporta AAC. Revisar `con-voz.mp4`, `voz.json` y `filmcraft.json` en la subcarpeta de mezcla que imprime el comando. Escuchar en particular las siglas y el cierre.
- `bun run probar:voz` ejecuta las pruebas con un proveedor simulado y FFmpeg, sin consumir caracteres.
