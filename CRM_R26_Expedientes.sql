begin;
create or replace function public.crm_r26_access(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_opportunities o where o.id=p_id and public.crm_r12_can_write(o.branch_id,o.owner_id));
$$;
revoke all on function public.crm_r26_access(uuid) from public,anon;
grant execute on function public.crm_r26_access(uuid) to authenticated;
create table if not exists public.crm_r26_entries (
 id uuid primary key default gen_random_uuid(), opportunity_id uuid not null references public.crm_opportunities(id),
 author_id uuid default auth.uid(), created_at timestamptz not null default now(), kind text not null check(kind in ('nota','superficie','visita','etapa','contacto')),
 title text not null check(length(title) between 1 and 250), notes text not null default '' check(length(notes)<=5000), visit_date date, material text,
 width_m numeric, height_m numeric, deduction_m2 numeric, waste_pct numeric,
 check(kind<>'superficie' or (width_m is not null and height_m is not null and deduction_m2 is not null and waste_pct is not null and width_m>0 and width_m<=10000 and height_m>0 and height_m<=10000 and deduction_m2>=0 and deduction_m2<=width_m*height_m and waste_pct between 0 and 100))
);
create index if not exists crm_r26_entries_opp on public.crm_r26_entries(opportunity_id,created_at desc);
alter table public.crm_r26_entries enable row level security;
revoke all on public.crm_r26_entries from anon,authenticated;
grant select on public.crm_r26_entries to authenticated;
grant insert(opportunity_id,kind,title,notes,visit_date,material,width_m,height_m,deduction_m2,waste_pct) on public.crm_r26_entries to authenticated;
drop policy if exists r26_read on public.crm_r26_entries;
create policy r26_read on public.crm_r26_entries for select to authenticated using(public.crm_r26_access(opportunity_id));
drop policy if exists r26_insert on public.crm_r26_entries;
create policy r26_insert on public.crm_r26_entries for insert to authenticated with check(author_id=auth.uid() and kind in ('nota','superficie','visita') and public.crm_r26_access(opportunity_id));
create or replace function public.crm_r26_stage_log() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.stage is distinct from new.stage or old.status is distinct from new.status then
 insert into public.crm_r26_entries(opportunity_id,author_id,kind,title,notes) values(new.id,auth.uid(),'etapa','Cambio de etapa',old.stage::text||' → '||new.stage::text||' ('||new.status::text||')');
 end if;
 if old.next_follow_up_at is distinct from new.next_follow_up_at and new.next_follow_up_at is not null then
 insert into public.crm_r26_entries(opportunity_id,author_id,kind,title,notes,visit_date) values(new.id,auth.uid(),'contacto','Seguimiento programado','Fecha de próxima acción actualizada',(new.next_follow_up_at at time zone 'America/Mexico_City')::date);
 end if;
 return new;
end $$;
revoke all on function public.crm_r26_stage_log() from public,anon,authenticated;
drop trigger if exists crm_r26_stage_log on public.crm_opportunities;
create trigger crm_r26_stage_log after update on public.crm_opportunities for each row execute function public.crm_r26_stage_log();
create or replace function public.crm_r26_storage_access(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_opportunities o where split_part(p_path,'/',1)='opportunity' and o.id::text=split_part(p_path,'/',2) and public.crm_r12_can_write(o.branch_id,o.owner_id));
$$;
revoke all on function public.crm_r26_storage_access(text) from public,anon;
grant execute on function public.crm_r26_storage_access(text) to authenticated;
drop policy if exists r26_docs_read on storage.objects;
create policy r26_docs_read on storage.objects for select to authenticated using(bucket_id='crm-r25-docs' and public.crm_r26_storage_access(name));
drop policy if exists r26_docs_upload on storage.objects;
create policy r26_docs_upload on storage.objects for insert to authenticated with check(bucket_id='crm-r25-docs' and public.crm_r26_storage_access(name) and array_length(string_to_array(name,'/'),1)=4 and split_part(name,'/',3) in ('Cotizacion','Render','Foto','Plano','Levantamiento','Contrato','Pago','Ficha','Otro'));
commit;
notify pgrst,'reload schema';
select to_regclass('public.crm_r26_entries') as tabla, to_regprocedure('public.crm_r26_access(uuid)') as permiso;
