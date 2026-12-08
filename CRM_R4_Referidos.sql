-- Ejecutar en el proyecto CRM, antes de desplegar R4. Migración aditiva.
begin;
alter table public.crm_clients add column if not exists referred_by_client_id uuid references public.crm_clients(id) on delete set null, add column if not exists referred_by_name text;
alter table public.crm_leads add column if not exists referred_by_client_id uuid references public.crm_clients(id) on delete set null, add column if not exists referred_by_name text;
create index if not exists crm_clients_referrer_idx on public.crm_clients(referred_by_client_id);
create index if not exists crm_leads_referrer_idx on public.crm_leads(referred_by_client_id);
commit;
notify pgrst, 'reload schema';
