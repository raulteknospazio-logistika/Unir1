begin;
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
commit;
notify pgrst,'reload schema';
