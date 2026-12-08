# R24 · Inteligencia comercial
1. Respaldar Supabase y ejecutar CRM_R24_Inteligencia.sql completo. Debe mostrar crm_r24_goals y crm_r24_sales.
2. Publicar ZIP en Vercel conservando las variables de entorno. Entrar como Dirección → Informes y previsiones.
3. Elegir mes y sucursal. Configurar metas de sucursal y colaborador. Registrar importes reales consultados en Microsip para oportunidades pagadas confirmadas. Mantener el mismo criterio de IVA en metas e importes.
4. Verificar cobertura, metas, ranking, filtros y exportación; comprobar que otro rol no pueda acceder a las tablas R24.

El pipeline es el actual, no una reconstrucción histórica ni un pronóstico de cierre de mes. Las ventas muestran únicamente importes reales capturados, agrupados por fecha de confirmación de pago, no fecha contable. Las pérdidas antiguas sin fecha se excluyen de conversión mensual. Ranking de importes capturados, no comisiones. No incluye integración Microsip ni clientes nuevos/recurrentes, ni forecast mensual con fecha estimada de cierre. Las metas son independientes por sucursal y colaborador. No se modifica el importe estimado original. No hay pruebas contra producción.
