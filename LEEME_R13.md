# R13 — Expediente 360° y embudo operativo

Base: R12, con SQL histórico R12.1 corregido (smallint). No volver a ejecutar SQL históricos si ya están instalados.

1. Respaldar Supabase. Verificar que R12.1 esté instalado.
2. Ejecutar únicamente CRM_R13_Expediente.sql en SQL Editor. Crea una tabla de actividades generales con RLS y permisos de inserción/lectura limitados; no borra registros.
3. Desplegar el ZIP completo en Vercel. Mantener configuración y variables existentes. Preview necesita variables autorizadas para ese entorno; preferir una base de prueba separada.
4. Verificar con Dirección y vendedor: expediente desde prospectos/clientes, contacto general, nota, próxima fecha, permisos por canal, acciones del tablero, filtros, oportunidad desde prospecto sin conversión y cierre pagado con folio.

Las actividades generales son un historial independiente; la agenda muestra la última próxima acción por contacto, no una tarea independiente con estado de cierre. Para tareas vinculadas a oportunidades se conserva el RPC R6 y su calendario. Las preferencias de promociones son registros informativos; no se implementan envíos. El historial de compras muestra importes estimados de oportunidades ganadas, no ventas contables. La conversión del tablero es ganadas/(ganadas+perdidas) de los registros visibles, no un embudo histórico por etapas. Se mantiene el límite de 1000 registros por consulta.

Pendiente: recurrencias, recordatorios en segundo plano, bitácora de etapa, tiempo exacto en etapa, intentos sin respuesta, filtros históricos por fechas, integración Microsip y pruebas reales con Supabase. Los datos del contacto se editan con los formularios existentes.

Verificado: sintaxis JS de app y API, integridad ZIP. No fue posible instalar dependencias Vite desde la caché local; compilación completa pendiente. SQL no ejecutado en la base real. No se ha desplegado.
