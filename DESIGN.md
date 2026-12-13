# Control Vivo

La interfaz de gasto de emergencia usa los temas de Croma según la preferencia del sistema, con el tema claro por defecto. El atributo `data-theme` en la raíz permite fijar `light` o `dark`. La Vista ciudadana y la Mesa de Control comparten Geist Sans y Geist Mono del layout raíz, el vocabulario de la ontología y los tokens de [apps/web/app/globals.css](apps/web/app/globals.css). Los nombres de utilidad de Tailwind traducen esos tokens al dominio. El Atlas se integra en ambas navegaciones. Sus lienzos y mapas leen las mismas variables que los textos.

## Estructura

Un riel arquitectónico centrado de hasta 1240 px delimita el contenido con dos líneas verticales de 1 px en `--croma-lp-line`. Las bandas horizontales se cruzan con el riel y se registran con puntos de 3 px. Reservar 48 a 64 px entre secciones principales, 12 a 16 px entre grupos y 6 a 8 px entre elementos próximos. Limitar las cabeceras de lectura a 640–736 px. En vistas con detalle, la información principal ocupa aproximadamente el 65 % y el inspector el 35 %. En pantallas estrechas se leen en ese orden, en una columna. El flujo cambia de horizontal a vertical.

Hay cuatro formas de agrupar información.

1. **Banda.** Una sección transparente entre líneas de 1 px, con marcas de registro en las intersecciones. Ordena los totales, la secuencia de eventos y el lienzo.
2. **Ficha tonal.** Fondo de `--croma-bg-raised` al 50 % sobre el papel, radio de 14 px y relleno de 14–16 px. Sin borde ni sombra. Sirve para elementos repetidos. En listas densas bastan separadores finos.
3. **Hoja elevada.** Una por región. Fondo de panel `--croma-panel`, radio de 16 px, relleno de 16–20 px, línea fina y `--croma-ring-sm`. Los paneles de detalle que ocupan una columna y el indicador de total en el flujo usan esta hoja. Evitar hojas anidadas.
4. **Superficie flotante.** Solo para enfocar la atención sobre una visualización. Aplicar las reglas de Liquid glass.

Los radios siguen la escala de 4 px para marcas, 8 px para campos interiores, 14 px para fichas, 16 px para hojas, 22–26 px para vidrio y 9999 px para píldoras.

## Liquid glass

Se permite exclusivamente en el inspector flotante de selección, la lente de un indicador principal y la leyenda o los controles flotantes sobre un lienzo. Usar refracción en el borde o desenfoque de fondo de 20 px con saturación del 185 %, un reflejo superior nítido de 1 px y radios concéntricos entre 22 y 26 px. La capa de lectura conserva contraste AA sobre los datos. Sin soporte de filtros o con `prefers-reduced-transparency: reduce`, usar un fondo sólido del panel, borde de 1 px y ningún filtro.

Quedan prohibidos el vidrio en fichas de listas, el vidrio sobre vidrio, las esferas de luz, los bordes de neón y las cintas de acento a la izquierda.

## Lectura y color

Geist Sans para títulos, controles, texto y cifras. El contrato de Croma propone Victor Mono. Control Vivo conserva Geist Mono para fechas, identificadores y códigos porque el layout raíz ya carga esta familia y así todas las vistas comparten las mismas métricas sin descargar otra fuente. Usar cifras tabulares, con separación de −0,02 em, y el formateador de pesos de la aplicación. Las cifras proceden de las lecturas o de cálculos enteros sobre ellas. Identificar el corte y la fuente de los datos públicos y marcar el espacio de demostración.

| Uso | Tamaño | Interlínea | Peso | Espaciado |
| --- | --- | --- | --- | --- |
| Título principal | 48–72 px en escritorio | 1,02 | 700 | −0,035 em |
| Título de sección | 28–40 px | 1,08 | 600 | −0,025 em |
| Encabezado de grupo | 15 px | 1,5 | 600 | −0,025 em |
| Lectura | 15–17 px | 1,6 | 400 | normal |
| Cifra | 13–28 px | 1,15 | 600–700 | −0,02 em |
| Metadatos | 11–12 px | 1,45 | 400–500 | normal |

Regla cromática 95/5. El 95 % es papel cálido, tinta casi negra, grises y líneas neutras. Reservar el 5 % para señales puntuales. Usar puntos de 6 px junto a texto o glifos. Verde indica pago o verificación, ámbar indica revisión, rojo indica bloqueo y el índigo identifica al agente. Las señales de registros públicos orientan la revisión humana. Una alerta de la plataforma se distingue siempre de una decisión observada en SECOP II.

## Controles y movimiento

Las acciones principales son píldoras de 40 px de alto, 20 px de relleno lateral y texto de 14 px con peso 600. Las compactas usan 32 px, 14 px y texto de 13 px con peso 500. Las pestañas de 32 px usan texto de 12 px, separación de 4 px e inversión de tinta y fondo para la selección. Conservar foco visible, navegación por teclado y etiquetas completas en los selectores.

La presión reduce la escala a 0,97. La transición de selección dura hasta 280 ms, interrumpible, con rebote máximo de 0,12. Las hojas se asientan con amortiguación crítica. Las partículas explican pagos o cambios de estado. Los importes y topes se animan solo si cambian. Evitar animación decorativa continua. Con `prefers-reduced-motion: reduce` o la pausa manual, detener partículas, reproducción automática y transiciones, presentar los valores finales y mantener el recorrido manual. La preferencia de transparencia se respeta de forma independiente.
