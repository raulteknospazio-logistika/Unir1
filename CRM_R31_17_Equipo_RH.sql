-- Ejecutar SOLO en Supabase del CRM, después de RH_CRM_Paso6_Equipo_y_Coincidencias.sql.
-- No modifica usuarios, contraseñas, roles, sucursales comerciales ni cartera.
BEGIN;
CREATE OR REPLACE FUNCTION public.crm_rh_norm_r3117(p_name text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT regexp_replace(btrim(translate(lower(coalesce(p_name,'')),'áéíóúü','aeiouu')), '[[:space:]]+', ' ', 'g');
$$;
REVOKE ALL ON FUNCTION public.crm_rh_norm_r3117(text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.crm_rh_require_director_r3117()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.crm_profiles p WHERE p.user_id=auth.uid() AND p.active AND p.role='director') THEN
   RAISE EXCEPTION 'Solo Direccion General activa' USING ERRCODE='42501';
 END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.crm_rh_require_director_r3117() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.crm_rh_candidates_r3117()
RETURNS TABLE(rh_id text, usuario_crm uuid, nombre_crm text, rol_crm text, sucursal_crm text, sucursal_distinta boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM public.crm_rh_require_director_r3117();
 RETURN QUERY SELECT d.rh_id,p.user_id,p.full_name,p.role,b.name,
   b.name IS NOT NULL AND regexp_replace(public.crm_rh_norm_r3117(d.sucursal),'^teknospazio[[:space:]]+','') <> regexp_replace(public.crm_rh_norm_r3117(b.name),'^teknospazio[[:space:]]+','')
 FROM public.crm_rh_directory_v1 d JOIN public.crm_profiles p ON public.crm_rh_norm_r3117(d.nombre)=public.crm_rh_norm_r3117(p.full_name)
 LEFT JOIN public.crm_branches b ON b.id=p.branch_id
 WHERE d.activo AND d.presente_en_origen AND p.active AND p.role<>'director'
 AND public.crm_rh_norm_r3117(d.nombre)<>''
 AND (SELECT count(*) FROM public.crm_rh_directory_v1 d2 WHERE public.crm_rh_norm_r3117(d2.nombre)=public.crm_rh_norm_r3117(d.nombre))=1
 AND (SELECT count(*) FROM public.crm_profiles p2 WHERE public.crm_rh_norm_r3117(p2.full_name)=public.crm_rh_norm_r3117(p.full_name))=1
 AND NOT EXISTS (SELECT 1 FROM public.crm_rh_links_v1 l WHERE l.rh_id=d.rh_id OR l.user_id=p.user_id);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_rh_candidates_r3117() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_rh_candidates_r3117() TO authenticated;
-- Audit trail independent of the current link. No direct client access.
CREATE TABLE IF NOT EXISTS public.crm_rh_link_audit_r3117 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rh_id text NOT NULL, usuario_crm uuid NOT NULL,
 actor_id uuid NOT NULL, accion text NOT NULL CHECK(accion IN ('vincular','desvincular')),
 sucursal_distinta boolean NOT NULL DEFAULT false, fecha timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.crm_rh_link_audit_r3117 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_rh_link_audit_r3117 FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.crm_rh_link_r3117(p_rh_id text,p_user_id uuid,p_confirm_branch boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c record;
BEGIN
 PERFORM public.crm_rh_require_director_r3117();
 -- Same lock as the RH receiver; serializes linking and synchronization.
 PERFORM pg_advisory_xact_lock(618924101::bigint);
 PERFORM 1 FROM public.crm_rh_directory_v1 d WHERE d.rh_id=p_rh_id FOR UPDATE;
 PERFORM 1 FROM public.crm_profiles p WHERE p.user_id=p_user_id FOR SHARE;
 IF EXISTS(SELECT 1 FROM public.crm_rh_links_v1 l WHERE l.rh_id=p_rh_id AND l.user_id=p_user_id) THEN RETURN; END IF;
 SELECT * INTO c FROM public.crm_rh_candidates_r3117() x WHERE x.rh_id=p_rh_id AND x.usuario_crm=p_user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Coincidencia no disponible, ambigua o ya vinculada. Actualiza la lista.'; END IF;
 IF c.sucursal_distinta AND p_confirm_branch IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirma expresamente la diferencia de sucursal'; END IF;
 INSERT INTO public.crm_rh_links_v1(rh_id,user_id) VALUES(p_rh_id,p_user_id);
 INSERT INTO public.crm_rh_link_audit_r3117(rh_id,usuario_crm,actor_id,accion,sucursal_distinta) VALUES(p_rh_id,p_user_id,auth.uid(),'vincular',c.sucursal_distinta);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_rh_link_r3117(text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_rh_link_r3117(text,uuid,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.crm_rh_unlink_r3117(p_rh_id text,p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM public.crm_rh_require_director_r3117();
 PERFORM pg_advisory_xact_lock(618924101::bigint);
 DELETE FROM public.crm_rh_links_v1 WHERE rh_id=p_rh_id AND user_id=p_user_id;
 IF FOUND THEN INSERT INTO public.crm_rh_link_audit_r3117(rh_id,usuario_crm,actor_id,accion) VALUES(p_rh_id,p_user_id,auth.uid(),'desvincular'); END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.crm_rh_unlink_r3117(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_rh_unlink_r3117(text,uuid) TO authenticated;
-- Metrics: current owner; dates in Mexico City; paid and actual amount only from R24.
CREATE OR REPLACE FUNCTION public.crm_rh_metrics_r3117(p_month date)
RETURNS TABLE(usuario_crm uuid, prospectos bigint, abiertas bigint, ganadas bigint, perdidas bigint, ventas_registradas bigint, importe_registrado numeric, meta numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t0 timestamptz; t1 timestamptz;
BEGIN
 PERFORM public.crm_rh_require_director_r3117();
 IF p_month IS NULL OR extract(day from p_month)<>1 THEN RAISE EXCEPTION 'Mes invalido'; END IF;
 t0:=p_month::timestamp AT TIME ZONE 'America/Mexico_City';
 t1:=(p_month+interval '1 month') AT TIME ZONE 'America/Mexico_City';
 RETURN QUERY SELECT l.user_id,
  (SELECT count(*) FROM public.crm_leads x WHERE x.assigned_to=l.user_id AND x.created_at>=t0 AND x.created_at<t1 AND x.r3110_archived_at IS NULL),
  (SELECT count(*) FROM public.crm_opportunities o WHERE o.owner_id=l.user_id AND o.status='open'),
  (SELECT count(*) FROM public.crm_opportunities o WHERE o.owner_id=l.user_id AND o.status='won' AND o.microsip_sale_confirmed IS TRUE AND o.payment_confirmed_at>=t0 AND o.payment_confirmed_at<t1),
  (SELECT count(*) FROM public.crm_opportunities o WHERE o.owner_id=l.user_id AND o.status='lost' AND o.r24_lost_at>=t0 AND o.r24_lost_at<t1),
  (SELECT count(*) FROM public.crm_opportunities o JOIN public.crm_r24_sales s ON s.opportunity_id=o.id WHERE o.owner_id=l.user_id AND o.status='won' AND o.microsip_sale_confirmed IS TRUE AND o.payment_confirmed_at>=t0 AND o.payment_confirmed_at<t1),
  (SELECT coalesce(sum(s.amount),0) FROM public.crm_opportunities o JOIN public.crm_r24_sales s ON s.opportunity_id=o.id WHERE o.owner_id=l.user_id AND o.status='won' AND o.microsip_sale_confirmed IS TRUE AND o.payment_confirmed_at>=t0 AND o.payment_confirmed_at<t1),
  (SELECT sum(g.amount) FROM public.crm_r24_goals g WHERE g.month=p_month AND g.scope='person' AND g.target_key=l.user_id::text)
 FROM public.crm_rh_links_v1 l;
END;
$$;
REVOKE ALL ON FUNCTION public.crm_rh_metrics_r3117(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_rh_metrics_r3117(date) TO authenticated;
COMMIT;
NOTIFY pgrst,'reload schema';
SELECT (SELECT count(*) FROM public.crm_rh_directory_v1 WHERE presente_en_origen) AS personal_recibido,
 (SELECT count(*) FROM public.crm_rh_links_v1) AS vinculados,
 (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('crm_rh_candidates_r3117','crm_rh_link_r3117','crm_rh_unlink_r3117','crm_rh_metrics_r3117')) AS funciones_instaladas;
