# R14 · Expediente comercial más ordenado + contacto desde tareas

## Qué incluye esta versión

### 1) Vista del expediente comercial más ordenada
- Rediseño visual del **Expediente Comercial**.
- Encabezado más limpio con identidad del contacto, sucursal, responsable y calidad del expediente.
- Tarjetas KPI para:
  - siguiente paso,
  - último contacto,
  - potencial abierto,
  - información faltante.
- Pestañas más limpias para **Resumen, Oportunidades, Seguimiento, Compras, Referidos y Datos**.
- Se reorganizó la vista para que sea más clara y más cercana al estilo de un expediente comercial moderno.

### 2) Apertura del expediente con solo tocar el nombre
- En **Prospectos** y **Clientes**, ahora el nombre del contacto funciona como acceso directo.
- Ya no depende del botón de “Expediente 360°” para entrar al expediente.

### 3) Cambio en TAREAS: “Contactado”
- Cuando una tarea está ligada a un seguimiento comercial (cliente / oportunidad), en lugar del selector típico de estado aparece la acción **Contactado**.
- Al dar clic se abre la ventana tipo **“Ya lo contacté”**.
- Desde ahí el usuario puede anotar:
  - medio de contacto,
  - resultado,
  - qué le dijo el cliente,
  - en qué quedaron,
  - próxima fecha de seguimiento.
- Al guardar:
  - se registra el seguimiento,
  - la tarea se marca como **Terminada**,
  - se guarda el canal y resultado del contacto.

## Archivos principales modificados
- `src/app.js`
- `public/performance-balance.css`

## SQL / Supabase
No incluí SQL nuevo en R14.
Esta entrega está pensada como **ajuste de interfaz y flujo** reutilizando las tablas y RPC existentes de R13.

## Nota importante
Si en tu ambiente siguen pendientes permisos/RLS o algún error de Supabase previo, eso puede seguir afectando algunas acciones de guardado aunque la interfaz ya esté ajustada.
