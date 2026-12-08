begin;
alter table public.crm_leads add column if not exists r3110_archived_at timestamptz, add column if not exists r3110_archived_by uuid, add column if not exists r3110_archive_reason text;
revoke delete on public.crm_leads from public,anon,authenticated;
create or replace function public.crm_r3110_lead_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') then
  if tg_op='INSERT' then
   if new.r3110_archived_at is not null or new.r3110_archived_by is not null or new.r3110_archive_reason is not null then raise exception 'Baja exclusiva de Dirección'; end if;
  elsif row(new.r3110_archived_at,new.r3110_archived_by,new.r3110_archive_reason) is distinct from row(old.r3110_archived_at,old.r3110_archived_by,old.r3110_archive_reason) then raise exception 'Baja exclusiva de Dirección'; end if;
 end if;
 return new;
end $$;
drop trigger if exists crm_r3110_lead_guard on public.crm_leads;
create trigger crm_r3110_lead_guard before insert or update on public.crm_leads for each row execute function public.crm_r3110_lead_guard();
create table if not exists public.crm_r3110_lead_audit(id uuid primary key default gen_random_uuid(),lead_id uuid not null references public.crm_leads(id),actor_id uuid not null, action text not null,reason text not null,created_at timestamptz not null default now());
alter table public.crm_r3110_lead_audit enable row level security;
revoke all on public.crm_r3110_lead_audit from public,anon,authenticated;
grant select on public.crm_r3110_lead_audit to authenticated;
drop policy if exists r3110_audit_read on public.crm_r3110_lead_audit;
create policy r3110_audit_read on public.crm_r3110_lead_audit for select to authenticated using(exists(select 1 from public.crm_profiles where user_id=auth.uid() and active and role='director'));
create or replace function public.crm_r3110_lead_status(p_id uuid,p_restore boolean,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare l public.crm_leads%rowtype;
begin
 if not exists(select 1 from public.crm_profiles where user_id=auth.uid() and active and role='director') then raise exception 'Solo Dirección'; end if;
 if p_restore is null or length(trim(coalesce(p_reason,''))) not between 3 and 1000 then raise exception 'Motivo obligatorio'; end if;
 select * into l from public.crm_leads where id=p_id for update;
 if not found then raise exception 'Prospecto no disponible'; end if;
 if p_restore then
  if l.r3110_archived_at is null then raise exception 'Prospecto activo'; end if;
  update public.crm_leads set r3110_archived_at=null,r3110_archived_by=null,r3110_archive_reason=null where id=p_id;
 else
  if l.client_id is not null or lower(l.status::text)='convertido' or exists(select 1 from public.crm_opportunities where lead_id=p_id) then raise exception 'No se puede eliminar un prospecto convertido o con oportunidades vinculadas'; end if;
  if l.r3110_archived_at is not null then raise exception 'Ya está en papelera'; end if;
  update public.crm_leads set r3110_archived_at=now(),r3110_archived_by=auth.uid(),r3110_archive_reason=trim(p_reason) where id=p_id;
 end if;
 insert into public.crm_r3110_lead_audit(lead_id,actor_id,action,reason) values(p_id,auth.uid(),case when p_restore then 'restore' else 'archive' end,trim(p_reason));
end $$;
revoke all on function public.crm_r3110_lead_status(uuid,boolean,text) from public,anon;
grant execute on function public.crm_r3110_lead_status(uuid,boolean,text) to authenticated;
create or replace function public.crm_r3110_opp_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare archived timestamptz;
begin
 if new.lead_id is not null then
  select r3110_archived_at into archived from public.crm_leads where id=new.lead_id for share;
  if archived is not null then raise exception 'Prospecto en papelera'; end if;
 end if;
 return new;
end $$;
drop trigger if exists crm_r3110_opp_guard on public.crm_opportunities;
create trigger crm_r3110_opp_guard before insert or update of lead_id on public.crm_opportunities for each row execute function public.crm_r3110_opp_guard();
create or replace function public.crm_r3110_relink(p_opp uuid,p_kind text,p_contact uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare a public.crm_profiles%rowtype; o public.crm_opportunities%rowtype; c public.crm_clients%rowtype; l public.crm_leads%rowtype; cid uuid; lid uuid; oldname text; newname text;
begin
 select * into a from public.crm_profiles where user_id=auth.uid() and active;
 if not found or a.role not in ('director','manager') then raise exception 'Sin permiso'; end if;
 if length(trim(coalesce(p_reason,''))) not between 3 and 1000 then raise exception 'Motivo obligatorio'; end if;
 select * into o from public.crm_opportunities where id=p_opp for update;
 if not found or o.status<>'open' or (a.role='manager' and a.branch_id is distinct from o.branch_id) then raise exception 'Solo oportunidades abiertas autorizadas'; end if;
 if p_kind='client' then
  select * into c from public.crm_clients where id=p_contact for share;
  if not found or c.r319_archived_at is not null or c.r319_cancelled_at is not null or (a.role='manager' and c.source_branch_id is distinct from a.branch_id) then raise exception 'Cliente no autorizado o dado de baja'; end if;
  cid:=c.id; newname:=c.full_name;
 elsif p_kind='lead' then
  select * into l from public.crm_leads where id=p_contact for share;
  if not found or l.client_id is not null or lower(l.status::text)='convertido' or l.r3110_archived_at is not null or l.branch_id is distinct from o.branch_id then raise exception 'Prospecto no activo o de otra sucursal'; end if;
  lid:=l.id; newname:=l.full_name;
 else raise exception 'Tipo inválido'; end if;
 if o.client_id is not distinct from cid and o.lead_id is not distinct from lid then raise exception 'El contacto ya está asociado'; end if;
 if exists(select 1 from public.crm_opportunities x where x.id<>o.id and x.status='open' and x.pipeline=o.pipeline and public.crm_r5_name(x.title)=public.crm_r5_name(o.title) and ((cid is not null and x.client_id=cid) or (lid is not null and x.lead_id=lid))) then raise exception 'Ya existe una oportunidad abierta equivalente'; end if;
 select coalesce((select full_name from public.crm_clients where id=o.client_id),(select full_name from public.crm_leads where id=o.lead_id),'Sin nombre') into oldname;
 update public.crm_opportunities set client_id=cid,lead_id=lid where id=o.id;
 update public.crm_tasks set client_id=cid where opportunity_id=o.id;
 insert into public.crm_r26_entries(opportunity_id,author_id,kind,title,notes) values(o.id,a.user_id,'nota','Cambio de contacto asociado',oldname||' → '||newname||' · Motivo: '||trim(p_reason)||' · IDs anteriores: '||coalesce(o.client_id::text,o.lead_id::text,'—')||' · Nuevo ID: '||p_contact::text);
end $$;
revoke all on function public.crm_r3110_relink(uuid,text,uuid,text) from public,anon;
grant execute on function public.crm_r3110_relink(uuid,text,uuid,text) to authenticated;
commit;
notify pgrst,'reload schema';
