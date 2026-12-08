# TeknoSpazio CRM R23 — Productividad
1. Respaldar Supabase y ejecutar CRM_R23_Productividad.sql completo en SQL Editor. Verificar los tres triggers del resultado.
2. Publicar el ZIP en el mismo proyecto Vercel, conservando variables de entorno. Actualizar con Ctrl+F5.
3. Probar un prospecto nuevo: se crea agenda inicial R13 para hoy. Probar una oportunidad nueva: se conserva la tarea R6. Mover a Cotizado en Microsip o Propuesta: si la fecha estaba vencida o era hoy, se programa mañana. Registrar contacto, revisar la nueva tarea y confirmar cierre pagado o pérdida solo en registros de prueba.
4. Revisar Resumen desde vendedor, gerente y Dirección. Las alertas de 3 y 7 días se calculan en pantalla a partir de fechas visibles; no son notificaciones push ni correos. Los prospectos previos sin agenda se muestran como sin fecha, sin modificación automática. No se modifica RLS.
5. Saludo en horario de Ciudad de México: antes de 12 días, de 12 a 18:59 tardes, desde 19 noches. Se actualiza cada 30 segundos con CRM visible.
6. Validación local: sintaxis JS y ZIP; compilación Vercel, migración y pruebas reales pendientes. No ejecutar migraciones anteriores nuevamente.
