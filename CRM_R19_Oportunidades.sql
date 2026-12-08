begin;
-- Alta controlada para clientes existentes; RLS permanece habilitada.
create or replace function public.crm_r19_create_client_opportunity(p_client uuid,p_title text,p_branch smallint,p_owner uuid,p_pipeline text,p_amount numeric,p_next timestamptz,p_folio text) returns uuid
language plpgsql security definer set search_path='' as $$
declare c public.crm_clients%rowtype; v public.crm_opportunities%rowtype; oid uuid; first_stage text;
begin
 if auth.uid() is null or not public.crm_r12_can_write(p_branch,p_owner) then raise exception 'Asignación sin permiso'; end if;
 if not exists(select 1 from public.crm_branches where id=p_branch) or not exists(select 1 from public.crm_profiles p where p.user_id=p_owner and p.active and ((p.role in ('seller','manager') and p.branch_id=p_branch) or (p.role='director' and p.user_id=auth.uid()))) then raise exception 'Responsable o sucursal inválidos'; end if;
 select * into c from public.crm_clients where id=p_client;
 if not found then raise exception 'Cliente no disponible'; end if;
 if not exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and (p.role='director' or (p.branch_id=p_branch and p.role in ('manager','seller') and (c.source_branch_id=p_branch or exists(select 1 from public.crm_r17_events e where e.client_id=c.id and e.actor_branch=p_branch and (p.role='manager' or e.actor_id=p.user_id)))))) then raise exception 'Cliente de otra sucursal: utiliza el directorio global'; end if;
 first_stage:=case p_pipeline when 'materiales' then 'Nuevo' when 'instala' then 'Solicitud' when 'proyectos' then 'Proyecto detectado' end;
 if first_stage is null or length(trim(coalesce(p_title,''))) not between 1 and 200 or p_amount is null or p_amount<0 or p_next is null or (p_next at time zone 'America/Mexico_City')::date < (now() at time zone 'America/Mexico_City')::date then raise exception 'Completa los datos y una fecha vigente'; end if;
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 if exists(select 1 from public.crm_opportunities where client_id=p_client and status='open' and pipeline::text=p_pipeline and public.crm_r5_name(title)=public.crm_r5_name(p_title)) then raise exception 'Ya existe una oportunidad abierta con ese título y proceso'; end if;
 v:=pg_catalog.jsonb_populate_record(null::public.crm_opportunities,pg_catalog.jsonb_build_object('pipeline',p_pipeline,'stage',first_stage,'status','open'));
 insert into public.crm_opportunities(title,client_id,branch_id,owner_id,pipeline,stage,status,amount_mxn,probability,next_follow_up_at,microsip_folio) values(trim(p_title),p_client,p_branch,p_owner,v.pipeline,v.stage,v.status,p_amount,15,p_next,nullif(trim(p_folio),'')) returning id into oid;
 return oid;
end $$;
revoke all on function public.crm_r19_create_client_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text) from public,anon;
grant execute on function public.crm_r19_create_client_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text) to authenticated;
-- Permitir lectura y edición de oportunidades de clientes bajo el mismo alcance R12.
drop policy if exists crm_r19_client_opp_read on public.crm_opportunities;
create policy crm_r19_client_opp_read on public.crm_opportunities for select to authenticated using (client_id is not null and (public.crm_r12_can_write(branch_id,owner_id) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator')));
drop policy if exists crm_r19_client_opp_update on public.crm_opportunities;
create policy crm_r19_client_opp_update on public.crm_opportunities for update to authenticated using (client_id is not null and public.crm_r12_can_write(branch_id,owner_id)) with check (client_id is not null and public.crm_r12_can_write(branch_id,owner_id));
drop policy if exists crm_r19_client_task_read on public.crm_tasks;
create policy crm_r19_client_task_read on public.crm_tasks for select to authenticated using (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.client_id is not null and (public.crm_r12_can_write(o.branch_id,o.owner_id) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator'))));
drop policy if exists crm_r19_client_task_insert on public.crm_tasks;
create policy crm_r19_client_task_insert on public.crm_tasks for insert to authenticated with check (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.client_id is not null and o.owner_id=assigned_to and o.branch_id=crm_tasks.branch_id and o.client_id is not distinct from crm_tasks.client_id and public.crm_r12_can_write(o.branch_id,o.owner_id)));
drop policy if exists crm_r19_client_task_update on public.crm_tasks;
create policy crm_r19_client_task_update on public.crm_tasks for update to authenticated using (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.client_id is not null and public.crm_r12_can_write(o.branch_id,o.owner_id))) with check (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.client_id is not null and o.owner_id=assigned_to and o.branch_id=crm_tasks.branch_id and o.client_id is not distinct from crm_tasks.client_id and public.crm_r12_can_write(o.branch_id,o.owner_id)));
create or replace function public.crm_r19_identity_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') and (new.client_id is distinct from old.client_id or new.branch_id is distinct from old.branch_id or new.owner_id is distinct from old.owner_id) then raise exception 'La reasignación requiere un flujo autorizado'; end if;
 return new;
end $$;
drop trigger if exists crm_r19_identity_guard on public.crm_opportunities;
create trigger crm_r19_identity_guard before update on public.crm_opportunities for each row execute function public.crm_r19_identity_guard();
commit;
notify pgrst,'reload schema';
select proname from pg_proc where pronamespace='public'::regnamespace and proname='crm_r19_create_client_opportunity';
