begin;
-- Sustituye el disparador R31: una tarea por venta pagada, a siete días.
create or replace function public.crm_r31_postventa() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='won' and new.microsip_sale_confirmed is true and new.payment_confirmed_at is not null then
  if not exists(select 1 from public.crm_tasks where opportunity_id=new.id and description in ('R31: seguimiento de posventa automático.','R31.13: seguimiento de posventa automático. Enviar mensaje al cliente para confirmar satisfacción y detectar incidencias.')) then
   insert into public.crm_tasks(title,branch_id,assigned_to,opportunity_id,client_id,due_at,priority,status,description)
   values('Posventa: '||new.title,new.branch_id,new.owner_id,new.id,new.client_id,new.payment_confirmed_at+interval '7 days','Media','Pendiente','R31.13: seguimiento de posventa automático. Enviar mensaje al cliente para confirmar satisfacción y detectar incidencias.');
  end if;
 end if;
 return new;
end $$;
revoke all on function public.crm_r31_postventa() from public,anon,authenticated;
drop trigger if exists crm_r31_postventa on public.crm_opportunities;
create trigger crm_r31_postventa after insert or update on public.crm_opportunities for each row execute function public.crm_r31_postventa();
-- Ajusta únicamente tareas automáticas anteriores pendientes, no las completadas.
update public.crm_tasks t set due_at=o.payment_confirmed_at+interval '7 days',description='R31.13: seguimiento de posventa automático. Enviar mensaje al cliente para confirmar satisfacción y detectar incidencias.'
from public.crm_opportunities o where t.opportunity_id=o.id and t.description='R31: seguimiento de posventa automático.' and t.status='Pendiente' and o.status='won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at is not null;
commit;
notify pgrst,'reload schema';
