# R9 — Registro progresivo y reparación de esquema
Base R8.
1. Respalda Supabase. Ejecuta CRM_R9_Reparacion.sql completo en el proyecto CRM. Reaplica de forma aditiva las columnas y funciones R5/R6 en una transacción, restaura validaciones y recarga la caché de PostgREST. Permite segmento nulo en prospectos para captura inicial. Si falla, la transacción se revierte; comparte el error sin credenciales.
2. Prueba el ZIP en Vercel Preview con variables de entorno configuradas allí, sin exponer secretos. No sustituir producción hasta comprobar alta, edición, conversión, permisos y deduplicación.
3. Nuevo prospecto: nombre, teléfono, sucursal, origen y responsable (preselección si procede); tratamiento, notas y datos opcionales desplegables. RFC se captura al editar, no en alta rápida.
4. Editar / completar desde el listado de prospectos no convertidos. Clasificar antes de convertir a cliente.
5. Cumpleaños: seleccionar mes y día sin año, persistencia DD-MM en los campos existentes de prospectos, clientes y expediente. Febrero admite 29.
6. Se conserva R8 y los archivos previos; no se añade automatización SLA de prospectos ni alertas en segundo plano. No se modifican permisos RLS; si Supabase rechaza la asignación a Dirección, revisar políticas reales por separado.
7. No se ha ejecutado la migración ni probado contra Supabase real.
