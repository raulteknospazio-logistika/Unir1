begin;
alter table public.crm_clients add column if not exists r29_owner_id uuid references auth.users(id);
create table if not exists public.crm_r29_transfers(id uuid primary key default gen_random_uuid(), branch_id smallint not null, actor_id uuid not null, target_id uuid not null, source_id uuid, kind text not null, contact_id uuid, reason text not null, counts jsonb not null, created_at timestamptz default now());
alter table public.crm_r29_transfers enable row level security;
revoke all on public.crm_r29_transfers from anon,authenticated;
grant select on public.crm_r29_transfers to authenticated;
drop policy if exists r29_audit_read on public.crm_r29_transfers;
create policy r29_audit_read on public.crm_r29_transfers for select to authenticated using(public.crm_r12_can_write(branch_id,target_id) or public.crm_r12_can_write(branch_id,source_id));
-- Preserve immutable origin; add access for the current owner.
drop policy if exists r29_client_read on public.crm_clients;
create policy r29_client_read on public.crm_clients for select to authenticated using(public.crm_r12_can_write(source_branch_id,coalesce(r29_owner_id,created_by)));
drop policy if exists r29_client_update on public.crm_clients;
create policy r29_client_update on public.crm_clients for update to authenticated using(public.crm_r12_can_write(source_branch_id,coalesce(r29_owner_id,created_by))) with check(public.crm_r12_can_write(source_branch_id,coalesce(r29_owner_id,created_by)));
-- Prevent direct alteration of ownership fields by ordinary clients; RPC runs as owner.
create or replace function public.crm_r29_guard() returns trigger language plpgsql set search_path='' as $$ begin
 if current_user in ('authenticated','anon') and (new.r29_owner_id is distinct from old.r29_owner_id or new.created_by is distinct from old.created_by or new.source_branch_id is distinct from old.source_branch_id) then raise exception 'Usa la reasignación autorizada'; end if; return new; end $$;
drop trigger if exists crm_r29_guard on public.crm_clients;
create trigger crm_r29_guard before update on public.crm_clients for each row execute function public.crm_r29_guard();
create or replace function public.crm_r29_transfer(p_branch smallint,p_kind text,p_id uuid,p_source uuid,p_target uuid,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare ls uuid[]; cs uuid[]; os uuid[]; n int; result jsonb; actor uuid:=auth.uid();
begin
 if not exists(select 1 from public.crm_profiles where user_id=actor and active and (role='director' or (role='manager' and branch_id=p_branch))) then raise exception 'Sin permiso'; end if;
 if not exists(select 1 from public.crm_profiles where user_id=p_target and active and role='seller' and branch_id=p_branch) then raise exception 'Destino inválido'; end if;
 if nullif(trim(p_reason),'') is null or length(p_reason)>1000 or p_kind not in ('bulk','client','lead') then raise exception 'Datos inválidos'; end if;
 if p_kind='bulk' and (p_source is null or p_source=p_target or not exists(select 1 from public.crm_profiles where user_id=p_source and branch_id=p_branch and role in ('seller','manager'))) then raise exception 'Origen inválido'; end if;
 select coalesce(array_agg(id),'{}') into ls from public.crm_leads where branch_id=p_branch and client_id is null and ( (p_kind='bulk' and assigned_to=p_source) or (p_kind='lead' and id=p_id));
 select coalesce(array_agg(id),'{}') into cs from public.crm_clients where source_branch_id=p_branch and ((p_kind='bulk' and coalesce(r29_owner_id,created_by)=p_source) or (p_kind='client' and id=p_id));
 if p_kind='lead' and cardinality(ls)=0 or p_kind='client' and cardinality(cs)=0 then raise exception 'Contacto no disponible en esta sucursal'; end if;
 select coalesce(array_agg(id),'{}') into os from public.crm_opportunities where branch_id=p_branch and status='open' and ((p_kind='bulk' and owner_id=p_source) or (p_kind<>'bulk' and (lead_id=any(ls) or client_id=any(cs))));
 update public.crm_leads set assigned_to=p_target where id=any(ls);
 update public.crm_clients set r29_owner_id=p_target where id=any(cs);
 update public.crm_opportunities set owner_id=p_target where id=any(os);
 update public.crm_tasks set assigned_to=p_target where branch_id=p_branch and status<>'Terminada' and (opportunity_id=any(os) or (opportunity_id is null and ((p_kind='bulk' and assigned_to=p_source) or client_id=any(cs))));
 get diagnostics n=row_count;
 result=jsonb_build_object('prospectos',cardinality(ls),'clientes',cardinality(cs),'oportunidades',cardinality(os),'tareas',n);
 insert into public.crm_r29_transfers(branch_id,actor_id,target_id,source_id,kind,contact_id,reason,counts) values(p_branch,actor,p_target,p_source,p_kind,p_id,p_reason,result);return result;
end $$;
revoke all on function public.crm_r29_transfer(smallint,text,uuid,uuid,uuid,text) from public,anon;
grant execute on function public.crm_r29_transfer(smallint,text,uuid,uuid,uuid,text) to authenticated;
create or replace function public.crm_r25_access(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_leads l where split_part(p_path,'/',1)='lead' and l.id::text=split_part(p_path,'/',2) and public.crm_r12_can_write(l.branch_id,l.assigned_to)) or exists(select 1 from public.crm_clients c where split_part(p_path,'/',1)='client' and c.id::text=split_part(p_path,'/',2) and public.crm_r12_can_write(c.source_branch_id,coalesce(c.r29_owner_id,c.created_by)));
$$;
drop policy if exists r13_read on public.crm_r13_activities;
create policy r13_read on public.crm_r13_activities for select to authenticated using (
 exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role in ('director','coordinator','manager','seller')) and
 (exists(select 1 from public.crm_leads l where l.id=lead_id and (public.crm_r12_can_write(l.branch_id,l.assigned_to) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator'))) or exists(select 1 from public.crm_clients c where c.id=client_id and (public.crm_r12_can_write(c.source_branch_id,coalesce(c.r29_owner_id,c.created_by)) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator'))))
);
drop policy if exists r13_insert on public.crm_r13_activities;
create policy r13_insert on public.crm_r13_activities for insert to authenticated with check (
 author_id=auth.uid() and (
 exists(select 1 from public.crm_leads l where l.id=lead_id and l.client_id is null and public.crm_r12_can_write(l.branch_id,l.assigned_to)) or
 exists(select 1 from public.crm_clients c where c.id=client_id and public.crm_r12_can_write(c.source_branch_id,coalesce(c.r29_owner_id,c.created_by)))
 )
);

commit;
notify pgrst,'reload schema';
select to_regclass('public.crm_r29_transfers') as auditoria;
