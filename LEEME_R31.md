# R31 — Alertas comerciales (entrega parcial)
Base: ZIP R29.1 aportado por usuario. Mantener R29.2 ya aplicada; no volver a ejecutar migraciones anteriores.
1. Respaldar Supabase y probar en entorno de pruebas. Ejecutar únicamente CRM_R31_Automatizaciones.sql.
2. Publicar este ZIP en Vercel. No cambiar variables de entorno.
3. Probar alertas por rol y cierre pagado de prueba. El panel calcula alertas sobre datos visibles, no entrega avisos externos ni ejecuta cron. Actualizar datos para incorporar cambios de otros usuarios. La tarea de posventa se crea por trigger en nuevos cierres pagados, no retroactiva.
4. Fechas de etapa previas a R31 quedan nulas. Horario lunes-viernes 8-18 y sábado 8-14, sin feriados ni pausa de comida. El historial R13 cargado tiene límite de 1000 actividades; las alertas iniciales pueden requerir revisión manual.
Pendientes: R30 (identificador alternativo y fusión), escalamiento persistente, tarea automática específica de cotización a 24 horas (se conserva R23/R6), notificaciones externas, validación SQL y compilación en producción.
