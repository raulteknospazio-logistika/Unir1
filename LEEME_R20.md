# R20 — Notificaciones internas
Requiere R17.2, R18 y R19 instaladas. Respaldar Supabase, ejecutar CRM_R20_Notificaciones.sql completo y publicar ZIP. No repetir migraciones anteriores. Mantener variables de entorno.
- Campana, avisos recibidos con lectura individual, resumen, expediente y fechas comunicadas en Tareas. Actualización al entrar, volver a pestaña y cada 30 segundos mientras está visible. Sin correo, WhatsApp, push ni creación automática de tareas.
- Los avisos históricos también se muestran. El responsable original, responsables de oportunidades abiertas de origen, gerencia autorizada y Dirección reciben los avisos conforme al evento. Remitente no recibe aviso propio. Los datos adicionales solo existen en eventos nuevos.
- Marcar leído no resuelve transferencia ni altera asignaciones. El botón expediente respeta el acceso existente, si no hay acceso solo muestra el aviso.
- Validar con Emma y responsable en sesiones distintas: atención, campana, lectura individual, expediente, fecha, permisos. Comprobar también nueva oportunidad, transferencia y regresiones R19.
