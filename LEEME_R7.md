# R7 — Expediente editable
Basado en R6. No requiere SQL nuevo si R6 ya fue aplicado.
El porcentaje conserva los 10 campos principales de R6; los demás se muestran como opcionales. Completar datos parciales no borra campos existentes. El guardado utiliza los permisos y validaciones de Supabase existentes. El referente pendiente se puede completar seleccionando Referido y su referente.
Probar en una vista previa con entorno autorizado: guardar un correo, verificar porcentaje, cerrar y reabrir, probar un duplicado y un perfil sin permiso. No se modifica autenticación ni API.
