begin;
create or replace function public.crm_r17_action(p_query text,p_id uuid,p_kind text,p_action text,p_branch smallint,p_owner uuid,p_opp uuid,p_notes text,p_title text,p_pipeline text,p_amount numeric,p_next timestamptz,p_segment text) returns uuid language plpgsql security definer set search_path='' as $$
declare m jsonb; o public.crm_opportunities%rowtype; v public.crm_opportunities%rowtype; l public.crm_leads%rowtype; lv public.crm_leads%rowtype; origin smallint; original uuid; lid uuid; cid uuid; oid uuid; eid uuid; first_stage text;
begin
 if not public.crm_r12_can_write(p_branch,p_owner) or not exists(select 1 from public.crm_profiles p where p.user_id=p_owner and p.active and ((p.role in ('seller','manager') and p.branch_id=p_branch) or (p.role='director' and p.user_id=auth.uid()))) then raise exception 'Responsable sin permiso'; end if;
 if p_action is null or p_kind is null or p_action not in ('atencion','nueva','transferencia') or p_kind not in ('lead','client') or length(trim(coalesce(p_notes,''))) not between 1 and 2000 then raise exception 'Completa la acción y el motivo'; end if;
 perform pg_catalog.pg_advisory_xact_lock(527105,5);
 select x into m from jsonb_array_elements(public.crm_r17_lookup(p_query)) x where x->>'id'=p_id::text and x->>'kind'=p_kind and (x->>'verified')::boolean;
 if m is null then raise exception 'Confirma identidad con teléfono, correo o RFC exactos; vuelve a buscar si se convirtió'; end if;
 if p_kind='lead' then select * into l from public.crm_leads where id=p_id for update; lid:=l.id; origin:=l.branch_id; original:=l.assigned_to; else select id,source_branch_id,created_by into cid,origin,original from public.crm_clients where id=p_id; end if;
 if origin is null then raise exception 'Contacto sin sucursal de origen: consulta a Dirección'; end if;
 if p_action in ('atencion','transferencia') and p_opp is null then
  o.branch_id:=origin; o.owner_id:=original;
 elsif p_action in ('atencion','transferencia') then
  select * into o from public.crm_opportunities where id=p_opp and status='open' and ((lid is not null and lead_id=lid) or (cid is not null and client_id=cid));
  if not found then raise exception 'Selecciona una oportunidad abierta del contacto'; end if;
  oid:=o.id;
 else
  first_stage:=case p_pipeline when 'materiales' then 'Nuevo' when 'instala' then 'Solicitud' when 'proyectos' then 'Proyecto detectado' end;
  if first_stage is null or length(trim(coalesce(p_title,''))) not between 1 and 200 or p_amount is null or p_amount<0 or p_next is null or p_next<now()-interval '1 day' then raise exception 'Completa los datos de la oportunidad'; end if;
  if exists(select 1 from public.crm_opportunities where status='open' and ((lid is not null and lead_id=lid) or (cid is not null and client_id=cid)) and pipeline::text=p_pipeline and public.crm_r5_name(title)=public.crm_r5_name(p_title)) then raise exception 'Ya existe una oportunidad abierta con ese título y proceso'; end if;
  if lid is not null and l.segment is null then
   if p_segment not in ('Decorador','Contratista','Comerciante','Hotel / Restaurante','Empresa corporativa','Gobierno / Institución','Otro','Arquitecto / despacho','Diseñador de interiores','Constructora / desarrollador','Instalador','Distribuidor','Cliente final') or p_segment is null then raise exception 'Selecciona segmento'; end if;
   lv:=jsonb_populate_record(null::public.crm_leads,jsonb_build_object('segment',p_segment)); update public.crm_leads set segment=lv.segment where id=lid;
  end if;
  v:=jsonb_populate_record(null::public.crm_opportunities,jsonb_build_object('pipeline',p_pipeline,'stage',first_stage,'status','open'));
  insert into public.crm_opportunities(title,lead_id,client_id,branch_id,owner_id,pipeline,stage,status,amount_mxn,probability,next_follow_up_at) values(trim(p_title),lid,cid,p_branch,p_owner,v.pipeline,v.stage,v.status,p_amount,15,p_next) returning id into oid;
  o.branch_id:=p_branch; o.owner_id:=p_owner;
 end if;
 insert into public.crm_r17_events(actor_id,actor_branch,origin_branch,origin_owner,target_branch,target_owner,contact_name,lead_id,client_id,opportunity_id,kind,notes) values(auth.uid(),p_branch,origin,original,o.branch_id,o.owner_id,m->>'name',lid,cid,oid,p_action,trim(p_notes)) returning id into eid;
 return eid;
end $$;
revoke all on function public.crm_r17_action(text,uuid,text,text,smallint,uuid,uuid,text,text,text,numeric,timestamptz,text) from public,anon;
grant execute on function public.crm_r17_action(text,uuid,text,text,smallint,uuid,uuid,text,text,text,numeric,timestamptz,text) to authenticated;

create or replace function public.crm_r18_shared() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from (
 select distinct on (e.lead_id,e.client_id) e.contact_name as name,b.name as branch,e.kind,e.created_at as last_at
 from public.crm_r17_events e join public.crm_profiles p on p.user_id=auth.uid() and p.active
 left join public.crm_branches b on b.id=e.origin_branch
 where e.actor_branch<>e.origin_branch and (p.role='director' or (p.role='manager' and p.branch_id=e.actor_branch) or (p.role='seller' and p.user_id=e.actor_id))
 order by e.lead_id,e.client_id,e.created_at desc limit 200
 ) x
$$;
revoke all on function public.crm_r18_shared() from public,anon;
grant execute on function public.crm_r18_shared() to authenticated;
commit;
notify pgrst,'reload schema';
select proname from pg_proc where pronamespace='public'::regnamespace and proname in ('crm_r17_action','crm_r18_shared');
