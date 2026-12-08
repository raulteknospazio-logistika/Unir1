begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('crm-r25-docs','crm-r25-docs',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']) on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.crm_r25_access(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_leads l where split_part(p_path,'/',1)='lead' and l.id::text=split_part(p_path,'/',2) and public.crm_r12_can_write(l.branch_id,l.assigned_to)) or exists(select 1 from public.crm_clients c where split_part(p_path,'/',1)='client' and c.id::text=split_part(p_path,'/',2) and public.crm_r12_can_write(c.source_branch_id,c.created_by));
$$;
revoke all on function public.crm_r25_access(text) from public,anon;
grant execute on function public.crm_r25_access(text) to authenticated;
drop policy if exists r25_read_docs on storage.objects;
create policy r25_read_docs on storage.objects for select to authenticated using(bucket_id='crm-r25-docs' and public.crm_r25_access(name));
drop policy if exists r25_upload_docs on storage.objects;
create policy r25_upload_docs on storage.objects for insert to authenticated with check(bucket_id='crm-r25-docs' and public.crm_r25_access(name) and array_length(string_to_array(name,'/'),1)=4 and split_part(name,'/',3) in ('Cotizacion','Proyecto','Pago','Otro'));
-- Atomic import: exact unique branch + folio, paid sales only, no overwrites.
create or replace function public.crm_r25_import(p_rows jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare r jsonb; oid uuid; n integer; total integer:=0; amt numeric;
begin
 if not exists(select 1 from public.crm_profiles where user_id=auth.uid() and active and role='director') then raise exception 'Solo Dirección'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 200 then raise exception 'Lote inválido'; end if;
 for r in select * from jsonb_array_elements(p_rows) loop
 amt:=(r->>'amount')::numeric;
 if amt is null or amt<=0 or amt>999999999999.99 or amt<>round(amt,2) or nullif(trim(r->>'folio'),'') is null then raise exception 'Importe o folio inválido'; end if;
 select count(*),min(o.id::text)::uuid into n,oid from public.crm_opportunities o join public.crm_branches b on b.id=o.branch_id where b.name=r->>'branch' and trim(o.microsip_folio)=trim(r->>'folio') and o.status='won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at is not null;
 if n<>1 then raise exception 'Folio sin coincidencia única pagada: %',r->>'folio'; end if;
 insert into public.crm_r24_sales(opportunity_id,amount) values(oid,amt); total:=total+1;
 end loop; return total;
end $$;
revoke all on function public.crm_r25_import(jsonb) from public,anon;
grant execute on function public.crm_r25_import(jsonb) to authenticated;
commit;
notify pgrst,'reload schema';
select id,public,file_size_limit from storage.buckets where id='crm-r25-docs';
