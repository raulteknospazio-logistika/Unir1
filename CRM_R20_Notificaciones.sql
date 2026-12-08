begin;
alter table public.crm_r17_events add column if not exists contact_channel text, add column if not exists contact_result text, add column if not exists next_follow_up_at timestamptz;
create table if not exists public.crm_r20_reads(event_id uuid not null references public.crm_r17_events(id) on delete cascade,user_id uuid not null,read_at timestamptz not null default now(),primary key(event_id,user_id));
alter table public.crm_r20_reads enable row level security;
revoke all on public.crm_r20_reads from public,anon,authenticated;
-- Recipients: original owner, selected opportunity owner, current open opportunity owners in origin, origin manager and direction. Sender sees own activity but receives no unread alert.
create or replace function public.crm_r20_events() returns jsonb language sql stable security definer set search_path='' as $$
 with visible as (
 select e.*,coalesce(a.full_name,'Usuario') actor_name,coalesce(b.name,'Sucursal') actor_branch_name,
 (e.actor_id<>p.user_id and (p.role='director' or (p.role='manager' and p.branch_id in(e.origin_branch,e.target_branch)) or (p.role in('seller','manager') and (p.user_id in(e.origin_owner,e.target_owner) or exists(select 1 from public.crm_opportunities o where o.owner_id=p.user_id and o.status='open' and o.branch_id=e.origin_branch and ((e.client_id is not null and o.client_id=e.client_id) or (e.lead_id is not null and o.lead_id=e.lead_id))))))) as incoming,
 r.read_at
 from public.crm_r17_events e join public.crm_profiles p on p.user_id=auth.uid() and p.active and p.role in('director','manager','seller')
 left join public.crm_profiles a on a.user_id=e.actor_id left join public.crm_branches b on b.id=e.actor_branch left join public.crm_r20_reads r on r.event_id=e.id and r.user_id=p.user_id
 ), limited as (select * from visible where incoming or actor_id=auth.uid() order by created_at desc limit 200)
 select jsonb_build_object('unread',(select count(*) from visible where incoming and read_at is null),'rows',coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc) from limited l),'[]'::jsonb));
$$;
revoke all on function public.crm_r20_events() from public,anon;
grant execute on function public.crm_r20_events() to authenticated;
create or replace function public.crm_r20_read(p_event uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from jsonb_array_elements(public.crm_r20_events()->'rows') x where x->>'id'=p_event::text and (x->>'incoming')::boolean) then raise exception 'Aviso no disponible'; end if;
 insert into public.crm_r20_reads(event_id,user_id) values(p_event,auth.uid()) on conflict do nothing;
end $$;
revoke all on function public.crm_r20_read(uuid) from public,anon;
grant execute on function public.crm_r20_read(uuid) to authenticated;
-- Reuse R18 permissions and transactional action, enrich event in the same transaction.
create or replace function public.crm_r20_action(p_query text,p_id uuid,p_kind text,p_action text,p_branch smallint,p_owner uuid,p_opp uuid,p_notes text,p_title text,p_pipeline text,p_amount numeric,p_next timestamptz,p_segment text,p_channel text,p_result text) returns uuid language plpgsql security definer set search_path='' as $$
declare eid uuid;
begin
 if p_channel is not null and p_channel not in ('Llamada','WhatsApp','Visita','Correo','Otro') then raise exception 'Medio inválido'; end if;
 if p_result is not null and p_result not in ('Interesado','Solicita cotización','Agendó visita','Sin respuesta','Consulta resuelta','Otro') then raise exception 'Resultado inválido'; end if;
 eid:=public.crm_r17_action(p_query,p_id,p_kind,p_action,p_branch,p_owner,p_opp,p_notes,p_title,p_pipeline,p_amount,p_next,p_segment);
 update public.crm_r17_events set contact_channel=p_channel,contact_result=p_result,next_follow_up_at=p_next where id=eid and actor_id=auth.uid();
 return eid;
end $$;
revoke all on function public.crm_r20_action(text,uuid,text,text,smallint,uuid,uuid,text,text,text,numeric,timestamptz,text,text,text) from public,anon;
grant execute on function public.crm_r20_action(text,uuid,text,text,smallint,uuid,uuid,text,text,text,numeric,timestamptz,text,text,text) to authenticated;
commit;
notify pgrst,'reload schema';
select proname from pg_proc where pronamespace='public'::regnamespace and proname in ('crm_r20_events','crm_r20_read','crm_r20_action');
