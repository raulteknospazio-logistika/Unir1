# R26 — Expedientes comerciales y técnicos

Base R25. Respaldar la base; ejecutar CRM_R26_Expedientes.sql completo en Supabase; confirmar tabla crm_r26_entries y función crm_r26_access(uuid). Publicar ZIP en Vercel conservando variables. No ejecutar migraciones previas.

- Clientes y prospectos: pestaña Historial; integra actividades generales, contactos de tareas, creación de oportunidades, avisos multisucursal visibles y nuevos eventos de proyecto.
- Oportunidades: clic en título del proyecto abre expediente; clic en cliente conserva expediente del contacto.
- Documentos privados por oportunidad, PDF/JPG/PNG/WebP hasta 10 MB, categorías; archivos distintos conservan versiones anteriores. Descargar para visualizar.
- Levantamiento: superficies rectangulares, descuento m², desperdicio porcentual, material, notas y visitas. Registro histórico de notas, sin edición o eliminación en esta versión.
- Cambios de etapa y próximas fechas se registran desde instalación. No se inventan datos históricos ausentes. Los contactos anteriores muestran responsable de tarea, no necesariamente autor real.
- Acceso técnico limitado a dirección, gerente de sucursal y responsable autorizado según RLS. No cambia R25.

Validar con un proyecto de prueba: alta de superficie 4 × 3, descuento 2, desperdicio 10% (10 m² netos, 11 m² requeridos); subir PDF; verificar acceso desde otra sucursal; registrar contacto y cambiar etapa. No se han ejecutado pruebas en Supabase real ni compilación Vercel.

Pendientes: galería con miniaturas, filtros avanzados, metadatos de autor y descripción de archivos, vínculo de fotos por superficie, traslado de documentos generales de prospecto convertido y cálculo por piezas. Los listados consultan hasta 500 entradas y 100 archivos por categoría.
