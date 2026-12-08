begin;
create or replace function public.crm_r28_surface_access(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_r26_entries e where e.kind='superficie' and e.id::text=split_part(p_path,'/',2) and split_part(p_path,'/',1)='surface' and public.crm_r26_access(e.opportunity_id)) and p_path ~ '^surface/[0-9a-f-]{36}/(antes/[1-5]|render/1|despues/1)$';
$$;
revoke all on function public.crm_r28_surface_access(text) from public,anon;
grant execute on function public.crm_r28_surface_access(text) to authenticated;
drop policy if exists r28_surface_read on storage.objects;
create policy r28_surface_read on storage.objects for select to authenticated using(bucket_id='crm-r25-docs' and public.crm_r28_surface_access(name));
drop policy if exists r28_surface_insert on storage.objects;
create policy r28_surface_insert on storage.objects for insert to authenticated with check(bucket_id='crm-r25-docs' and public.crm_r28_surface_access(name) and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp'));
drop policy if exists r28_surface_update on storage.objects;
create policy r28_surface_update on storage.objects for update to authenticated using(bucket_id='crm-r25-docs' and public.crm_r28_surface_access(name)) with check(bucket_id='crm-r25-docs' and public.crm_r28_surface_access(name) and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp'));
create or replace function public.crm_r28_edit_surface(p_id uuid,p_title text,p_material text,p_width numeric,p_height numeric,p_deduction numeric,p_waste numeric,p_notes text) returns void language plpgsql security definer set search_path='' as $$
declare oldrow public.crm_r26_entries%rowtype;
begin
 select * into oldrow from public.crm_r26_entries where id=p_id and kind='superficie' for update;
 if not found or not public.crm_r26_access(oldrow.opportunity_id) then raise exception 'Superficie no disponible'; end if;
 update public.crm_r26_entries set title=trim(p_title),material=p_material,width_m=p_width,height_m=p_height,deduction_m2=p_deduction,waste_pct=p_waste,notes=coalesce(p_notes,'') where id=p_id;
 insert into public.crm_r26_entries(opportunity_id,author_id,kind,title,notes) values(oldrow.opportunity_id,auth.uid(),'nota','Superficie editada',left(oldrow.title||' · Medidas anteriores: '||oldrow.width_m||' × '||oldrow.height_m||' m; descuento: '||oldrow.deduction_m2||'; desperdicio: '||oldrow.waste_pct||'% · Material anterior: '||coalesce(oldrow.material,'')||' · Notas anteriores: '||oldrow.notes,5000));
end $$;
revoke all on function public.crm_r28_edit_surface(uuid,text,text,numeric,numeric,numeric,numeric,text) from public,anon;
grant execute on function public.crm_r28_edit_surface(uuid,text,text,numeric,numeric,numeric,numeric,text) to authenticated;
commit;
notify pgrst,'reload schema';
select to_regprocedure('public.crm_r28_edit_surface(uuid,text,text,numeric,numeric,numeric,numeric,text)') as edicion, to_regprocedure('public.crm_r28_surface_access(text)') as acceso;
