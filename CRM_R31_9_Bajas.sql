begin;
alter table public.crm_clients add column if not exists r319_cancelled_at timestamptz, add column if not exists r319_cancelled_by uuid, add column if not exists r319_cancel_reason text, add column if not exists r319_archived_at timestamptz, add column if not exists r319_archived_by uuid;
create table if not exists public.crm_r319_audit(id uuid primary key default gen_random_uuid(),client_id uuid not null references public.crm_clients(id) on delete restrict, actor_id uuid not null, branch_id smallint, action text not null check(action in ('cancel','archive','restore')),reason text not null,created_at timestamptz not null default now());
alter table public.crm_r319_audit enable row level security;
revoke all on public.crm_r319_audit from public,anon,authenticated;
grant select on public.crm_r319_audit to authenticated;
drop policy if exists r319_audit_read on public.crm_r319_audit;
create policy r319_audit_read on public.crm_r319_audit for select to authenticated using (exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and (p.role='director' or (p.role='manager' and p.branch_id=crm_r319_audit.branch_id))));
-- No physical deletion through ordinary authenticated sessions.
revoke delete on public.crm_clients from anon,authenticated,public;
create or replace function public.crm_r319_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
  if tg_op='INSERT' then
   if new.r319_cancelled_at is not null or new.r319_cancelled_by is not null or new.r319_cancel_reason is not null or new.r319_archived_at is not null or new.r319_archived_by is not null then raise exception 'Usa la baja autorizada'; end if;
  elsif row(new.r319_cancelled_at,new.r319_cancelled_by,new.r319_cancel_reason,new.r319_archived_at,new.r319_archived_by) is distinct from row(old.r319_cancelled_at,old.r319_cancelled_by,old.r319_cancel_reason,old.r319_archived_at,old.r319_archived_by) then raise exception 'Usa la baja autorizada'; end if;
 end if;
 return new;
end $$;
drop trigger if exists crm_r319_guard on public.crm_clients;
create trigger crm_r319_guard before insert or update on public.crm_clients for each row execute function public.crm_r319_guard();
create or replace function public.crm_r319_status(p_id uuid,p_action text,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.crm_profiles%rowtype; c public.crm_clients%rowtype; why text:=trim(coalesce(p_reason,''));
begin
 select * into a from public.crm_profiles where user_id=auth.uid() and active;
 if not found or a.role not in ('director','manager','seller') then raise exception 'Sin permiso'; end if;
 if p_action is null or p_action not in ('cancel','archive','restore') or length(why)<3 or length(why)>1000 then raise exception 'Motivo o acción inválida'; end if;
 select * into c from public.crm_clients where id=p_id for update;
 if not found then raise exception 'Cliente no disponible'; end if;
 if p_action='cancel' then
  if a.role='director' or a.branch_id is distinct from c.source_branch_id or (a.role='seller' and a.user_id is distinct from coalesce(c.r29_owner_id,c.created_by)) then raise exception 'Solo la sucursal de origen y el responsable autorizado pueden cancelar'; end if;
  if c.r319_cancelled_at is not null or c.r319_archived_at is not null then raise exception 'Cliente ya dado de baja'; end if;
  update public.crm_clients set r319_cancelled_at=now(),r319_cancelled_by=a.user_id,r319_cancel_reason=why where id=p_id;
 elsif p_action='archive' then
  if a.role<>'director' then raise exception 'Solo Dirección General'; end if;
  if c.r319_archived_at is not null then raise exception 'Cliente ya eliminado de cartera'; end if;
  update public.crm_clients set r319_archived_at=now(),r319_archived_by=a.user_id where id=p_id;
 else
  if a.role<>'director' then raise exception 'Solo Dirección General'; end if;
  if c.r319_archived_at is null and c.r319_cancelled_at is null then raise exception 'Cliente ya activo'; end if;
  update public.crm_clients set r319_cancelled_at=null,r319_cancelled_by=null,r319_cancel_reason=null,r319_archived_at=null,r319_archived_by=null where id=p_id;
 end if;
 insert into public.crm_r319_audit(client_id,actor_id,branch_id,action,reason) values(p_id,a.user_id,c.source_branch_id,p_action,why);
 return jsonb_build_object('ok',true,'action',p_action);
end $$;
revoke all on function public.crm_r319_status(uuid,text,text) from public,anon;
grant execute on function public.crm_r319_status(uuid,text,text) to authenticated;
-- Prevent new opportunities in the cancelled origin branch or for globally archived clients. Existing opportunities stay intact.
create or replace function public.crm_r319_opp_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid; c public.crm_clients%rowtype;
begin
 if tg_op='UPDATE' then if new.client_id is not distinct from old.client_id and new.lead_id is not distinct from old.lead_id and new.branch_id is not distinct from old.branch_id then return new; end if; end if;
 cid:=new.client_id;
 if cid is null and new.lead_id is not null then select client_id into cid from public.crm_leads where id=new.lead_id; end if;
 if cid is not null then
  select * into c from public.crm_clients where id=cid for share;
  if c.r319_archived_at is not null or (c.r319_cancelled_at is not null and new.branch_id=c.source_branch_id) then raise exception 'Cliente dado de baja: solicita reactivación a Dirección'; end if;
 end if;
 return new;
end $$;
drop trigger if exists crm_r319_opp_guard on public.crm_opportunities;
create trigger crm_r319_opp_guard before insert or update of client_id,lead_id,branch_id on public.crm_opportunities for each row execute function public.crm_r319_opp_guard();
-- Preserve global duplicate detection, augment only results already authorized by the existing lookup.
create or replace function public.crm_r319_lookup(p_query text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(m.item || case when c.id is null then '{}'::jsonb else jsonb_build_object('r319_archived',c.r319_archived_at is not null,'r319_cancelled',c.r319_cancelled_at is not null) end order by m.ord),'[]'::jsonb)
 from jsonb_array_elements(public.crm_r17_lookup(p_query)) with ordinality m(item,ord) left join public.crm_clients c on m.item->>'kind'='client' and c.id::text=m.item->>'id';
$$;
revoke all on function public.crm_r319_lookup(text) from public,anon;
grant execute on function public.crm_r319_lookup(text) to authenticated;
commit;
notify pgrst,'reload schema';
