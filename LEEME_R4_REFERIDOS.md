# R4 — Referidos
Base: ZIP R3. Conserva autenticación, vendedores y oportunidades.
1. En Supabase, proyecto CRM, SQL Editor, ejecutar CRM_R4_Referidos.sql. Requiere que crm_clients.id sea UUID (verificar en Table Editor); si no lo es, no ejecutar hasta adaptar el tipo. No modifica RLS ni elimina registros.
2. Desplegar ZIP R4 en Vercel; conservar variables actuales. Si se usa Preview, configurar sus variables de forma segura.
3. Probar alta de prospecto y cliente con origen Referido: seleccionar cliente o introducir nombre manual; convertir prospecto; comprobar Referidos en la ficha de quien recomendó; probar edición y cambio de origen. Verificar permisos de cada rol y que la creación de oportunidades sigue funcionando.
Los nombres manuales no se asocian automáticamente a una cuenta; para vincularlos, editar el cliente y seleccionar el referente existente. Los listados respetan datos visibles por RLS y límite actual de 1000 registros por tabla. No se ha probado contra la base real ni se ha ejecutado la migración.
