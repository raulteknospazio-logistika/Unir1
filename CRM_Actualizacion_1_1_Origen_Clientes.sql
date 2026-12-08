-- CRM Grupo Ferrekasa v1.1: origen de captación en clientes.
-- Ejecutar SOLO en Supabase > proyecto CRM > SQL Editor.
-- No ejecutar en el proyecto Control de Gastos.
-- Migración no destructiva: conserva clientes, prospectos y oportunidades.

begin;

alter table public.crm_clients
  add column if not exists source text;

comment on column public.crm_clients.source is
  'Origen comercial de captación: WhatsApp, Facebook, Google Ads, tienda, referido, etc.';

-- Recupera el origen de los clientes que fueron convertidos desde prospectos.
-- Los clientes creados directamente antes de v1.1 quedan con source NULL
-- hasta que el usuario complete el dato desde "Editar cliente".
with first_lead as (
  select distinct on (client_id) client_id, source
  from public.crm_leads
  where client_id is not null
    and nullif(btrim(source), '') is not null
  order by client_id, received_at asc, created_at asc
)
update public.crm_clients c
set source = f.source, updated_at = now()
from first_lead f
where c.id = f.client_id
  and nullif(btrim(c.source), '') is null;

commit;
