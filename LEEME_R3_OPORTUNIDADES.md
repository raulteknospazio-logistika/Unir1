# R3 — Corrección de nueva oportunidad

Basado en R2. No modifica API de usuarios, SQL ni credenciales. Dirección activa puede elegir su propio perfil como responsable en cualquiera de las sucursales autorizadas; los vendedores permanecen restringidos a su sucursal y cuenta. La ventana no redirige al alta de vendedores. La selección se actualiza al cambiar sucursal. Se mantiene el requisito de cliente existente y la creación de tarea de seguimiento.

Probar con un cliente real autorizado en un despliegue de prueba: abrir los tres procesos, cambiar sucursal, elegir Dirección o vendedor activo y guardar. Si Supabase rechaza el responsable por RLS o restricciones, no desactivar las políticas: revisar el error exacto y las reglas existentes. Las variables de entorno de producción no se copian automáticamente a Preview; usar un entorno de prueba autorizado.
