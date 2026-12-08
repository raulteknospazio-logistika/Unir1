-- R13: actividades generales independientes de oportunidades. Requiere R12.1.
begin;
create table if not exists public.crm_r13_activities (
 id uuid primary key default gen_random_uuid(), lead_id uuid references public.crm_leads(id), client_id uuid references public.crm_clients(id),
 author_id uuid not null default auth.uid(), kind text not null check(kind in ('contacto','nota','agenda','consentimiento')),
 channel text, outcome text, notes text not null default '' check(length(notes)<=2000), due_date date,
 created_at timestamptz not null default now(), check(num_nonnulls(lead_id,client_id)=1),
 check(kind not in ('contacto','agenda') or due_date is not null)
);
alter table public.crm_r13_activities enable row level security;
revoke all on public.crm_r13_activities from anon,authenticated;
grant select on public.crm_r13_activities to authenticated;
grant insert (lead_id,client_id,kind,channel,outcome,notes,due_date) on public.crm_r13_activities to authenticated;
drop policy if exists r13_read on public.crm_r13_activities;
create policy r13_read on public.crm_r13_activities for select to authenticated using (
 exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role in ('director','coordinator','manager','seller')) and
 (exists(select 1 from public.crm_leads l where l.id=lead_id and (public.crm_r12_can_write(l.branch_id,l.assigned_to) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator'))) or exists(select 1 from public.crm_clients c where c.id=client_id and (public.crm_r12_can_write(c.source_branch_id,c.created_by) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator'))))
);
drop policy if exists r13_insert on public.crm_r13_activities;
create policy r13_insert on public.crm_r13_activities for insert to authenticated with check (
 author_id=auth.uid() and (
 exists(select 1 from public.crm_leads l where l.id=lead_id and l.client_id is null and public.crm_r12_can_write(l.branch_id,l.assigned_to)) or
 exists(select 1 from public.crm_clients c where c.id=client_id and public.crm_r12_can_write(c.source_branch_id,c.created_by))
 )
);
create index if not exists crm_r13_activity_lead_idx on public.crm_r13_activities(lead_id,created_at desc);
create index if not exists crm_r13_activity_client_idx on public.crm_r13_activities(client_id,created_at desc);
commit;
notify pgrst,'reload schema';
