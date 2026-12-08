# R31.15 · Alta unificada de contactos
- Prospectos y Clientes: un único botón principal Nuevo prospecto, que abre búsqueda global obligatoria.
- Coincidencia: muestra ficha existente; sin coincidencias: abre alta precargada. Si falla la búsqueda, no abre alta.
- Compra previa pagada: acceso secundario dentro del alta posterior a búsqueda.
- Compartidos y avisos permanecen como enlaces secundarios.
- Conserva la segunda comprobación antes de guardar. No requiere SQL nuevo. La reparación integral R31.14 es independiente y debe aplicarse si aún está pendiente.
- Validar desde Dirección, Gerencia y Vendedor: coincidencias, ausencia de coincidencias, error de RPC y compra previa.
