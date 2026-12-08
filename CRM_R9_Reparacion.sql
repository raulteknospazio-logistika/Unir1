-- R9: reparar columnas y restaurar las protecciones R5/R6 en una transacción.
-- Ejecutar SOLO en Supabase > proyecto CRM. Hacer respaldo previo.
-- No elimina registros, no altera RLS, no modifica autenticación.
begin;
-- R5: ejecutar en el proyecto CRM. No borra ni fusiona registros.

alter table public.crm_clients add column if not exists referred_by_client_id uuid references public.crm_clients(id) on delete set null, add column if not exists referred_by_name text, add column if not exists rfc text;
alter table public.crm_leads add column if not exists referred_by_client_id uuid references public.crm_clients(id) on delete set null, add column if not exists referred_by_name text, add column if not exists rfc text;
create index if not exists crm_clients_referrer_idx on public.crm_clients(referred_by_client_id);
create index if not exists crm_leads_referrer_idx on public.crm_leads(referred_by_client_id);
create or replace function public.crm_r5_name(v text) returns text language sql immutable set search_path='' as $$ select nullif(trim(regexp_replace(translate(lower(coalesce(v,'')), 'áéíóúüñ','aeiouun'),'[[:space:]]+',' ','g')),'') $$;
create or replace function public.crm_r5_phone(v text) returns text language sql immutable set search_path='' as $$ select nullif(case when length(d)=13 and left(d,3)='521' then right(d,10) when length(d)=12 and left(d,2)='52' then right(d,10) else d end,'') from (select regexp_replace(coalesce(v,''),'[^0-9]','','g') d) s $$;
create or replace function public.crm_r5_email(v text) returns text language sql immutable set search_path='' as $$ select nullif(lower(trim(v)),'') $$;
create or replace function public.crm_r5_rfc(v text) returns text language sql immutable set search_path='' as $$ select case when r in ('','XAXX010101000','XEXX010101000') then null else r end from (select upper(regexp_replace(coalesce(v,''),'[[:space:]-]','','g')) r) s $$;
-- Serializa cambios de identidad comercial, incluso entre sucursales y tablas.
create or replace function public.crm_r5_lock() returns trigger language plpgsql set search_path='' as $$ begin perform pg_catalog.pg_advisory_xact_lock(527105,5); return new; end $$;
-- La comprobación global no expone fichas ajenas: solo devuelve el campo coincidente.
create or replace function public.crm_r5_check() returns trigger language plpgsql security definer set search_path='' as $$
declare n text; p text; e text; r text; conflict_field text; current_row record;
begin
  -- Leer estado final para conversiones atómicas y actualizaciones sucesivas.
  if tg_table_name='crm_clients' then select id,full_name,phone,email,rfc into current_row from public.crm_clients where id=new.id;
  else select id,full_name,phone,email,rfc into current_row from public.crm_leads where id=new.id and client_id is null; end if;
  if not found then return null; end if;
  n:=public.crm_r5_name(current_row.full_name); p:=public.crm_r5_phone(current_row.phone); e:=public.crm_r5_email(current_row.email); r:=public.crm_r5_rfc(current_row.rfc);
  if tg_op='UPDATE' then
    if n is not distinct from public.crm_r5_name(old.full_name) then n:=null; end if;
    if p is not distinct from public.crm_r5_phone(old.phone) then p:=null; end if;
    if e is not distinct from public.crm_r5_email(old.email) then e:=null; end if;
    if r is not distinct from public.crm_r5_rfc(old.rfc) then r:=null; end if;
  end if;
  select case when n=public.crm_r5_name(full_name) then 'nombre' when p=public.crm_r5_phone(phone) then 'teléfono' when e=public.crm_r5_email(email) then 'correo' else 'RFC' end into conflict_field
  from (select id,full_name,phone,email,rfc,'crm_clients' as kind from public.crm_clients union all select id,full_name,phone,email,rfc,'crm_leads' from public.crm_leads where client_id is null) d
  where not (kind=tg_table_name and id=new.id) and (n=public.crm_r5_name(full_name) or p=public.crm_r5_phone(phone) or e=public.crm_r5_email(email) or r=public.crm_r5_rfc(rfc)) limit 1;
  if found then raise exception using errcode='23505',message='Registro duplicado: ya existe una coincidencia de '||conflict_field||'. Consulta el registro existente con Dirección.'; end if;
  return null;
end $$;
revoke all on function public.crm_r5_check() from public,anon,authenticated;
drop trigger if exists crm_r5_lock on public.crm_clients;
create trigger crm_r5_lock before insert or update on public.crm_clients for each row execute function public.crm_r5_lock();
drop trigger if exists crm_r5_lock on public.crm_leads;
create trigger crm_r5_lock before insert or update on public.crm_leads for each row execute function public.crm_r5_lock();
drop trigger if exists crm_r5_check on public.crm_clients;
create constraint trigger crm_r5_check after insert or update on public.crm_clients deferrable initially deferred for each row execute function public.crm_r5_check();
drop trigger if exists crm_r5_check on public.crm_leads;
create constraint trigger crm_r5_check after insert or update on public.crm_leads deferrable initially deferred for each row execute function public.crm_r5_check();
-- Conversión en una sola transacción, con los permisos RLS del usuario.
create or replace function public.crm_r5_convert_lead(lead_id uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare l public.crm_leads%rowtype; cid uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 select * into l from public.crm_leads where id=lead_id for update;
 if not found or l.client_id is not null then raise exception 'Prospecto no disponible o ya convertido.'; end if;
 insert into public.crm_clients(full_name,phone,email,rfc,source_branch_id,source,company,segment,referred_by_client_id,referred_by_name) values(l.full_name,l.phone,l.email,l.rfc,l.branch_id,l.source,l.company,l.segment,l.referred_by_client_id,l.referred_by_name) returning id into cid;
 update public.crm_leads set status='Convertido',client_id=cid where id=lead_id and client_id is null;
 if not found then raise exception 'No se pudo vincular el prospecto. No se guardó ningún cliente.'; end if;
 return cid;
end $$;
revoke all on function public.crm_r5_convert_lead(uuid) from public,anon;
grant execute on function public.crm_r5_convert_lead(uuid) to authenticated;



alter table public.crm_clients add column if not exists treatment text, add column if not exists secondary_phone text, add column if not exists job_title text, add column if not exists region text, add column if not exists municipality text, add column if not exists postal_code text, add column if not exists address text, add column if not exists website text, add column if not exists instagram text, add column if not exists birthday text, add column if not exists preferred_channel text, add column if not exists commercial_potential text, add column if not exists notes text;
alter table public.crm_leads add column if not exists treatment text, add column if not exists secondary_phone text, add column if not exists job_title text, add column if not exists region text, add column if not exists municipality text, add column if not exists postal_code text, add column if not exists address text, add column if not exists website text, add column if not exists instagram text, add column if not exists birthday text, add column if not exists preferred_channel text, add column if not exists commercial_potential text, add column if not exists notes text;
alter table public.crm_opportunities add column if not exists last_contact_at timestamptz;
alter table public.crm_tasks add column if not exists contact_result text, add column if not exists contact_channel text;
-- Reutiliza RLS existente. No se elevan privilegios.
create or replace function public.crm_r6_schedule() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status='open' then
  if new.next_follow_up_at is null then raise exception 'Se requiere próxima acción.'; end if;
  if not exists(select 1 from public.crm_tasks where opportunity_id=new.id and status<>'Terminada' and contact_result is null and due_at=new.next_follow_up_at) then
   insert into public.crm_tasks(title,branch_id,assigned_to,opportunity_id,client_id,due_at,priority,status,description) values('Seguimiento: '||new.title,new.branch_id,new.owner_id,new.id,new.client_id,new.next_follow_up_at,'Media','Pendiente','Próxima acción comercial obligatoria.');
  end if;
 else
  update public.crm_tasks set status='Terminada',finished_at=now() where opportunity_id=new.id and status<>'Terminada' and description='Próxima acción comercial obligatoria.';
 end if;
 return new;
end $$;
drop trigger if exists crm_r6_schedule on public.crm_opportunities;
create trigger crm_r6_schedule after insert or update of next_follow_up_at,status on public.crm_opportunities for each row execute function public.crm_r6_schedule();
create or replace function public.crm_r6_followup(opp_id uuid,channel text,outcome text,notes text,next_at timestamptz) returns void language plpgsql security invoker set search_path='' as $$
declare o public.crm_opportunities%rowtype;
begin
 if auth.uid() is null then raise exception 'Sesión requerida'; end if;
 if nullif(trim(notes),'') is null or next_at is null or (next_at at time zone 'America/Mexico_City')::date < (now() at time zone 'America/Mexico_City')::date then raise exception 'Comentarios y próxima fecha vigente obligatorios'; end if;
 if channel is null or channel not in ('WhatsApp','Llamada','Correo','Visita') or outcome is null or outcome not in ('No contestó','Cliente interesado','Solicita seguimiento','Solicita cotización','Cotización enviada','En negociación','Visita programada','No interesado') then raise exception 'Resultado o medio inválido'; end if;
 select * into o from public.crm_opportunities where id=opp_id and status='open' for update;
 if not found then raise exception 'Oportunidad no disponible'; end if;
 if not exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and (p.role='director' or (p.role='manager' and p.branch_id=o.branch_id) or (p.role='seller' and p.user_id=o.owner_id and p.branch_id=o.branch_id))) then raise exception 'Sin permiso'; end if;
 update public.crm_tasks set status='Terminada',finished_at=now() where opportunity_id=o.id and status<>'Terminada' and description='Próxima acción comercial obligatoria.';
 insert into public.crm_tasks(title,branch_id,assigned_to,opportunity_id,client_id,due_at,priority,status,description,finished_at,contact_result,contact_channel) values('Contacto: '||o.title,o.branch_id,o.owner_id,o.id,o.client_id,now(),'Media','Terminada',notes,now(),outcome,channel);
 update public.crm_opportunities set last_contact_at=now(),next_follow_up_at=next_at where id=o.id;
 if not found then raise exception 'No se pudo actualizar oportunidad'; end if;
end $$;
revoke all on function public.crm_r6_followup(uuid,text,text,text,timestamptz) from public,anon;
grant execute on function public.crm_r6_followup(uuid,text,text,text,timestamptz) to authenticated;
create or replace function public.crm_r5_convert_lead(lead_id uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare l public.crm_leads%rowtype; cid uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 select * into l from public.crm_leads where id=lead_id for update;
 if not found or l.client_id is not null then raise exception 'Prospecto no disponible o ya convertido.'; end if;
 insert into public.crm_clients(full_name,phone,email,rfc,source_branch_id,source,company,segment,referred_by_client_id,referred_by_name,treatment,secondary_phone,job_title,region,municipality,postal_code,address,website,instagram,birthday,preferred_channel,commercial_potential,notes) values(l.full_name,l.phone,l.email,l.rfc,l.branch_id,l.source,l.company,l.segment,l.referred_by_client_id,l.referred_by_name,l.treatment,l.secondary_phone,l.job_title,l.region,l.municipality,l.postal_code,l.address,l.website,l.instagram,l.birthday,l.preferred_channel,l.commercial_potential,l.notes) returning id into cid;
 update public.crm_leads set status='Convertido',client_id=cid where id=lead_id and client_id is null;
 if not found then raise exception 'No se pudo vincular el prospecto. No se guardó ningún cliente.'; end if;
 return cid;
end $$;
revoke all on function public.crm_r5_convert_lead(uuid) from public,anon;
grant execute on function public.crm_r5_convert_lead(uuid) to authenticated;


-- Prospecto inicial sin clasificación; debe clasificarse antes de convertirse.
alter table public.crm_leads alter column segment drop not null;
commit;
notify pgrst, 'reload schema';

-- Verificación de solo lectura.
select table_name,column_name,data_type from information_schema.columns where table_schema='public' and table_name in ('crm_leads','crm_clients') and column_name in ('rfc','birthday','segment') order by table_name,column_name;
