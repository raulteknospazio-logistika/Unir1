# R31.6 — Agenda comercial y prospectos por sucursal
Base: R31.5. Sin nueva migración SQL; requiere las migraciones anteriores instaladas.
- Agenda única por identificador de contacto, agrupada según su pendiente más urgente. Conserva oportunidades independientes.
- Filtros de prioridad y tipo; próximos tres días; antigüedad expresada en días naturales (el umbral inicial de atención sigue siendo en minutos hábiles).
- Dirección: clic en sucursal o número de prospectos para abrir panel lateral del periodo seleccionado (día, mes o año). Seleccionar Día y fecha de hoy para ver altas de hoy. Incluye convertidos para conciliar con el indicador. Clic en nombre abre expediente.
- No cambia permisos, datos, ni reglas de asignación. Sin cambios R30 pendientes.
Validación: sintaxis JavaScript y ZIP. Pendiente prueba con Supabase y Vercel reales. Probar filtros, contactos con varias oportunidades, altas convertidas, y vista móvil.
