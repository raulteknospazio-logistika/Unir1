# R31.17 — Equipo de trabajo RH
Base exacta: TeknoSpazio_CRM_R31_16_Avisos.zip. Conserva todos los archivos anteriores y avisos R31.16.

## Instalación
1. Respaldar Supabase del CRM. Ejecutar únicamente CRM_R31_17_Equipo_RH.sql en el SQL Editor de ese proyecto (requiere Paso 6 de RH–CRM y R24/R31.10 ya instaladas). Resultado: personal_recibido, vinculados, funciones_instaladas (4). No vincula automáticamente a nadie.
2. Publicar ZIP completo en el proyecto Vercel existente del CRM. Conservar todas las variables existentes. No requiere cambios en RH R29 ni claves nuevas.
3. Actualizar navegador. Entrar como Dirección General > Equipo de trabajo · RH.
4. Revisar las coincidencias, confirmar la identidad individualmente. Paola conserva Compras en RH y Cuajimalpa en CRM; confirmar expresamente si corresponde a la misma persona. El director puede permanecer sin vínculo.

## Alcance
El directorio usa el RPC del Paso 6 y los nuevos RPC protegidos para candidatos, vinculación, desvinculación y métricas. Se conservan cuentas, roles, sucursales y cartera comercial. No se crean accesos. Las bajas de RH no revocan acceso CRM automáticamente; administrar accesos en Administración de usuarios. Sin vínculo no significa necesariamente que no exista una cuenta. Las métricas se atribuyen al responsable actual y las ventas reflejan solo importes capturados en R24, no el total Microsip; conversiones sobre ganadas pagadas + perdidas del mes. Las oportunidades abiertas son el saldo actual, no histórico. Puestos faltantes se muestran como no registrados. Sincronización RH sigue manual desde R29. No se implementa comisión ni metas nuevas.

## Validación
Sintaxis JavaScript con node --check; 12 grupos de comprobaciones de interfaz con Chromium y RPC simulados. No se ejecutó SQL en PostgreSQL real ni compilación integral Vite (dependencia no disponible en caché); verificar en Preview/producción con Dirección y un usuario sin privilegios, comprobar SQL, confirmación de vínculos, datos y permisos antes de operar. No se ha desplegado.
