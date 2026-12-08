# R12 — Prospectos hasta primera venta pagada
Base: R11. Instalar SQL R12 en Supabase después de respaldo y de R9, luego desplegar ZIP de prueba. No volver a ejecutar migraciones antiguas después de R12 (podrían reactivar la conversión anterior). No cambiar variables de entorno. R12 utiliza funciones SQL con autorización explícita de perfil activo, rol, sucursal y responsable; mantiene RLS. No se integra automáticamente con Microsip. El vendedor confirma manualmente el pago y folio.

Pruebas requeridas con base de prueba antes de producción:
1. Dirección crea oportunidad desde un prospecto de Cuajimalpa asignado a Dirección: sigue activo, no hay nuevo cliente, aparece la oportunidad y tarea.
2. Crear segunda oportunidad del mismo prospecto; registrar seguimiento, retroceder, editar; comprobar permisos de vendedor de otra sucursal.
3. Cerrar una oportunidad perdida: prospecto sigue activo. Cerrar otra ganada con pago y folio: se crea un único cliente, se archiva el prospecto y se vinculan oportunidades/tareas.
4. Revisar clientes convertidos por versiones anteriores: el SELECT final del SQL lista candidatos sin venta ganada registrada. Verificar en Microsip; no reclasificar automáticamente. No eliminar fichas ni sus relaciones.
5. Comprobar oportunidad y cierre de clientes existentes, y alta manual solo de clientes con compra previa.

Verificación local: sintaxis JS y ZIP. No se ha ejecutado la migración ni comprobado el esquema/políticas reales. Restricciones adicionales o políticas restrictivas existentes podrían requerir ajustes. La consulta de registros mantiene el límite previo de 1000. El cierre requiere segmento comercial y confirmación manual, no verifica cobro real. El alta manual de un cliente histórico pide confirmación en pantalla, no valida Microsip. 
