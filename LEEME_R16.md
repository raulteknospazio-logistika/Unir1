# R16 — Cambio de contraseñas desde Dirección General
Base: ZIP R15. En Administración de usuarios, pulsa Cambiar contraseña junto al colaborador, escribe y confirma la nueva contraseña (mínimo 12 caracteres, máximo 72 bytes), confirma la operación y guarda. Prueba la cuenta en una ventana de incógnito.

La API /api/users valida la sesión y el rol director activo en la base de datos antes de ejecutar auth.admin.updateUserById. No permite cambiar contraseñas de directores por esta vía. No cambia el UUID, correo, rol, sucursal ni registros comerciales. No requiere SQL nuevo; conserva SUPABASE_SERVICE_ROLE_KEY solo en servidor y las variables anteriores. No guarda ni devuelve la contraseña en el CRM. No fuerza un cambio al siguiente acceso ni implementa revocación explícita de todas las sesiones.

Desplegar primero en prueba. No eliminar a Emma. Si aún falla el acceso, revisar el error exacto de autenticación o permisos; cambiar contraseña no corrige otros problemas de acceso. Los cambios de roles, alta de gerentes y demás mejoras propuestas quedan pendientes.
