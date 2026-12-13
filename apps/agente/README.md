# Agente Control Vivo (Vercel eve)

Agente siempre activo de Control Vivo operando bajo el rol `service_agent`. No accede directamente a la base de datos: toda lectura ocurre por `GET /api/lecturas/*` y toda escritura por `POST /api/actions/:actionId` tras simulación previa y aprobación.

Consulta la arquitectura completa, variables de entorno, pruebas locales y pasos de despliegue en [`../../docs/agente.md`](../../docs/agente.md).
