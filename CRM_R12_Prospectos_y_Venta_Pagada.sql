-- R12.1: correccion de tipo de sucursal (smallint). Sustituye el SQL R12 anterior.
-- R12. Ejecutar después de R9. Respaldo previo. No reclasifica registros históricos.
begin;
alter table public.crm_opportunities add column if not exists lead_id uuid references public.crm_leads(id), add column if not exists payment_confirmed_at timestamptz;
alter table public.crm_opportunities alter column client_id drop not null;
alter table public.crm_tasks alter column client_id drop not null;
create index if not exists crm_r12_opp_lead_idx on public.crm_opportunities(lead_id);
-- Las oportunidades existentes conservan su cliente. Las nuevas deben tener contacto.
alter table public.crm_opportunities drop constraint if exists crm_r12_contact_required;
alter table public.crm_opportunities add constraint crm_r12_contact_required check (client_id is not null or lead_id is not null) not valid;
-- Autorización por usuario activo, sucursal y propietario. Nunca depende de datos del navegador.
create or replace function public.crm_r12_can_write(p_branch smallint,p_owner uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and (p.role='director' or (p.role='manager' and p.branch_id=p_branch) or (p.role='seller' and p.branch_id=p_branch and p.user_id=p_owner)))
$$;
revoke all on function public.crm_r12_can_write(smallint,uuid) from public,anon;
grant execute on function public.crm_r12_can_write(smallint,uuid) to authenticated;
-- Acceso a nuevas oportunidades de prospecto y sus tareas sin abrir el resto de las tablas.
drop policy if exists crm_r12_opp_read on public.crm_opportunities;
create policy crm_r12_opp_read on public.crm_opportunities for select to authenticated using (lead_id is not null and (public.crm_r12_can_write(branch_id,owner_id) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator')));
drop policy if exists crm_r12_opp_update on public.crm_opportunities;
create policy crm_r12_opp_update on public.crm_opportunities for update to authenticated using (lead_id is not null and public.crm_r12_can_write(branch_id,owner_id)) with check (lead_id is not null and public.crm_r12_can_write(branch_id,owner_id));
drop policy if exists crm_r12_task_read on public.crm_tasks;
create policy crm_r12_task_read on public.crm_tasks for select to authenticated using (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is not null and (public.crm_r12_can_write(o.branch_id,o.owner_id) or exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='coordinator'))));
drop policy if exists crm_r12_task_insert on public.crm_tasks;
create policy crm_r12_task_insert on public.crm_tasks for insert to authenticated with check (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is not null and o.owner_id=assigned_to and o.branch_id=crm_tasks.branch_id and o.client_id is not distinct from crm_tasks.client_id and public.crm_r12_can_write(o.branch_id,o.owner_id)));
drop policy if exists crm_r12_task_update on public.crm_tasks;
create policy crm_r12_task_update on public.crm_tasks for update to authenticated using (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is not null and public.crm_r12_can_write(o.branch_id,o.owner_id))) with check (exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.lead_id is not null and o.owner_id=assigned_to and o.branch_id=crm_tasks.branch_id and o.client_id is not distinct from crm_tasks.client_id and public.crm_r12_can_write(o.branch_id,o.owner_id)));
-- Alta transaccional. El trigger R6 conserva la próxima tarea sin convertir al prospecto.
create or replace function public.crm_r12_create_lead_opportunity(p_lead uuid,p_title text,p_branch smallint,p_owner uuid,p_pipeline text,p_amount numeric,p_next timestamptz,p_folio text,p_segment text) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.crm_leads%rowtype; v public.crm_opportunities%rowtype; lv public.crm_leads%rowtype; oid uuid; first_stage text;
begin
 if auth.uid() is null then raise exception 'Sesión requerida'; end if;
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 select * into l from public.crm_leads where id=p_lead for update;
 if not found or not public.crm_r12_can_write(l.branch_id,l.assigned_to) or not public.crm_r12_can_write(p_branch,p_owner) then raise exception 'Prospecto o asignación sin permiso'; end if;
 if not exists(select 1 from public.crm_branches where id=p_branch) or not exists(select 1 from public.crm_profiles p where p.user_id=p_owner and p.active and ((p.role='seller' and p.branch_id=p_branch) or (p.role='director' and p.user_id=auth.uid()))) then raise exception 'Responsable o sucursal inválidos'; end if;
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
-- Conversión anterior ya no es accesible por clientes de la API.
revoke execute on function public.crm_r5_convert_lead(uuid) from public,anon,authenticated;
-- Cierre atómico. Conserva todas las oportunidades y tareas del contacto, incluso las abiertas.
create or replace function public.crm_r12_close_paid(p_opp uuid,p_folio text,p_paid boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare o public.crm_opportunities%rowtype; l public.crm_leads%rowtype; cid uuid;
begin
 if auth.uid() is null or p_paid is distinct from true or nullif(trim(p_folio),'') is null then raise exception 'Confirma pago y folio Microsip'; end if;
 -- Orden de bloqueo: identidad comercial, prospecto, oportunidad.
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 select * into o from public.crm_opportunities where id=p_opp;
 if not found or not public.crm_r12_can_write(o.branch_id,o.owner_id) then raise exception 'Oportunidad sin permiso'; end if;
 if o.lead_id is not null then select * into l from public.crm_leads where id=o.lead_id for update; if not found then raise exception 'Prospecto no disponible'; end if; end if;
 select * into o from public.crm_opportunities where id=p_opp for update;
 if not found or o.status<>'open' or not public.crm_r12_can_write(o.branch_id,o.owner_id) then raise exception 'Oportunidad no abierta o sin permiso'; end if;
 cid:=o.client_id;
 if o.lead_id is not null then
  cid:=coalesce(l.client_id,cid);
  if cid is null then
   if l.segment is null then raise exception 'Completa el segmento del prospecto antes de cerrar la primera venta'; end if;
   insert into public.crm_clients(full_name,phone,email,rfc,source_branch_id,source,company,segment,referred_by_client_id,referred_by_name,treatment,secondary_phone,job_title,region,municipality,postal_code,address,website,instagram,birthday,preferred_channel,commercial_potential,notes) values(l.full_name,l.phone,l.email,l.rfc,l.branch_id,l.source,l.company,l.segment,l.referred_by_client_id,l.referred_by_name,l.treatment,l.secondary_phone,l.job_title,l.region,l.municipality,l.postal_code,l.address,l.website,l.instagram,l.birthday,l.preferred_channel,l.commercial_potential,l.notes) returning id into cid;
  end if;
  update public.crm_leads set status='Convertido',client_id=cid where id=l.id;
  update public.crm_opportunities set client_id=cid where lead_id=l.id and client_id is null;
  update public.crm_tasks set client_id=cid where opportunity_id in(select id from public.crm_opportunities where lead_id=l.id) and client_id is null;
 end if;
 if cid is null then raise exception 'Contacto no disponible'; end if;
 update public.crm_opportunities set client_id=cid,status='won',stage='Resultado',probability=100,microsip_folio=trim(p_folio),microsip_sale_confirmed=true,payment_confirmed_at=now() where id=p_opp;
 return cid;
end $$;
revoke all on function public.crm_r12_close_paid(uuid,text,boolean) from public,anon;
grant execute on function public.crm_r12_close_paid(uuid,text,boolean) to authenticated;
-- Impide cierre directo sin confirmación registrada, conservando ventas históricas.
create or replace function public.crm_r12_paid_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') then
  if tg_op='INSERT' then
   if new.lead_id is not null or new.payment_confirmed_at is not null or new.status='won' then raise exception 'Utiliza el flujo autorizado R12'; end if;
  elsif new.lead_id is distinct from old.lead_id or new.payment_confirmed_at is distinct from old.payment_confirmed_at or (old.lead_id is not null and new.client_id is distinct from old.client_id) or (new.status='won' and old.status is distinct from new.status) then
   raise exception 'Utiliza el flujo autorizado R12';
  end if;
 end if;
 if new.status='won' and (tg_op='INSERT' or old.status is distinct from new.status) then
  if new.payment_confirmed_at is null or new.client_id is null or new.microsip_sale_confirmed is distinct from true or nullif(trim(new.microsip_folio),'') is null then raise exception 'Usa el cierre de venta pagada'; end if;
  if new.lead_id is not null and not exists(select 1 from public.crm_leads l where l.id=new.lead_id and l.client_id=new.client_id) then raise exception 'Prospecto aún no convertido por cierre pagado'; end if;
 end if;
 return new;
end $$;
drop trigger if exists crm_r12_paid_guard on public.crm_opportunities;
create trigger crm_r12_paid_guard before insert or update on public.crm_opportunities for each row execute function public.crm_r12_paid_guard();
-- Impide conversión directa desde el navegador, incluso con políticas antiguas.
create or replace function public.crm_r12_lead_conversion_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') then
  if tg_op='INSERT' then
   if new.client_id is not null or new.status='Convertido' then raise exception 'La conversión requiere una venta pagada'; end if;
  elsif new.client_id is distinct from old.client_id or (new.status='Convertido' and old.status is distinct from new.status) then
   raise exception 'La conversión requiere una venta pagada';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists crm_r12_lead_conversion_guard on public.crm_leads;
create trigger crm_r12_lead_conversion_guard before insert or update on public.crm_leads for each row execute function public.crm_r12_lead_conversion_guard();
commit;
notify pgrst,'reload schema';
-- Diagnóstico no destructivo: antiguos prospectos convertidos sin venta ganada visible.
select l.id,l.full_name,l.client_id from public.crm_leads l where l.client_id is not null and not exists(select 1 from public.crm_opportunities o where o.client_id=l.client_id and o.status='won');
