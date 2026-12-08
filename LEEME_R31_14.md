# R31.14 — Captación de prospectos
Base R31.13. Ejecutar primero CRM_R31_14_Prospectos.sql y publicar después en Vercel. No reinstalar migraciones anteriores.
- Tratamientos en mayúsculas, nombre con mínimo dos palabras y aviso orientativo de apellidos. Los nombres compuestos no permiten identificar apellidos con certeza.
- Teléfono exactamente 10 dígitos para altas y edición en formulario de prospectos. Los registros históricos no se modifican en masa.
- Estado opcional, catálogo de entidades mexicanas incluyendo Estado de México.
- Expo/evento requiere nombre del evento. Productos y servicios de selección múltiple opcional. Se guardan como arreglos y se muestran en expediente; al convertir a cliente se acumulan los intereses.
- Dirección solo seleccionable por Dirección en altas de prospectos; se mantiene la regla existente en interfaz y se refuerza con trigger para nuevas asignaciones de prospectos.
- Pruebas pendientes en Supabase/Vercel: alta como gerente y vendedor, edición, conversión, registro de expo, teléfonos inválidos y nombre de una palabra. No corrige RPC R31.5 ausente.
