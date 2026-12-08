# Corrección edición de vendedores — revisión 2

Base: ZIP anterior de edición/importación (CRM v1.1). No incluye mejoras de v1.2/v1.3 no presentes en ese ZIP.
En Usuarios y vendedores aparece un botón superior «Editar vendedor» y otro en la primera columna de cada vendedor. «Actualizar lista» consulta el directorio mediante /api/users, con autorización de Director activo en servidor. Se conserva el alta y la importación.
No ejecutar SQL. Conservar variables actuales de Vercel. No cambiar credenciales ni exponer llaves. Desplegar primero en un entorno de prueba con variables autorizadas y preferentemente una base de pruebas. Verificar que aparezca «Edición de vendedores · revisión 2», cargar la lista, abrir un vendedor de prueba, guardar nombre/teléfono y volver a cargar. Probar cambio de correo y sucursal por separado, y comprobar que no se modifican clientes ni oportunidades. Comprobar que otro rol recibe 403 de la API. No publicar hasta verificar. Si falla, conservar el despliegue anterior.
Validación local: sintaxis JS e integridad ZIP; sin prueba de conexión real a Supabase ni compilación completa.
