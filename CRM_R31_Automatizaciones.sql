begin;
-- No inventar fechas de etapas anteriores a esta migración.
alter table public.crm_opportunities add column if not exists r31_stage_at timestamptz;
create or replace function public.crm_r31_stage() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then new.r31_stage_at:=now();
 elsif new.stage is distinct from old.stage then new.r31_stage_at:=now();
 else new.r31_stage_at:=old.r31_stage_at; end if;
 return new;
end $$;
drop trigger if exists crm_r31_stage on public.crm_opportunities;
create trigger crm_r31_stage before insert or update on public.crm_opportunities for each row execute function public.crm_r31_stage();
-- Una tarea de posventa por oportunidad pagada. No genera tareas retroactivas.
create or replace function public.crm_r31_postventa() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='won' and new.microsip_sale_confirmed is true and new.payment_confirmed_at is not null and (old.status is distinct from new.status or old.microsip_sale_confirmed is distinct from new.microsip_sale_confirmed or old.payment_confirmed_at is distinct from new.payment_confirmed_at) then
  if not exists(select 1 from public.crm_tasks where opportunity_id=new.id and description='R31: seguimiento de posventa automático.') then
   insert into public.crm_tasks(title,branch_id,assigned_to,opportunity_id,client_id,due_at,priority,status,description) values('Posventa: '||new.title,new.branch_id,new.owner_id,new.id,new.client_id,now()+interval '3 days','Media','Pendiente','R31: seguimiento de posventa automático.');
  end if;
 end if;
 return new;
end $$;
revoke all on function public.crm_r31_postventa() from public,anon,authenticated;
drop trigger if exists crm_r31_postventa on public.crm_opportunities;
create trigger crm_r31_postventa after update on public.crm_opportunities for each row execute function public.crm_r31_postventa();
commit;
notify pgrst,'reload schema';
