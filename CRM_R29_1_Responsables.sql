-- R29.1: directorio mínimo, limitado al ámbito autorizado. No modifica asignaciones.
begin;
create or replace function public.crm_r291_directory()
returns table(user_id uuid, full_name text, role text, branch_id smallint, active boolean)
language sql stable security definer set search_path='' as $$
 select p.user_id,p.full_name::text,p.role::text,p.branch_id::smallint,p.active
 from public.crm_profiles p
 join public.crm_profiles a on a.user_id=auth.uid() and a.active
 where a.role in ('director','coordinator')
 or (a.role in ('manager','seller') and (p.user_id=a.user_id or (p.branch_id=a.branch_id and p.role in ('manager','seller'))));
$$;
revoke all on function public.crm_r291_directory() from public,anon;
grant execute on function public.crm_r291_directory() to authenticated;
commit;
notify pgrst,'reload schema';
-- Diagnóstico para Dirección en SQL Editor: responsable registrado, sin cambiar datos.
select c.full_name as cliente,c.r29_owner_id as responsable_id,p.full_name as responsable,p.active as activo
from public.crm_clients c left join public.crm_profiles p on p.user_id=coalesce(c.r29_owner_id,c.created_by)
where upper(c.full_name) like '%DAVID%BARRANCO%';
