# Registro de sesiones

Registros breves. Lo más reciente va abajo.

---

## 2026-12-12 · Sesión previa reconstruida a partir de la memoria local

- **Qué se hizo:**
  - Se instaló el agente de sincronización (v1 y luego v2).
  - Se conectó Croma.
  - La [investigación externa](../docs/investigacion/patrones-gasto-sismo.md) reunió 1.252 contratos de SECOP I y II sin fecha de corte registrada. El [Atlas](../apps/web/public/datos/sismo/meta.json) usa otro filtro y solo contratos de SECOP II. Al 12 de diciembre de 2026 sumaba 979 contratos por COP 237.978.857.557. La investigación reportó unos $307.600 millones con adiciones y un 75 % del valor por urgencia manifiesta. Su consulta no se puede reproducir desde este repositorio.
  - Se escribieron los análisis de hallazgos y el análisis legal, fuera del repo.
- **Qué se decidió:** el agente v2 no toca `main` (E-04).
- **Qué problemas aparecieron:** la v1 subía a `main`. La mayoría de los anexos del SECOP no se pueden leer (E-05).
- **Estado resultante:** el material de investigación está en `Desktop\Hackaton`.

## 2026-12-12 19:20 COT · Memoria persistente

- **Qué se hizo:**
  - Se compiló el compendio de necesidades de reconstrucción (EDANPRI y PAE de la UNGRD).
  - Se hicieron dos gráficos de torta: financiación y necesidades por línea.
  - Se creó `MEMORY/` con el contexto migrado.
- **Qué se decidió:** D-06 (la investigación con nombres reales se queda fuera del repo) y D-07 (`MEMORY/` por PR desde `docs/memoria`).
- **Qué problemas aparecieron:** el sandbox no llega a GitHub (E-01), el sandbox ve diferencias de CRLF (E-02) y el agente de sincronización parece detenido (E-03).
- **Qué se solucionó:** commit local limpio solo con `MEMORY/`, en la rama `docs/memoria`.
- **Estado resultante:** el commit está listo en el clone local. Falta el push, que hace el agente o el equipo.
- **Próximo paso:** reiniciar el agente o hacer `git push -u origin docs/memoria`, abrir el PR y pedir al orquestador lo de P-06.
