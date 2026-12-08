-- R23: ejecutar despues de R20. Respaldo previo. No elimina registros.
begin;
-- Un seguimiento inicial por prospecto nuevo, en la agenda existente R13.
create or replace function public.crm_r23_initial_lead() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.client_id is null and not exists(select 1 from public.crm_r13_activities a where a.lead_id=new.id and a.kind in ('agenda','contacto')) then
  insert into public.crm_r13_activities(lead_id,author_id,kind,notes,due_date)
  values(new.id,coalesce(auth.uid(),new.assigned_to),'agenda','Seguimiento inicial automático: contactar al prospecto.',(now() at time zone 'America/Mexico_City')::date);
 end if;
 return new;
end $$;
revoke all on function public.crm_r23_initial_lead() from public,anon,authenticated;
drop trigger if exists crm_r23_initial_lead on public.crm_leads;
create trigger crm_r23_initial_lead after insert on public.crm_leads for each row execute function public.crm_r23_initial_lead();
-- Al pasar a cotización/propuesta, conservar fecha futura o programar mañana.
create or replace function public.crm_r23_quote_due() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status='open' and new.stage is distinct from old.stage and new.stage::text in ('Cotizado en Microsip','Propuesta') and (new.next_follow_up_at is null or (new.next_follow_up_at at time zone 'America/Mexico_City')::date <= (now() at time zone 'America/Mexico_City')::date) then
  new.next_follow_up_at:=(((now() at time zone 'America/Mexico_City')::date+1)+time '12:00') at time zone 'America/Mexico_City';
 end if;
 return new;
end $$;
drop trigger if exists crm_r23_quote_due on public.crm_opportunities;
create trigger crm_r23_quote_due before update of stage on public.crm_opportunities for each row execute function public.crm_r23_quote_due();
-- Reutiliza el trigger R6 y sus permisos. Cierra únicamente tareas automáticas obsoletas.
create or replace function public.crm_r6_schedule() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status='open' then
  if new.next_follow_up_at is null then raise exception 'Se requiere próxima acción.'; end if;
  update public.crm_tasks set status='Terminada',finished_at=now() where opportunity_id=new.id and status<>'Terminada' and description='Próxima acción comercial obligatoria.' and (due_at is distinct from new.next_follow_up_at or assigned_to is distinct from new.owner_id or branch_id is distinct from new.branch_id);
  if not exists(select 1 from public.crm_tasks where opportunity_id=new.id and status<>'Terminada' and contact_result is null and due_at=new.next_follow_up_at and assigned_to=new.owner_id) then
   insert into public.crm_tasks(title,branch_id,assigned_to,opportunity_id,client_id,due_at,priority,status,description) values('Seguimiento: '||new.title,new.branch_id,new.owner_id,new.id,new.client_id,new.next_follow_up_at,'Media','Pendiente','Próxima acción comercial obligatoria.');
  end if;
 else
  update public.crm_tasks set status='Terminada',finished_at=now() where opportunity_id=new.id and status<>'Terminada' and description='Próxima acción comercial obligatoria.';
 end if;
 return new;
end $$;
drop trigger if exists crm_r6_schedule on public.crm_opportunities;
create trigger crm_r6_schedule after insert or update of next_follow_up_at,status,stage,owner_id,branch_id on public.crm_opportunities for each row execute function public.crm_r6_schedule();
commit;
notify pgrst,'reload schema';
select tgname as trigger_instalado from pg_trigger where tgname in ('crm_r23_initial_lead','crm_r23_quote_due','crm_r6_schedule') and not tgisinternal order by tgname;
