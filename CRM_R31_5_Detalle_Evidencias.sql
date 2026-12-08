begin;
-- R31.5: cambios aditivos. No modifica las políticas de cartera R29.2.
alter table public.crm_opportunities add column if not exists r315_description text not null default '';
alter table public.crm_tasks add column if not exists r315_evidence text[] not null default '{}';
alter table public.crm_tasks add column if not exists r315_contact_author uuid;
grant select(r315_description), update(r315_description) on public.crm_opportunities to authenticated;
grant select(r315_evidence,r315_contact_author), insert(r315_evidence,r315_contact_author) on public.crm_tasks to authenticated;
-- Crear y guardar descripción en la misma transacción mediante RPC existentes.
create or replace function public.crm_r315_create_lead_opportunity(p_lead uuid,p_title text,p_branch smallint,p_owner uuid,p_pipeline text,p_amount numeric,p_next timestamptz,p_folio text,p_segment text,p_description text) returns uuid language plpgsql security invoker set search_path='' as $$
declare oid uuid;
begin
 if length(trim(coalesce(p_description,''))) not between 1 and 5000 then raise exception 'Detalle obligatorio (1 a 5000 caracteres)'; end if;
 oid:=public.crm_r12_create_lead_opportunity(p_lead,p_title,p_branch,p_owner,p_pipeline,p_amount,p_next,p_folio,p_segment);
 update public.crm_opportunities set r315_description=trim(p_description) where id=oid;
 if not found then raise exception 'No se pudo guardar el detalle'; end if;
 return oid;
end $$;
create or replace function public.crm_r315_create_client_opportunity(p_client uuid,p_title text,p_branch smallint,p_owner uuid,p_pipeline text,p_amount numeric,p_next timestamptz,p_folio text,p_description text) returns uuid language plpgsql security invoker set search_path='' as $$
declare oid uuid;
begin
 if length(trim(coalesce(p_description,''))) not between 1 and 5000 then raise exception 'Detalle obligatorio (1 a 5000 caracteres)'; end if;
 oid:=public.crm_r19_create_client_opportunity(p_client,p_title,p_branch,p_owner,p_pipeline,p_amount,p_next,p_folio);
 update public.crm_opportunities set r315_description=trim(p_description) where id=oid;
 if not found then raise exception 'No se pudo guardar el detalle'; end if;
 return oid;
end $$;
revoke all on function public.crm_r315_create_lead_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text,text,text) from public,anon;
revoke all on function public.crm_r315_create_client_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text,text) from public,anon;
grant execute on function public.crm_r315_create_lead_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text,text,text) to authenticated;
grant execute on function public.crm_r315_create_client_opportunity(uuid,text,smallint,uuid,text,numeric,timestamptz,text,text) to authenticated;
-- Ruta privada específica para evidencias, sin permitir acceso a otras sucursales.
drop policy if exists r315_evidence_upload on storage.objects;
create policy r315_evidence_upload on storage.objects for insert to authenticated with check (
 bucket_id='crm-r25-docs' and public.crm_r26_storage_access(name)
 and array_length(string_to_array(name,'/'),1)=4 and split_part(name,'/',3)='Seguimiento'
 and split_part(name,'/',4) ~ '^[0-9a-f-]{36}_[0-9]+_[A-Za-z0-9_.-]+$'
 and metadata->>'mimetype' in ('image/png','image/jpeg','image/webp','application/pdf')
);
-- Seguimiento y referencias de archivos se guardan en una única transacción.
-- Conserva la función R6 para clientes anteriores; no cambia sus reglas.
create or replace function public.crm_r315_followup(p_id uuid,p_opp uuid,p_channel text,p_outcome text,p_notes text,p_next timestamptz,p_evidence text[]) returns uuid language plpgsql security invoker set search_path='' as $$
declare o public.crm_opportunities%rowtype; v_path text; v_existing public.crm_tasks%rowtype;
begin
 if auth.uid() is null or p_id is null then raise exception 'Sesión requerida'; end if;
 select * into o from public.crm_opportunities where id=p_opp for update;
 if not found or not public.crm_r12_can_write(o.branch_id,o.owner_id) then raise exception 'Oportunidad sin permiso'; end if;
 select * into v_existing from public.crm_tasks where id=p_id;
 if found then
   if v_existing.opportunity_id=p_opp and v_existing.r315_contact_author=auth.uid() and v_existing.r315_evidence=coalesce(p_evidence,'{}') and v_existing.description=trim(p_notes) and v_existing.contact_channel=p_channel and v_existing.contact_result=p_outcome then return p_id; end if;
   raise exception 'Identificador de seguimiento en uso';
 end if;
 if o.status<>'open' then raise exception 'Oportunidad no abierta'; end if;
 if nullif(trim(p_notes),'') is null or p_next is null or (p_next at time zone 'America/Mexico_City')::date < (now() at time zone 'America/Mexico_City')::date then raise exception 'Comentarios y próxima fecha vigente obligatorios'; end if;
 if p_channel is null or p_channel not in ('WhatsApp','Llamada','Correo','Visita') or p_outcome is null or p_outcome not in ('No contestó','Cliente interesado','Solicita seguimiento','Solicita cotización','Cotización enviada','En negociación','Visita programada','No interesado') then raise exception 'Resultado o medio inválido'; end if;
 if coalesce(cardinality(p_evidence),0)>5 then raise exception 'Máximo cinco archivos'; end if;
 foreach v_path in array coalesce(p_evidence,'{}'::text[]) loop
   if v_path is null or split_part(v_path,'/',1)<>'opportunity' or split_part(v_path,'/',2)<>p_opp::text or split_part(v_path,'/',3)<>'Seguimiento' or array_length(string_to_array(v_path,'/'),1)<>4 or left(split_part(v_path,'/',4),37)<>p_id::text||'_'  then raise exception 'Ruta de evidencia inválida'; end if;
   if not exists(select 1 from storage.objects where bucket_id='crm-r25-docs' and name=v_path) then raise exception 'Archivo no disponible'; end if;
 end loop;
 update public.crm_tasks set status='Terminada',finished_at=now() where opportunity_id=o.id and status<>'Terminada' and description='Próxima acción comercial obligatoria.';
 insert into public.crm_tasks(id,title,branch_id,assigned_to,opportunity_id,client_id,due_at,priority,status,description,finished_at,contact_result,contact_channel,r315_evidence,r315_contact_author) values(p_id,'Contacto: '||o.title,o.branch_id,o.owner_id,o.id,o.client_id,now(),'Media','Terminada',trim(p_notes),now(),p_outcome,p_channel,coalesce(p_evidence,'{}'),auth.uid());
 update public.crm_opportunities set last_contact_at=now(),next_follow_up_at=p_next where id=o.id;
 if not found then raise exception 'No se pudo actualizar oportunidad'; end if;
 return p_id;
end $$;
revoke all on function public.crm_r315_followup(uuid,uuid,text,text,text,timestamptz,text[]) from public,anon;
grant execute on function public.crm_r315_followup(uuid,uuid,text,text,text,timestamptz,text[]) to authenticated;
commit;
notify pgrst,'reload schema';
