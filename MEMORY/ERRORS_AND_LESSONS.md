# Errores y aprendizajes

Los errores resueltos no se borran. Antes de repetir una estrategia, revisa aquí que no haya fallado ya.

---

## E-01 · La sesión de Claude (Cowork) no llega a GitHub

- **Problema:** desde el sandbox, `git fetch`, `git push` y `ls-remote` fallan con "HTTP 403 from proxy after CONNECT". `web_fetch` a github.com también está bloqueado.
- **Causa:** la lista de destinos permitidos del sandbox está vacía.
- **Solución:** Claude puede hacer commits locales en el clone, pero el push lo hace el agente de Windows o Carlos Parra a mano.
- **Evitar:** no prometer "ya está en GitHub" si el push lo hizo el sandbox. Verifícalo en `sync-agent.log` o en GitHub.
- **Estado:** vigente.

## E-02 · El sandbox ve todo el repo modificado (CRLF)

- **Problema:** con Git de Linux sobre la carpeta de Windows, `git status` muestra unos 70 archivos modificados. Son solo finales de línea: `git diff --ignore-cr-at-eol` queda vacío.
- **Causa:** el clone de Windows usa CRLF en disco y el Git del sandbox no aplica `autocrlf`.
- **Solución:** desde el sandbox, nunca usar `git add -A`. Agregar solo rutas explícitas con `git -c core.autocrlf=true add <rutas>`.
- **Evitar:** un commit desde el sandbox que reescriba archivos ajenos.
- **Estado:** vigente.

## E-03 · El agente de sincronización parece detenido desde las 15:10

- **Problema:** `sync-agent.log` termina a las 15:06 y `FETCH_HEAD` es de las 15:10. Tampoco hay ninguna línea "Agente iniciado (v2)".
- **Causa:** desconocida. Puede que la tarea "ControlVivoSync" no se haya reiniciado tras actualizar a la v2, o que el equipo se suspendiera.
- **Solución propuesta:** ejecutar `control-vivo-sync\reiniciar-agente.ps1` y comprobar que el log diga "(v2)".
- **Evitar:** dar por hecho que el agente está corriendo. Antes de afirmarlo, mira la última línea del log.
- **Resolución (2026-12-12 19:44):** se ejecutó `reiniciar-agente.ps1` y el log dice "Agente iniciado (v2)". La causa del bloqueo fue que el primer push del agente, que corre oculto, quedó esperando el inicio de sesión de GitHub, y la cuenta `carlosfelipeparrarojas-dev` aún no era colaboradora (error 403). Se hizo un `git push` manual, se aceptó la invitación al repositorio y se reinició el agente. También se corrigió la codificación UTF-8 de `actualizaciones.md`.
- **Lección:** el primer push de una cuenta nueva hay que hacerlo a mano en una terminal visible.
- **Estado:** resuelto.

## E-04 · El agente v1 llegó a subir a `main`

- **Problema:** la primera versión del agente hacía push a `main`, contra la regla D-01.
- **Solución:** la v2 nunca hace commit ni push en `main`. En `main` solo hace fast-forward.
- **Evitar:** cualquier automatización que escriba en `main`.
- **Estado:** resuelto. El aprendizaje se conserva.

## E-05 · Los anexos de precios del SECOP casi nunca se pueden leer

- **Problema:** la mayoría de los anexos de precios del SECOP vienen escaneados o comprimidos.
- **Consecuencia:** comparar precios unitarios a partir de los documentos del SECOP rinde poco.
- **Evitar:** prometer detección de sobreprecio basada en anexos del SECOP. Por eso tiene sentido la tabla literal curada de `lane/precios`.
- **Estado:** vigente (limitación de la fuente).

## E-06 · El Fondo Milagro y el NIT compartido

- **Problema:** el NIT 830054060 pertenece al "PA Fondo Milagro" y también al "PA Fondo para la Vida y la Biodiversidad".
- **Solución:** filtrar por descripción. Para los procesos del Fondo, usar `secop_processes_search`, no la búsqueda de contratos.
- **Evitar:** contar un proveedor o una entidad solo por NIT cuando es un patrimonio autónomo de fiduciaria.
- **Estado:** vigente.
