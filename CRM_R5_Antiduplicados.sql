-- R5: ejecutar en el proyecto CRM. No borra ni fusiona registros.
begin;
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
commit;
notify pgrst,'reload schema';
