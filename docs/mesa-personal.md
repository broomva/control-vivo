# Mesa personal · mapa y contrato de producto

La unidad de continuidad es la persona autenticada en una entidad y un rol. La sesión, el proceso y el entorno de cálculo se pueden destruir. Una persona puede preguntar «¿qué tienes pendiente?», corregir lo aprendido y recuperar un informe desde otra sesión.

| Capacidad | Decisión de la persona o del asistente | Garantía verificable |
|---|---|---|
| Perfil | La persona elige asistencia reactiva, seguimiento delegado o iniciativa con aprendizaje | Solo un comando directo cambia autoridad. Desactivar detiene el trabajo futuro. |
| Taller | El asistente escribe informes, datos, scripts y recetas reutilizables y los ejecuta con Bash aislado | Archivos privados por entidad, rol y principal. Sin red, credenciales ni rutas del anfitrión. Límites de tamaño y cálculo. |
| Memoria | Eve recuerda hechos explícitos. La reflexión consolida patrones de uso y propone rutinas | Evidencia acotada y reversible. Una inferencia nunca autoriza envíos, cambios de perfil o movimientos de dinero. |
| Compromisos | La persona pide un seguimiento o el asistente decide volver a mirar dentro de su mandato | Propósito, tema, próxima oportunidad, caducidad, límite de usos y cancelación visibles. |
| Reanudación | Un cambio material o vencimiento permite retomar trabajo y guardar resultados | Sin trabajo elegible no se inicia modelo ni shell. Cada entrega se decide aparte y puede ser silenciosa. |
| Operación | La plataforma limita consumo y registra resultados | Sin contenido privado en telemetría. Concurrencia y reintentos no duplican entregas. |

## Dependencias y límites

La identidad emitida por WhatsApp en permisos-sesion.ts determina el espacio. Las herramientas de Eve reciben capacidades acotadas. El almacén privado conserva versiones con escritura condicional. Los documentos y las salidas de programas son datos sin autoridad. El kernel sigue siendo la única vía para cambios financieros. La ronda institucional puede transportar eventos o detectar vencimientos, pero no asigna rutinas personales. El contexto de una ronda no hereda la memoria de una persona. Los avisos conservan filtros de rol, deduplicación, ventana, consentimiento y cuota.

## Pruebas de aceptación

1. Dos personas en la misma entidad crean archivos homónimos, reinician sesión y recuperan solo los propios. Un cambio de rol aísla los archivos anteriores.
2. Crear y ejecutar un script que produce un informe, recuperarlo y comprobar que el entorno no puede ver secretos del proceso. Rechazar rutas inseguras y exceso de recursos.
3. Repetir consultas en turnos distintos, observar una sugerencia, descartarla y olvidar el patrón. Ninguna sugerencia activa entregas por sí sola.
4. Crear, inspeccionar, aplazar y cancelar un compromiso. En ausencia de cambios, guardar silencio. Ante evidencia pertinente, producir un resultado una sola vez. Probar concurrencia, caducidad, revocación y presupuesto agotado.
5. Validar el catálogo de Eve, tipos, pruebas del repositorio y una conversación de prueba sin contactar a destinatarios reales.

## Uso y operación

La entrada es WhatsApp individual de funcionarios registrados. La misma cuenta en otra entidad o con otro rol no comparte archivos. El estado personal se guarda en Blob privado con lectura de origen y escritura condicional por versión. El almacén acepta la conexión de memoria de Eve o la conexión Blob general. Una escritura concurrente puede requerir reintento. Un error de lectura no habilita permisos.

| Entrada | Efecto |
|---|---|
| `/mesa estado` | Consultar modo, sugerencias y temas descartados. |
| `/mesa reactivo` | Modo inicial. Al volver se eliminan compromisos y observaciones. Conserva los archivos y la memoria explícita. |
| `/mesa delegado` | Permitir seguimientos encargados, sin aprendizaje de consultas. |
| `/mesa iniciativa` | Aprender patrones y permitir investigación acotada sobre compromisos activos. |
| `/mesa descartar entrega` o `/mesa olvidar` | Descartar una sugerencia temática o borrar todos los patrones y descartes. |
| «Guarde una receta en resumen.sh, ejecútela y conserve el informe» | La herramienta taller usa Bash virtual dentro del proceso. Se conservan hasta 24 archivos de texto, 16 KiB por archivo y 64 KiB en total. No se instalan paquetes ni se ejecutan binarios del sistema. |
| «Avíseme de nuevas facturas duplicadas esta semana» | El asistente crea un seguimiento de factura. El filtro determinista cubre el tema completo y opcionalmente una referencia exacta. Para exigir solo un código, confirme que la herramienta pueda representarlo antes de prometerlo. |
| «Liste mis compromisos» | Muestra estado y última revisión. Se puede aplazar o cancelar cada uno. |

El aprendizaje usa hasta 32 observaciones de temas en treinta días. Tras tres consultas distintas puede sugerir una rutina. No archiva texto crudo en este perfil. El historial de Eve y la memoria explícita conservan sus políticas propias.

El agente dispone de doce compromisos por perfil, hasta treinta revisiones por compromiso y un horizonte de noventa días. Los intervalos recurrentes tienen un mínimo de una hora. Cada revisión considera señales materiales abiertas que aparecieron después del inicio o de la revisión previa. Las fechas indican el primer momento elegible, sin garantía de ejecución al minuto.

Al configurar `CONTROL_VIVO_MESA_URL` en la web con el origen HTTPS del agente, una acción confirmada con alertas activa una señal firmada de un minuto, sin datos de la acción. Se excluyen simulaciones, reintentos y acciones del propio agente. Eve relee el estado autorizado. La ronda de control existente recupera eventos omitidos y fechas vencidas incluso sin nota nueva. Una lectura truncada no avanza los seguimientos.

El límite `CONTROL_VIVO_INICIATIVA_TURNOS_DIA` de uno a diez habilita investigación de fondo por perfil en modo iniciativa. Vacío o cero conserva solo la comprobación determinista. Se reserva antes de invocar Anthropic, con hasta cuatro pasos de 1024 tokens de salida cada uno, sin reintentos de proveedor. La reserva incluye revisiones simultáneas en un turno. Una falla después de la reserva conserva el intento consumido para evitar duplicados. El trabajador puede crear archivos, ejecutar recetas y ajustar la próxima fecha dentro del mandato. No puede eliminar archivos, iniciar otro mandato ni enviar directamente. Los registros de consumo indican tokens y costo desconocido si falta tarifa. Estos límites de turnos no equivalen a un techo monetario.

El envío requiere además `CONTROL_VIVO_AVISOS_PROACTIVOS=1`, destinatarios autorizados, ventana de atención vigente, cuota y guarda de salida. Una coincidencia guardada no acredita entrega. El registro `agente.iniciativa.no_disponible` señala un fallo de almacenamiento o investigación. Para detener inferencia establezca el límite en cero y para detener envíos desactive el indicador de avisos.

## Reproducción

En apps/agente ejecute `bun test tests/mesa-personal.test.ts tests/taller.test.ts tests/compromisos.test.ts tests/reflexion.test.ts`. El ensayo usa el adaptador de Anthropic con transporte simulado y un almacén con versiones en memoria. Las pruebas del canal ejercitan la firma, las preferencias y la guarda de salida con Blob y Kapso simulados. La suite completa usa PostgreSQL local para el kernel.
