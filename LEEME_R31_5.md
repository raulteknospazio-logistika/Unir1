# R31.5 · Detalle y evidencias de seguimiento
Base: ZIP R31.4. Ejecutar primero CRM_R31_5_Detalle_Evidencias.sql en Supabase, después publicar este ZIP en Vercel. No repetir migraciones anteriores ni modificar variables de entorno.

- El expediente de oportunidad muestra descripción editable, estado en español, importe y próximo seguimiento en una ficha compacta. Oportunidades anteriores sin descripción se muestran como pendientes; no se inventa información. Los formularios normales de alta/edición requieren detalle; las altas por directorio multisucursal conservan su flujo anterior.
- En Registrar contacto, pega imágenes del portapapeles con Ctrl+V en el diálogo o elige archivos. Hasta 5 JPG/PNG/WebP/PDF, 10 MB cada uno. Vista previa y retiro antes de subir. El historial de contacto y oportunidad ofrece descarga por registro. La base registra al autor efectivo de los nuevos seguimientos.
- Los archivos se suben primero a la biblioteca privada R25; las referencias y el seguimiento se guardan juntos. Una carga interrumpida/cancelada puede dejar archivos privados sin referencia, que requieren limpieza administrativa. No se habilita eliminación general de archivos. Los archivos ya enviados se conservan en los reintentos del mismo diálogo.
- Se mantienen reglas RLS existentes y el acceso a archivos de R26; coordinador sin permiso de almacenamiento no obtiene acceso adicional.

## Pruebas necesarias en entorno real
1. Respaldar base y ejecutar SQL; confirmar que no hay errores.
2. Abrir oportunidad existente, editar detalle y recargar.
3. Crear oportunidad de cliente y de prospecto, revisar detalle.
4. Registrar contacto con captura Ctrl+V y PDF; confirmar historial, descarga y próxima tarea.
5. Probar como gerente, vendedor asignado y vendedor de otra sucursal.
6. Validar R29.2, agenda, indicadores y cierre pagado sin regresiones.

Validación local: sintaxis JS, contenido ZIP. No se ejecutó la migración ni se probó con Supabase/Vercel de producción.
