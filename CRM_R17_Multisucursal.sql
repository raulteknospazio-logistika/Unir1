begin;
-- R17 requiere R5, R6, R12.1 y R13. No modifica registros anteriores.
create table if not exists public.crm_r17_events (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 actor_id uuid not null, actor_branch smallint not null, origin_branch smallint not null,
 origin_owner uuid, target_branch smallint, target_owner uuid,
 contact_name text not null, lead_id uuid references public.crm_leads(id), client_id uuid references public.crm_clients(id),
 opportunity_id uuid references public.crm_opportunities(id), kind text not null check(kind in ('atencion','nueva','transferencia')),
 notes text not null check(length(notes) between 1 and 2000),
 state text not null default 'pendiente' check(state in ('pendiente','revisado','rechazado')),
 check(num_nonnulls(lead_id,client_id)=1)
);
alter table public.crm_r17_events enable row level security;
revoke all on public.crm_r17_events from public,anon,authenticated;
grant select on public.crm_r17_events to authenticated;
drop policy if exists r17_events_read on public.crm_r17_events;
create policy r17_events_read on public.crm_r17_events for select to authenticated using (exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and (p.role='director' or (p.role='manager' and p.branch_id in (actor_branch,origin_branch,target_branch)) or (p.role='seller' and p.user_id in (actor_id,origin_owner,target_owner)))));
create index if not exists r17_events_actor_idx on public.crm_r17_events(actor_id,created_at desc);
-- Búsqueda exacta, no se abre el SELECT global de las tablas de contactos.
create or replace function public.crm_r17_lookup(p_query text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q text:=trim(coalesce(p_query,'')); result jsonb;
begin
 if not exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role in ('director','manager','seller','coordinator')) then raise exception 'Sin permiso de búsqueda'; end if;
 if length(q)<3 or length(q)>254 then raise exception 'Ingresa un identificador completo'; end if;
 with contacts as (
 select l.id,'lead'::text kind,l.full_name,l.phone,l.email,l.rfc,l.branch_id,l.assigned_to owner_id,l.segment::text segment,l.created_at from public.crm_leads l where l.client_id is null
 union all select c.id,'client',c.full_name,c.phone,c.email,c.rfc,c.source_branch_id,c.created_by,c.segment::text,c.created_at from public.crm_clients c
 ), matches as (
 select c.*, ((q ~ '^[+0-9 ()-]+$' and length(public.crm_r5_phone(q))>=8 and public.crm_r5_phone(q)=public.crm_r5_phone(c.phone)) or (position('@' in q)>0 and public.crm_r5_email(q)=public.crm_r5_email(c.email)) or (public.crm_r5_rfc(q) ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' and public.crm_r5_rfc(q)=public.crm_r5_rfc(c.rfc))) is true as verified
 from contacts c where public.crm_r5_name(q)=public.crm_r5_name(c.full_name) or (q ~ '^[+0-9 ()-]+$' and length(public.crm_r5_phone(q))>=8 and public.crm_r5_phone(q)=public.crm_r5_phone(c.phone)) or (position('@' in q)>0 and public.crm_r5_email(q)=public.crm_r5_email(c.email)) or (public.crm_r5_rfc(q) ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' and public.crm_r5_rfc(q)=public.crm_r5_rfc(c.rfc)) limit 20
 ) select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'name',m.full_name,'branch_id',m.branch_id,'branch',b.name,'owner',p.full_name,'created_at',m.created_at,'verified',m.verified,'segment',m.segment,'open',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'branch',ob.name,'owner',op.full_name,'pipeline',o.pipeline,'stage',o.stage,'last_contact',o.last_contact_at)) from public.crm_opportunities o left join public.crm_branches ob on ob.id=o.branch_id left join public.crm_profiles op on op.user_id=o.owner_id where o.status='open' and ((m.kind='lead' and o.lead_id=m.id) or (m.kind='client' and o.client_id=m.id))), '[]'::jsonb))), '[]'::jsonb) into result from matches m left join public.crm_branches b on b.id=m.branch_id left join public.crm_profiles p on p.user_id=m.owner_id;
 return result;
end $$;
-- Registrar atención o solicitud y crear oportunidades de proyectos distintos de manera atómica.
create or replace function public.crm_r17_action(p_query text,p_id uuid,p_kind text,p_action text,p_branch smallint,p_owner uuid,p_opp uuid,p_notes text,p_title text,p_pipeline text,p_amount numeric,p_next timestamptz,p_segment text) returns uuid language plpgsql security definer set search_path='' as $$
declare m jsonb; o public.crm_opportunities%rowtype; v public.crm_opportunities%rowtype; l public.crm_leads%rowtype; lv public.crm_leads%rowtype; origin smallint; original uuid; lid uuid; cid uuid; oid uuid; eid uuid; first_stage text;
begin
 if not public.crm_r12_can_write(p_branch,p_owner) or not exists(select 1 from public.crm_profiles p where p.user_id=p_owner and p.active and ((p.role in ('seller','manager') and p.branch_id=p_branch) or (p.role='director' and p.user_id=auth.uid()))) then raise exception 'Responsable sin permiso'; end if;
 if p_action is null or p_kind is null or p_action not in ('atencion','nueva','transferencia') or p_kind not in ('lead','client') or length(trim(coalesce(p_notes,''))) not between 1 and 2000 then raise exception 'Completa la acción y el motivo'; end if;
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 select x into m from jsonb_array_elements(public.crm_r17_lookup(p_query)) x where x->>'id'=p_id::text and x->>'kind'=p_kind and (x->>'verified')::boolean;
 if m is null then raise exception 'Confirma identidad con teléfono, correo o RFC exactos; vuelve a buscar si se convirtió'; end if;
 if p_kind='lead' then select * into l from public.crm_leads where id=p_id for update; lid:=l.id; origin:=l.branch_id; original:=l.assigned_to; else select id,source_branch_id,created_by into cid,origin,original from public.crm_clients where id=p_id; end if;
 if origin is null then raise exception 'Contacto sin sucursal de origen: consulta a Dirección'; end if;
 if p_action in ('atencion','transferencia') then
  select * into o from public.crm_opportunities where id=p_opp and status='open' and ((lid is not null and lead_id=lid) or (cid is not null and client_id=cid));
  if not found then raise exception 'Selecciona una oportunidad abierta del contacto'; end if;
  oid:=o.id;
 else
  first_stage:=case p_pipeline when 'materiales' then 'Nuevo' when 'instala' then 'Solicitud' when 'proyectos' then 'Proyecto detectado' end;
  if first_stage is null or length(trim(coalesce(p_title,''))) not between 1 and 200 or p_amount is null or p_amount<0 or p_next is null or p_next<now()-interval '1 day' then raise exception 'Completa los datos de la oportunidad'; end if;
  if exists(select 1 from public.crm_opportunities where status='open' and ((lid is not null and lead_id=lid) or (cid is not null and client_id=cid)) and pipeline::text=p_pipeline and public.crm_r5_name(title)=public.crm_r5_name(p_title)) then raise exception 'Ya existe una oportunidad abierta con ese título y proceso'; end if;
  if lid is not null and l.segment is null then
   if p_segment not in ('Decorador','Contratista','Comerciante','Hotel / Restaurante','Empresa corporativa','Gobierno / Institución','Otro','Arquitecto / despacho','Diseñador de interiores','Constructora / desarrollador','Instalador','Distribuidor','Cliente final') or p_segment is null then raise exception 'Selecciona segmento'; end if;
   lv:=jsonb_populate_record(null::public.crm_leads,jsonb_build_object('segment',p_segment)); update public.crm_leads set segment=lv.segment where id=lid;
  end if;
  v:=jsonb_populate_record(null::public.crm_opportunities,jsonb_build_object('pipeline',p_pipeline,'stage',first_stage,'status','open'));
  insert into public.crm_opportunities(title,lead_id,client_id,branch_id,owner_id,pipeline,stage,status,amount_mxn,probability,next_follow_up_at) values(trim(p_title),lid,cid,p_branch,p_owner,v.pipeline,v.stage,v.status,p_amount,15,p_next) returning id into oid;
  o.branch_id:=p_branch; o.owner_id:=p_owner;
 end if;
 insert into public.crm_r17_events(actor_id,actor_branch,origin_branch,origin_owner,target_branch,target_owner,contact_name,lead_id,client_id,opportunity_id,kind,notes) values(auth.uid(),p_branch,origin,original,o.branch_id,o.owner_id,m->>'name',lid,cid,oid,p_action,trim(p_notes)) returning id into eid;
 return eid;
end $$;
-- Solo Dirección puede marcar una solicitud revisada o rechazada; no cambia propietarios automáticamente.
create or replace function public.crm_r17_review(p_event uuid,p_state text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_state is null or p_state not in ('revisado','rechazado') or not exists(select 1 from public.crm_profiles where user_id=auth.uid() and active and role='director') then raise exception 'Sin permiso'; end if;
 update public.crm_r17_events set state=p_state where id=p_event and state='pendiente';
 if not found then raise exception 'Solicitud no disponible'; end if;
end $$;
-- Nombre mínimo para mostrar oportunidades propias con contacto de otra sucursal, sin exponer el expediente.
create or replace function public.crm_r17_my_contacts() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(x.id,x.name),'{}'::jsonb) from (select o.id,coalesce(c.full_name,l.full_name,'Contacto') name from public.crm_opportunities o left join public.crm_leads l on l.id=o.lead_id left join public.crm_clients c on c.id=o.client_id where public.crm_r12_can_write(o.branch_id,o.owner_id) limit 1000) x
$$;
-- Permisos explícitos; sin accesos anónimos.
revoke all on function public.crm_r17_lookup(text), public.crm_r17_action(text,uuid,text,text,smallint,uuid,uuid,text,text,text,numeric,timestamptz,text), public.crm_r17_review(uuid,text), public.crm_r17_my_contacts() from public,anon;
grant execute on function public.crm_r17_lookup(text), public.crm_r17_action(text,uuid,text,text,smallint,uuid,uuid,text,text,text,numeric,timestamptz,text), public.crm_r17_review(uuid,text), public.crm_r17_my_contacts() to authenticated;
-- Extiende permisos de oportunidades propias de clientes (no de contactos completos).
drop policy if exists r17_opp_read on public.crm_opportunities;
create policy r17_opp_read on public.crm_opportunities for select to authenticated using(lead_id is null and public.crm_r12_can_write(branch_id,owner_id));
drop policy if exists r17_opp_update on public.crm_opportunities;
create policy r17_opp_update on public.crm_opportunities for update to authenticated using(lead_id is null and public.crm_r12_can_write(branch_id,owner_id)) with check(lead_id is null and public.crm_r12_can_write(branch_id,owner_id));
-- Tareas de oportunidades de clientes vinculados globalmente.
drop policy if exists r17_task_read on public.crm_tasks;
create policy r17_task_read on public.crm_tasks for select to authenticated using(exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is null and public.crm_r12_can_write(o.branch_id,o.owner_id)));
drop policy if exists r17_task_insert on public.crm_tasks;
create policy r17_task_insert on public.crm_tasks for insert to authenticated with check(exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is null and o.owner_id=assigned_to and o.branch_id=crm_tasks.branch_id and o.client_id is not distinct from crm_tasks.client_id and public.crm_r12_can_write(o.branch_id,o.owner_id)));
drop policy if exists r17_task_update on public.crm_tasks;
create policy r17_task_update on public.crm_tasks for update to authenticated using(exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is null and public.crm_r12_can_write(o.branch_id,o.owner_id))) with check(exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is null and o.owner_id=assigned_to and o.branch_id=crm_tasks.branch_id and o.client_id is not distinct from crm_tasks.client_id and public.crm_r12_can_write(o.branch_id,o.owner_id)));
create or replace function public.crm_r12_create_lead_opportunity(p_lead uuid,p_title text,p_branch smallint,p_owner uuid,p_pipeline text,p_amount numeric,p_next timestamptz,p_folio text,p_segment text) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.crm_leads%rowtype; v public.crm_opportunities%rowtype; lv public.crm_leads%rowtype; oid uuid; first_stage text;
begin
 if auth.uid() is null then raise exception 'Sesión requerida'; end if;
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 select * into l from public.crm_leads where id=p_lead for update;
 if not found or not public.crm_r12_can_write(l.branch_id,l.assigned_to) or not public.crm_r12_can_write(p_branch,p_owner) then raise exception 'Prospecto o asignación sin permiso'; end if;
 if not exists(select 1 from public.crm_branches where id=p_branch) or not exists(select 1 from public.crm_profiles p where p.user_id=p_owner and p.active and ((p.role in ('seller','manager') and p.branch_id=p_branch) or (p.role='director' and p.user_id=auth.uid()))) then raise exception 'Responsable o sucursal inválidos'; end if;
 first_stage:=case p_pipeline when 'materiales' then 'Nuevo' when 'instala' then 'Solicitud' when 'proyectos' then 'Proyecto detectado' end;
 if first_stage is null or nullif(trim(p_title),'') is null or p_amount is null or p_amount<0 or p_next is null then raise exception 'Datos comerciales incompletos'; end if;
 if l.segment is null and nullif(trim(p_segment),'') is not null then
  if p_segment not in ('Decorador','Contratista','Comerciante','Hotel / Restaurante','Empresa corporativa','Gobierno / Institución','Otro','Arquitecto / despacho','Diseñador de interiores','Constructora / desarrollador','Instalador','Distribuidor','Cliente final') then raise exception 'Segmento inválido'; end if;
  lv:=pg_catalog.jsonb_populate_record(null::public.crm_leads,pg_catalog.jsonb_build_object('segment',p_segment));
  update public.crm_leads set segment=lv.segment where id=l.id;
 end if;
 -- Conversión de tipos compatible con columnas de texto o enum.
 v:=pg_catalog.jsonb_populate_record(null::public.crm_opportunities,pg_catalog.jsonb_build_object('pipeline',p_pipeline,'stage',first_stage,'status','open'));
 insert into public.crm_opportunities(title,lead_id,client_id,branch_id,owner_id,pipeline,stage,status,amount_mxn,probability,next_follow_up_at,microsip_folio) values(trim(p_title),l.id,l.client_id,p_branch,p_owner,v.pipeline,v.stage,v.status,p_amount,15,p_next,nullif(trim(p_folio),'')) returning id into oid;
 return oid;
end $$;
revoke all on function public.crm_r12_create_lead_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text,text) from public,anon;
grant execute on function public.crm_r12_create_lead_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text,text) to authenticated;

commit;
notify pgrst,'reload schema';
