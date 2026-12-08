# R8 — Calidad de expedientes y alta de prospectos
Base: R7. No requiere SQL nuevo si R6 está aplicada. Mantener variables de entorno.
- Dirección puede abrir Nuevo prospecto sin vendedores y asignarse a sí misma o seleccionar un vendedor activo de la sucursal. Cambiar sucursal actualiza responsables. Supabase mantiene sus políticas existentes; probar la inserción real.
- Resumen de Dirección: promedio de los mismos diez campos del expediente, por sucursal de origen y por vendedor que registró al cliente (created_by). No representa al responsable comercial actual. Sin datos se muestra —. Cada cliente cuenta una sola vez. Se respeta el filtro de sucursal. Hasta 1000 clientes cargados por la consulta existente.
- Probar en Preview (configurar variables necesarias en ese entorno, sin exponer secretos), antes de producción. Validar roles, alta en cada sucursal, porcentaje tras completar un expediente y errores de RLS. No ejecutar migraciones anteriores nuevamente si ya se aplicaron.
