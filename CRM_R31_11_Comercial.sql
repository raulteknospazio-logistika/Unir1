begin;
-- Requiere R31.9 y R31.10 aplicadas. No modifica etapas ni ventas históricas.
create or replace function public.crm_r319_status(p_id uuid,p_action text,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.crm_profiles%rowtype; c public.crm_clients%rowtype; why text:=trim(coalesce(p_reason,''));
begin
 select * into a from public.crm_profiles where user_id=auth.uid() and active;
 if not found or a.role not in ('director','manager') then raise exception 'Sin permiso'; end if;
 if p_action is null or p_action not in ('cancel','archive','restore') or length(why)<3 or length(why)>1000 then raise exception 'Motivo o acción inválida'; end if;
 select * into c from public.crm_clients where id=p_id for update;
 if not found then raise exception 'Cliente no disponible'; end if;
 if p_action='cancel' then
  if a.role='director' or a.branch_id is distinct from c.source_branch_id then raise exception 'Solo la sucursal de origen y el responsable autorizado pueden cancelar'; end if;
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

create or replace function public.crm_r3111_normalize() returns trigger language plpgsql set search_path='' as $$
begin
 new.full_name:=upper(trim(regexp_replace(new.full_name,'[[:space:]]+',' ','g')));
 new.company:=upper(trim(regexp_replace(new.company,'[[:space:]]+',' ','g')));
 new.rfc:=nullif(upper(regexp_replace(coalesce(new.rfc,''),'[[:space:]-]','','g')),'');
 new.email:=lower(trim(new.email));
 if tg_op='INSERT' then
  if new.rfc is not null and new.rfc !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' then raise exception 'RFC inválido'; end if;
 elsif new.rfc is distinct from nullif(upper(regexp_replace(coalesce(old.rfc,''),'[[:space:]-]','','g')),'') then
  if new.rfc is not null and new.rfc !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' then raise exception 'RFC inválido'; end if;
 end if;
 return new;
end $$;
drop trigger if exists crm_r3111_normalize on public.crm_clients;
create trigger crm_r3111_normalize before insert or update of full_name,company,rfc,email on public.crm_clients for each row execute function public.crm_r3111_normalize();
update public.crm_clients set full_name=full_name,company=company,rfc=rfc,email=email where full_name is distinct from upper(trim(regexp_replace(full_name,'[[:space:]]+',' ','g'))) or company is distinct from upper(trim(regexp_replace(company,'[[:space:]]+',' ','g'))) or rfc is distinct from nullif(upper(regexp_replace(coalesce(rfc,''),'[[:space:]-]','','g')),'') or email is distinct from lower(trim(email));
drop trigger if exists crm_r3111_normalize on public.crm_leads;
create trigger crm_r3111_normalize before insert or update of full_name,company,rfc,email on public.crm_leads for each row execute function public.crm_r3111_normalize();
update public.crm_leads set full_name=full_name,company=company,rfc=rfc,email=email where full_name is distinct from upper(trim(regexp_replace(full_name,'[[:space:]]+',' ','g'))) or company is distinct from upper(trim(regexp_replace(company,'[[:space:]]+',' ','g'))) or rfc is distinct from nullif(upper(regexp_replace(coalesce(rfc,''),'[[:space:]-]','','g')),'') or email is distinct from lower(trim(email));
commit;
notify pgrst,'reload schema';
