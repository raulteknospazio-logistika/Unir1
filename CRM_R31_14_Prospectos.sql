begin;
alter table public.crm_leads add column if not exists r3114_expo text, add column if not exists r3114_products text[] not null default '{}', add column if not exists r3114_services text[] not null default '{}';
alter table public.crm_clients add column if not exists r3114_expo text, add column if not exists r3114_products text[] not null default '{}', add column if not exists r3114_services text[] not null default '{}';
-- Las validaciones se aplican a altas y cambios de los campos correspondientes;
-- los registros antiguos no se eliminan ni bloquean por cambios ajenos a estos campos.
create or replace function public.crm_r3114_validate_lead() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or new.full_name is distinct from old.full_name then
  if coalesce(trim(new.full_name),'') !~ '[^[:space:]]+[[:space:]]+[^[:space:]]+' then raise exception 'Captura nombre y al menos un apellido'; end if;
 end if;
 if tg_op='INSERT' or new.phone is distinct from old.phone then
  new.phone:=regexp_replace(coalesce(new.phone,''),'[^0-9]','','g');
  if length(new.phone)<>10 then raise exception 'El teléfono debe tener exactamente 10 dígitos'; end if;
 end if;
 if tg_op='INSERT' or new.source is distinct from old.source or new.r3114_expo is distinct from old.r3114_expo then
  if new.source='Expo / evento' and coalesce(trim(new.r3114_expo),'')='' then raise exception 'Indica en qué exposición se captó el prospecto'; end if;
 end if;
 if tg_op='INSERT' or new.assigned_to is distinct from old.assigned_to then
  if auth.uid() is not null and exists(select 1 from public.crm_profiles where user_id=new.assigned_to and role='director') and not exists(select 1 from public.crm_profiles where user_id=auth.uid() and role='director' and active) then raise exception 'Solo Dirección puede asignar prospectos a Dirección'; end if;
 end if;
 new.treatment:=upper(trim(new.treatment));
 return new;
end $$;
drop trigger if exists crm_r3114_validate_lead on public.crm_leads;
create trigger crm_r3114_validate_lead before insert or update of full_name,phone,source,r3114_expo,assigned_to,treatment on public.crm_leads for each row execute function public.crm_r3114_validate_lead();
create or replace function public.crm_r3114_copy_interests() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.client_id is not null and new.client_id is distinct from old.client_id then
  update public.crm_clients c set r3114_expo=coalesce(c.r3114_expo,new.r3114_expo),r3114_products=array(select distinct v from unnest(c.r3114_products||new.r3114_products) v),r3114_services=array(select distinct v from unnest(c.r3114_services||new.r3114_services) v) where c.id=new.client_id;
 end if;
 return new;
end $$;
drop trigger if exists crm_r3114_copy_interests on public.crm_leads;
create trigger crm_r3114_copy_interests after update of client_id on public.crm_leads for each row execute function public.crm_r3114_copy_interests();
commit;
notify pgrst,'reload schema';
