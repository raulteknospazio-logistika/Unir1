-- ============================================================================
-- TEKNOSPAZIO · ESQUEMA UNIFICADO (CRM + COTIZADOR EXPRESS)
-- Ejecutar en un proyecto NUEVO de Supabase -> SQL Editor.
-- Incluye:
--   1. Tablas base del CRM reconstruidas (branches, profiles, clients, leads,
--      opportunities, tasks, cases, campaigns)
--   2. Extensiones R4 a R31.17 + directorio RH
--   3. Tablas unificadas del Cotizador (catalog_products, crm_quotes)
--   4. Bucket privado de Supabase Storage (crm-r25-docs) para PDFs y fotos
--   5. RLS estricto, RPCs seguras (search_path fijo) e índices de rendimiento
-- ============================================================================

begin;

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLAS BASE DEL CRM
-- ----------------------------------------------------------------------------

create table if not exists public.crm_branches (
  id smallserial primary key,
  name text not null unique,
  address text default '',
  phone text default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.crm_branches (name)
values ('Cuajimalpa'), ('Metepec'), ('León')
on conflict (name) do nothing;

create table if not exists public.crm_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (
    role in (
      'director',
      'manager',
      'seller',
      'coordinator',
      'marketing',
      'technician',
      'master_technician'
    )
  ),
  branch_id smallint references public.crm_branches(id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null,
  email text,
  rfc text,
  company text,
  segment text,
  source text,
  source_branch_id smallint references public.crm_branches(id),
  created_by uuid default auth.uid() references auth.users(id),
  r29_owner_id uuid references auth.users(id),
  referred_by_client_id uuid references public.crm_clients(id) on delete set null,
  referred_by_name text,
  treatment text,
  secondary_phone text,
  job_title text,
  region text,
  municipality text,
  postal_code text,
  address text,
  website text,
  instagram text,
  birthday text,
  preferred_channel text,
  commercial_potential text,
  notes text,
  r319_cancelled_at timestamptz,
  r319_cancelled_by uuid,
  r319_cancel_reason text,
  r319_archived_at timestamptz,
  r319_archived_by uuid,
  r3114_expo text,
  r3114_products text[] not null default '{}',
  r3114_services text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null,
  email text,
  rfc text,
  company text,
  segment text,
  source text not null,
  branch_id smallint not null references public.crm_branches(id),
  assigned_to uuid not null references auth.users(id),
  status text not null default 'Nuevo',
  client_id uuid references public.crm_clients(id),
  referred_by_client_id uuid references public.crm_clients(id) on delete set null,
  referred_by_name text,
  treatment text,
  secondary_phone text,
  job_title text,
  region text,
  municipality text,
  postal_code text,
  address text,
  website text,
  instagram text,
  birthday text,
  preferred_channel text,
  commercial_potential text,
  notes text,
  r3110_archived_at timestamptz,
  r3110_archived_by uuid,
  r3110_archive_reason text,
  r3114_expo text,
  r3114_products text[] not null default '{}',
  r3114_services text[] not null default '{}',
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  r315_description text not null default '',
  lead_id uuid references public.crm_leads(id),
  client_id uuid references public.crm_clients(id),
  branch_id smallint not null references public.crm_branches(id),
  owner_id uuid not null references auth.users(id),
  pipeline text not null check (pipeline in ('materiales', 'instala', 'proyectos')),
  stage text not null,
  status text not null default 'open' check (status in ('open', 'won', 'lost')),
  amount_mxn numeric(14,2) not null default 0 check (amount_mxn >= 0),
  probability integer not null default 15 check (probability between 0 and 100),
  microsip_folio text,
  microsip_sale_confirmed boolean not null default false,
  payment_confirmed_at timestamptz,
  next_follow_up_at timestamptz,
  last_contact_at timestamptz,
  specified boolean not null default false,
  loss_reason text,
  r31_stage_at timestamptz,
  r24_lost_at timestamptz,
  created_at timestamptz not null default now(),
  constraint crm_r12_contact_required check (client_id is not null or lead_id is not null)
);

create table if not exists public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  branch_id smallint references public.crm_branches(id),
  assigned_to uuid not null references auth.users(id),
  opportunity_id uuid references public.crm_opportunities(id) on delete cascade,
  client_id uuid references public.crm_clients(id),
  due_at timestamptz not null,
  priority text not null default 'Media' check (priority in ('Alta', 'Media', 'Baja')),
  status text not null default 'Pendiente' check (status in ('Pendiente', 'En proceso', 'Terminada', 'Bloqueada')),
  description text,
  finished_at timestamptz,
  contact_result text,
  contact_channel text,
  r315_evidence text[] not null default '{}',
  r315_contact_author uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_cases (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  client_id uuid not null references public.crm_clients(id),
  branch_id smallint not null references public.crm_branches(id),
  owner_id uuid not null references auth.users(id),
  category text not null,
  due_at timestamptz not null,
  status text not null default 'Pendiente',
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  channel text,
  status text not null default 'Activa',
  budget_mxn numeric(14,2) default 0,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. TABLAS DE MÓDULOS CRM (R13, R17, R20, R24, R26, R29, R31, RH)
-- ----------------------------------------------------------------------------

create table if not exists public.crm_r13_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.crm_leads(id),
  client_id uuid references public.crm_clients(id),
  author_id uuid not null default auth.uid(),
  kind text not null check (kind in ('contacto', 'nota', 'agenda', 'consentimiento')),
  channel text,
  outcome text,
  notes text not null default '' check (length(notes) <= 2000),
  due_date date,
  created_at timestamptz not null default now(),
  check (num_nonnulls(lead_id, client_id) = 1),
  check (kind not in ('contacto', 'agenda') or due_date is not null)
);

create table if not exists public.crm_r17_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid not null,
  actor_branch smallint not null,
  origin_branch smallint not null,
  origin_owner uuid,
  target_branch smallint,
  target_owner uuid,
  contact_name text not null,
  lead_id uuid references public.crm_leads(id),
  client_id uuid references public.crm_clients(id),
  opportunity_id uuid references public.crm_opportunities(id),
  kind text not null check (kind in ('atencion', 'nueva', 'transferencia')),
  notes text not null check (length(notes) between 1 and 2000),
  state text not null default 'pendiente' check (state in ('pendiente', 'revisado', 'rechazado')),
  contact_channel text,
  contact_result text,
  next_follow_up_at timestamptz,
  check (num_nonnulls(lead_id, client_id) = 1)
);

create table if not exists public.crm_r20_reads (
  event_id uuid not null references public.crm_r17_events(id) on delete cascade,
  user_id uuid not null,
  read_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.crm_r24_goals (
  month date not null check (extract(day from month) = 1),
  branch_id smallint not null references public.crm_branches(id),
  scope text not null check (scope in ('branch', 'person')),
  target_key text not null,
  amount numeric(14,2) not null check (amount >= 0),
  primary key (month, branch_id, scope, target_key),
  check ((scope = 'branch' and target_key = 'branch') or (scope = 'person' and target_key ~ '^[0-9a-f-]{36}$'))
);

create table if not exists public.crm_r24_sales (
  opportunity_id uuid primary key references public.crm_opportunities(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  recorded_at timestamptz not null default now()
);

create table if not exists public.crm_r26_entries (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.crm_opportunities(id) on delete cascade,
  author_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('nota', 'superficie', 'visita', 'etapa', 'contacto')),
  title text not null check (length(title) between 1 and 250),
  notes text not null default '' check (length(notes) <= 5000),
  visit_date date,
  material text,
  width_m numeric,
  height_m numeric,
  deduction_m2 numeric,
  waste_pct numeric,
  check (
    kind <> 'superficie' or (
      width_m is not null and height_m is not null and deduction_m2 is not null and waste_pct is not null
      and width_m > 0 and width_m <= 10000
      and height_m > 0 and height_m <= 10000
      and deduction_m2 >= 0 and deduction_m2 <= width_m * height_m
      and waste_pct between 0 and 100
    )
  )
);

create table if not exists public.crm_r29_transfers (
  id uuid primary key default gen_random_uuid(),
  branch_id smallint not null,
  actor_id uuid not null,
  target_id uuid not null,
  source_id uuid,
  kind text not null,
  contact_id uuid,
  reason text not null,
  counts jsonb not null,
  created_at timestamptz default now()
);

create table if not exists public.crm_r319_audit (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.crm_clients(id) on delete restrict,
  actor_id uuid not null,
  branch_id smallint,
  action text not null check (action in ('cancel', 'archive', 'restore')),
  reason text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_r3110_lead_audit (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.crm_leads(id),
  actor_id uuid not null,
  action text not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_rh_directory_v1 (
  rh_id text primary key,
  nombre text not null,
  puesto text,
  sucursal text not null,
  activo boolean not null default true,
  presente_en_origen boolean not null default true,
  recibido_at timestamptz not null default now()
);

create table if not exists public.crm_rh_links_v1 (
  rh_id text primary key references public.crm_rh_directory_v1(rh_id) on delete cascade,
  user_id uuid not null unique references public.crm_profiles(user_id) on delete cascade,
  linked_at timestamptz not null default now()
);

create table if not exists public.crm_rh_link_audit_r3117 (
  id uuid primary key default gen_random_uuid(),
  rh_id text not null,
  usuario_crm uuid not null,
  actor_id uuid not null,
  accion text not null check (accion in ('vincular', 'desvincular')),
  sucursal_distinta boolean not null default false,
  fecha timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. TABLAS DEL COTIZADOR EXPRESS (UNIFICADAS Y SEGURAS)
--    Nota: Se elimina staff_users con contraseñas en texto plano.
--    Las sesiones y roles provienen exclusivamente de Supabase Auth + crm_profiles.
-- ----------------------------------------------------------------------------

create table if not exists public.catalog_products (
  id text primary key,
  sku text not null,
  product_id text,
  name text not null,
  regular_price numeric(14,2),
  price numeric(14,2) not null default 0 check (price >= 0),
  category text not null default 'General',
  breadcrumbs text,
  article_number text,
  length text,
  width text,
  thickness text,
  yield_per_m2 numeric(12,4),
  yield_raw text,
  pieces_per_box text,
  weight_kg text,
  warranty text,
  photo_url text,
  description text,
  product_url text,
  last_extracted text,
  unit text not null default 'unidad',
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_quotes (
  id uuid primary key default gen_random_uuid(),
  folio text not null unique,
  branch_id smallint not null references public.crm_branches(id),
  opportunity_id uuid references public.crm_opportunities(id) on delete set null,
  client_id uuid references public.crm_clients(id) on delete set null,
  lead_id uuid references public.crm_leads(id) on delete set null,
  seller_id uuid not null references auth.users(id),
  created_by uuid not null default auth.uid() references auth.users(id),
  technician_id uuid references auth.users(id),
  client_name text not null default '',
  client_phone text not null default '',
  project_address text not null default '',
  status text not null default 'requested' check (
    status in ('draft', 'requested', 'in_progress', 'ready_for_review', 'sent', 'accepted', 'rejected')
  ),
  rooms jsonb not null default '[]'::jsonb,
  profit_margin numeric(6,2) not null default 0 check (profit_margin >= 0 and profit_margin <= 100),
  total_mxn numeric(14,2) not null default 0 check (total_mxn >= 0),
  reassigned_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. FUNCIONES DE NORMALIZACIÓN Y AUTORIZACIÓN
-- ----------------------------------------------------------------------------

create or replace function public.crm_r5_name(v text) returns text
language sql immutable set search_path = '' as $$
  select nullif(trim(regexp_replace(translate(lower(coalesce(v,'')), 'áéíóúüñ', 'aeiouun'), '[[:space:]]+', ' ', 'g')), '')
$$;

create or replace function public.crm_r5_phone(v text) returns text
language sql immutable set search_path = '' as $$
  select nullif(
    case
      when length(d) = 13 and left(d, 3) = '521' then right(d, 10)
      when length(d) = 12 and left(d, 2) = '52' then right(d, 10)
      else d
    end, ''
  )
  from (select regexp_replace(coalesce(v, ''), '[^0-9]', '', 'g') d) s
$$;

create or replace function public.crm_r5_email(v text) returns text
language sql immutable set search_path = '' as $$
  select nullif(lower(trim(v)), '')
$$;

create or replace function public.crm_r5_rfc(v text) returns text
language sql immutable set search_path = '' as $$
  select case when r in ('', 'XAXX010101000', 'XEXX010101000') then null else r end
  from (select upper(regexp_replace(coalesce(v, ''), '[[:space:]-]', '', 'g')) r) s
$$;

create or replace function public.crm_r12_can_write(p_branch smallint, p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.crm_profiles p
    where p.user_id = auth.uid()
      and p.active
      and (
        p.role = 'director'
        or (p.role = 'manager' and p.branch_id = p_branch)
        or (p.role = 'seller' and p.branch_id = p_branch and p.user_id = p_owner)
      )
  )
$$;
revoke all on function public.crm_r12_can_write(smallint, uuid) from public, anon;
grant execute on function public.crm_r12_can_write(smallint, uuid) to authenticated;

create or replace function public.crm_r25_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select
    exists(
      select 1 from public.crm_leads l
      where split_part(p_path, '/', 1) = 'lead'
        and l.id::text = split_part(p_path, '/', 2)
        and public.crm_r12_can_write(l.branch_id, l.assigned_to)
    )
    or exists(
      select 1 from public.crm_clients c
      where split_part(p_path, '/', 1) = 'client'
        and c.id::text = split_part(p_path, '/', 2)
        and public.crm_r12_can_write(c.source_branch_id, coalesce(c.r29_owner_id, c.created_by))
    )
$$;
revoke all on function public.crm_r25_access(text) from public, anon;
grant execute on function public.crm_r25_access(text) to authenticated;

create or replace function public.crm_r26_access(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.crm_opportunities o
    where o.id = p_id
      and public.crm_r12_can_write(o.branch_id, o.owner_id)
  )
$$;
revoke all on function public.crm_r26_access(uuid) from public, anon;
grant execute on function public.crm_r26_access(uuid) to authenticated;

create or replace function public.crm_r26_storage_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.crm_opportunities o
    where split_part(p_path, '/', 1) = 'opportunity'
      and o.id::text = split_part(p_path, '/', 2)
      and public.crm_r12_can_write(o.branch_id, o.owner_id)
  )
$$;
revoke all on function public.crm_r26_storage_access(text) from public, anon;
grant execute on function public.crm_r26_storage_access(text) to authenticated;

create or replace function public.crm_r28_surface_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.crm_r26_entries e
    where e.kind = 'superficie'
      and e.id::text = split_part(p_path, '/', 2)
      and split_part(p_path, '/', 1) = 'surface'
      and public.crm_r26_access(e.opportunity_id)
  )
  and p_path ~ '^surface/[0-9a-f-]{36}/(antes/[1-5]|render/1|despues/1)$'
$$;
revoke all on function public.crm_r28_surface_access(text) from public, anon;
grant execute on function public.crm_r28_surface_access(text) to authenticated;

create or replace function public.crm_quote_storage_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.crm_quotes q
    join public.crm_profiles p on p.user_id = auth.uid() and p.active
    where split_part(p_path, '/', 1) = 'quote'
      and q.id::text = split_part(p_path, '/', 2)
      and (
        p.role in ('director', 'master_technician')
        or (p.role = 'manager' and p.branch_id = q.branch_id)
        or (p.role = 'seller' and p.branch_id = q.branch_id and q.seller_id = p.user_id)
        or (p.role = 'technician' and q.technician_id = p.user_id)
      )
  )
$$;
revoke all on function public.crm_quote_storage_access(text) from public, anon;
grant execute on function public.crm_quote_storage_access(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. RLS Y POLÍTICAS DE SEGURIDAD
-- ----------------------------------------------------------------------------

alter table public.crm_branches enable row level security;
alter table public.crm_profiles enable row level security;
alter table public.crm_clients enable row level security;
alter table public.crm_leads enable row level security;
alter table public.crm_opportunities enable row level security;
alter table public.crm_tasks enable row level security;
alter table public.crm_cases enable row level security;
alter table public.crm_campaigns enable row level security;
alter table public.crm_r13_activities enable row level security;
alter table public.crm_r17_events enable row level security;
alter table public.crm_r20_reads enable row level security;
alter table public.crm_r24_goals enable row level security;
alter table public.crm_r24_sales enable row level security;
alter table public.crm_r26_entries enable row level security;
alter table public.crm_r29_transfers enable row level security;
alter table public.crm_r319_audit enable row level security;
alter table public.crm_r3110_lead_audit enable row level security;
alter table public.crm_rh_directory_v1 enable row level security;
alter table public.crm_rh_links_v1 enable row level security;
alter table public.crm_rh_link_audit_r3117 enable row level security;
alter table public.catalog_products enable row level security;
alter table public.crm_quotes enable row level security;

-- Permisos de tabla mínimos
revoke all on all tables in schema public from public, anon;
grant select on public.crm_branches to authenticated;
grant select on public.crm_profiles to authenticated;
grant select, insert, update on public.crm_clients, public.crm_leads, public.crm_opportunities, public.crm_tasks, public.crm_cases to authenticated;
grant select on public.crm_campaigns to authenticated;
grant select on public.crm_r13_activities, public.crm_r17_events, public.crm_r26_entries, public.crm_r29_transfers, public.crm_r319_audit, public.crm_r3110_lead_audit to authenticated;
grant insert (lead_id, client_id, kind, channel, outcome, notes, due_date) on public.crm_r13_activities to authenticated;
grant insert (opportunity_id, kind, title, notes, visit_date, material, width_m, height_m, deduction_m2, waste_pct) on public.crm_r26_entries to authenticated;
grant select, insert, update, delete on public.crm_r24_goals, public.crm_r24_sales to authenticated;
grant select, insert, update, delete on public.catalog_products, public.crm_quotes to authenticated;

-- Sucursales
drop policy if exists branches_read on public.crm_branches;
create policy branches_read on public.crm_branches for select to authenticated using (true);

drop policy if exists branches_director_write on public.crm_branches;
create policy branches_director_write on public.crm_branches for all to authenticated
using (exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director'))
with check (exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director'));

-- Perfiles (usa función security definer para evitar recursión infinita en RLS)
create or replace function public.crm_actor_info()
returns table(role text, branch_id smallint, active boolean)
language sql stable security definer set search_path = '' as $$
  select p.role::text, p.branch_id::smallint, p.active
  from public.crm_profiles p
  where p.user_id = auth.uid()
  limit 1
$$;
revoke all on function public.crm_actor_info() from public, anon;
grant execute on function public.crm_actor_info() to authenticated;

drop policy if exists profiles_read on public.crm_profiles;
create policy profiles_read on public.crm_profiles for select to authenticated using (
  user_id = auth.uid()
  or exists(
    select 1 from public.crm_actor_info() a
    where a.active
      and (
        a.role in ('director', 'coordinator')
        or (a.role in ('manager', 'seller') and crm_profiles.branch_id = a.branch_id)
      )
  )
);

-- Clientes
drop policy if exists r29_client_read on public.crm_clients;
create policy r29_client_read on public.crm_clients for select to authenticated using (
  public.crm_r12_can_write(source_branch_id, coalesce(r29_owner_id, created_by))
  or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')
);

drop policy if exists r29_client_insert on public.crm_clients;
create policy r29_client_insert on public.crm_clients for insert to authenticated with check (
  public.crm_r12_can_write(source_branch_id, coalesce(r29_owner_id, created_by, auth.uid()))
);

drop policy if exists r29_client_update on public.crm_clients;
create policy r29_client_update on public.crm_clients for update to authenticated
using (public.crm_r12_can_write(source_branch_id, coalesce(r29_owner_id, created_by)))
with check (public.crm_r12_can_write(source_branch_id, coalesce(r29_owner_id, created_by)));

-- Prospectos
drop policy if exists leads_read on public.crm_leads;
create policy leads_read on public.crm_leads for select to authenticated using (
  public.crm_r12_can_write(branch_id, assigned_to)
  or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')
);

drop policy if exists leads_insert on public.crm_leads;
create policy leads_insert on public.crm_leads for insert to authenticated with check (
  public.crm_r12_can_write(branch_id, assigned_to)
);

drop policy if exists leads_update on public.crm_leads;
create policy leads_update on public.crm_leads for update to authenticated
using (public.crm_r12_can_write(branch_id, assigned_to))
with check (public.crm_r12_can_write(branch_id, assigned_to));

-- Oportunidades
drop policy if exists crm_r12_opp_read on public.crm_opportunities;
create policy crm_r12_opp_read on public.crm_opportunities for select to authenticated using (
  public.crm_r12_can_write(branch_id, owner_id)
  or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')
);

drop policy if exists crm_r12_opp_update on public.crm_opportunities;
create policy crm_r12_opp_update on public.crm_opportunities for update to authenticated
using (public.crm_r12_can_write(branch_id, owner_id))
with check (public.crm_r12_can_write(branch_id, owner_id));

-- Tareas
drop policy if exists crm_task_read on public.crm_tasks;
create policy crm_task_read on public.crm_tasks for select to authenticated using (
  assigned_to = auth.uid()
  or public.crm_r12_can_write(branch_id, assigned_to)
  or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')
  or exists(select 1 from public.crm_opportunities o where o.id = opportunity_id and public.crm_r12_can_write(o.branch_id, o.owner_id))
);

drop policy if exists crm_task_insert on public.crm_tasks;
create policy crm_task_insert on public.crm_tasks for insert to authenticated with check (
  exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role in ('director', 'coordinator', 'manager', 'seller'))
  and (
    (opportunity_id is null and (branch_id is null or public.crm_r12_can_write(branch_id, assigned_to)))
    or exists(
      select 1 from public.crm_opportunities o
      where o.id = opportunity_id
        and o.owner_id = assigned_to
        and o.branch_id = crm_tasks.branch_id
        and o.client_id is not distinct from crm_tasks.client_id
        and public.crm_r12_can_write(o.branch_id, o.owner_id)
    )
  )
);

drop policy if exists crm_task_update on public.crm_tasks;
create policy crm_task_update on public.crm_tasks for update to authenticated
using (
  assigned_to = auth.uid()
  or public.crm_r12_can_write(branch_id, assigned_to)
  or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')
)
with check (
  assigned_to = auth.uid()
  or public.crm_r12_can_write(branch_id, assigned_to)
  or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')
);

-- Casos e incidencias
drop policy if exists cases_read on public.crm_cases;
create policy cases_read on public.crm_cases for select to authenticated using (
  public.crm_r12_can_write(branch_id, owner_id)
  or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')
);

drop policy if exists cases_insert on public.crm_cases;
create policy cases_insert on public.crm_cases for insert to authenticated with check (
  public.crm_r12_can_write(branch_id, owner_id)
);

drop policy if exists cases_update on public.crm_cases;
create policy cases_update on public.crm_cases for update to authenticated
using (public.crm_r12_can_write(branch_id, owner_id))
with check (public.crm_r12_can_write(branch_id, owner_id));

-- Campañas
drop policy if exists campaigns_read on public.crm_campaigns;
create policy campaigns_read on public.crm_campaigns for select to authenticated using (
  exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role in ('director', 'coordinator', 'marketing'))
);

-- Actividades R13
drop policy if exists r13_read on public.crm_r13_activities;
create policy r13_read on public.crm_r13_activities for select to authenticated using (
  exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role in ('director', 'coordinator', 'manager', 'seller'))
  and (
    exists(select 1 from public.crm_leads l where l.id = lead_id and (public.crm_r12_can_write(l.branch_id, l.assigned_to) or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')))
    or exists(select 1 from public.crm_clients c where c.id = client_id and (public.crm_r12_can_write(c.source_branch_id, coalesce(c.r29_owner_id, c.created_by)) or exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'coordinator')))
  )
);

drop policy if exists r13_insert on public.crm_r13_activities;
create policy r13_insert on public.crm_r13_activities for insert to authenticated with check (
  author_id = auth.uid() and (
    exists(select 1 from public.crm_leads l where l.id = lead_id and l.client_id is null and public.crm_r12_can_write(l.branch_id, l.assigned_to))
    or exists(select 1 from public.crm_clients c where c.id = client_id and public.crm_r12_can_write(c.source_branch_id, coalesce(c.r29_owner_id, c.created_by)))
  )
);

-- Eventos multisucursal R17, metas R24, entradas R26, auditorías R29 / R31.9 / R31.10
drop policy if exists r17_events_read on public.crm_r17_events;
create policy r17_events_read on public.crm_r17_events for select to authenticated using (
  exists(
    select 1 from public.crm_profiles p
    where p.user_id = auth.uid() and p.active
      and (
        p.role = 'director'
        or (p.role = 'manager' and p.branch_id in (actor_branch, origin_branch, target_branch))
        or (p.role = 'seller' and p.user_id in (actor_id, origin_owner, target_owner))
      )
  )
);

drop policy if exists r24_director_goals on public.crm_r24_goals;
create policy r24_director_goals on public.crm_r24_goals for all to authenticated
using (exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director'))
with check (exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director'));

drop policy if exists r24_director_sales on public.crm_r24_sales;
create policy r24_director_sales on public.crm_r24_sales for all to authenticated
using (exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director'))
with check (
  exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director')
  and exists(select 1 from public.crm_opportunities o where o.id = opportunity_id and o.status = 'won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at is not null)
);

drop policy if exists r26_read on public.crm_r26_entries;
create policy r26_read on public.crm_r26_entries for select to authenticated using (public.crm_r26_access(opportunity_id));

drop policy if exists r26_insert on public.crm_r26_entries;
create policy r26_insert on public.crm_r26_entries for insert to authenticated
with check (author_id = auth.uid() and kind in ('nota', 'superficie', 'visita') and public.crm_r26_access(opportunity_id));

drop policy if exists r29_audit_read on public.crm_r29_transfers;
create policy r29_audit_read on public.crm_r29_transfers for select to authenticated using (
  public.crm_r12_can_write(branch_id, target_id) or public.crm_r12_can_write(branch_id, source_id)
);

drop policy if exists r319_audit_read on public.crm_r319_audit;
create policy r319_audit_read on public.crm_r319_audit for select to authenticated using (
  exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and (p.role = 'director' or (p.role = 'manager' and p.branch_id = crm_r319_audit.branch_id)))
);

drop policy if exists r3110_audit_read on public.crm_r3110_lead_audit;
create policy r3110_audit_read on public.crm_r3110_lead_audit for select to authenticated using (
  exists(select 1 from public.crm_profiles where user_id = auth.uid() and active and role = 'director')
);

-- Catálogo de productos (Cotizador)
drop policy if exists catalog_read on public.catalog_products;
create policy catalog_read on public.catalog_products for select to authenticated using (
  exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active)
);

drop policy if exists catalog_manage on public.catalog_products;
create policy catalog_manage on public.catalog_products for all to authenticated
using (exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role in ('director', 'manager', 'master_technician')))
with check (exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role in ('director', 'manager', 'master_technician')));

-- Cotizaciones (Cotizador integrado al CRM)
drop policy if exists quotes_read on public.crm_quotes;
create policy quotes_read on public.crm_quotes for select to authenticated using (
  exists(
    select 1 from public.crm_profiles p
    where p.user_id = auth.uid() and p.active
      and (
        p.role in ('director', 'coordinator', 'master_technician')
        or (p.role = 'manager' and p.branch_id = crm_quotes.branch_id)
        or (p.role = 'seller' and p.branch_id = crm_quotes.branch_id and crm_quotes.seller_id = p.user_id)
        or (p.role = 'technician' and crm_quotes.technician_id = p.user_id)
      )
  )
);

drop policy if exists quotes_insert on public.crm_quotes;
create policy quotes_insert on public.crm_quotes for insert to authenticated with check (
  exists(
    select 1 from public.crm_profiles p
    where p.user_id = auth.uid() and p.active
      and (
        p.role in ('director', 'master_technician')
        or (p.role = 'manager' and p.branch_id = crm_quotes.branch_id)
        or (p.role = 'seller' and p.branch_id = crm_quotes.branch_id and crm_quotes.seller_id = p.user_id)
      )
  )
);

drop policy if exists quotes_update on public.crm_quotes;
create policy quotes_update on public.crm_quotes for update to authenticated
using (
  exists(
    select 1 from public.crm_profiles p
    where p.user_id = auth.uid() and p.active
      and (
        p.role in ('director', 'master_technician')
        or (p.role = 'manager' and p.branch_id = crm_quotes.branch_id)
        or (p.role = 'seller' and p.branch_id = crm_quotes.branch_id and crm_quotes.seller_id = p.user_id)
        or (p.role = 'technician' and crm_quotes.technician_id = p.user_id)
      )
  )
)
with check (
  exists(
    select 1 from public.crm_profiles p
    where p.user_id = auth.uid() and p.active
      and (
        p.role in ('director', 'master_technician')
        or (p.role = 'manager' and p.branch_id = crm_quotes.branch_id)
        or (p.role = 'seller' and p.branch_id = crm_quotes.branch_id and crm_quotes.seller_id = p.user_id)
        or (p.role = 'technician' and crm_quotes.technician_id = p.user_id)
      )
  )
);

drop policy if exists quotes_delete on public.crm_quotes;
create policy quotes_delete on public.crm_quotes for delete to authenticated using (
  exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director')
);

-- ----------------------------------------------------------------------------
-- 6. SUPABASE STORAGE (BUCKET PRIVADO PARA PDFS Y FOTOS)
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crm-r25-docs', 'crm-r25-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists r25_read_docs on storage.objects;
create policy r25_read_docs on storage.objects for select to authenticated
using (bucket_id = 'crm-r25-docs' and public.crm_r25_access(name));

drop policy if exists r25_upload_docs on storage.objects;
create policy r25_upload_docs on storage.objects for insert to authenticated
with check (
  bucket_id = 'crm-r25-docs'
  and public.crm_r25_access(name)
  and array_length(string_to_array(name, '/'), 1) = 4
  and split_part(name, '/', 3) in ('Cotizacion', 'Proyecto', 'Pago', 'Otro')
);

drop policy if exists r26_docs_read on storage.objects;
create policy r26_docs_read on storage.objects for select to authenticated
using (bucket_id = 'crm-r25-docs' and public.crm_r26_storage_access(name));

drop policy if exists r26_docs_upload on storage.objects;
create policy r26_docs_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'crm-r25-docs'
  and public.crm_r26_storage_access(name)
  and array_length(string_to_array(name, '/'), 1) = 4
  and split_part(name, '/', 3) in ('Cotizacion', 'Render', 'Foto', 'Plano', 'Levantamiento', 'Contrato', 'Pago', 'Ficha', 'Otro')
);

drop policy if exists r315_evidence_upload on storage.objects;
create policy r315_evidence_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'crm-r25-docs'
  and public.crm_r26_storage_access(name)
  and array_length(string_to_array(name, '/'), 1) = 4
  and split_part(name, '/', 3) = 'Seguimiento'
  and split_part(name, '/', 4) ~ '^[0-9a-f-]{36}_[0-9]+_[A-Za-z0-9_.-]+$'
  and metadata->>'mimetype' in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')
);

drop policy if exists r28_surface_read on storage.objects;
create policy r28_surface_read on storage.objects for select to authenticated
using (bucket_id = 'crm-r25-docs' and public.crm_r28_surface_access(name));

drop policy if exists r28_surface_insert on storage.objects;
create policy r28_surface_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'crm-r25-docs'
  and public.crm_r28_surface_access(name)
  and metadata->>'mimetype' in ('image/jpeg', 'image/png', 'image/webp')
);

drop policy if exists r28_surface_update on storage.objects;
create policy r28_surface_update on storage.objects for update to authenticated
using (bucket_id = 'crm-r25-docs' and public.crm_r28_surface_access(name))
with check (
  bucket_id = 'crm-r25-docs'
  and public.crm_r28_surface_access(name)
  and metadata->>'mimetype' in ('image/jpeg', 'image/png', 'image/webp')
);

drop policy if exists quote_docs_read on storage.objects;
create policy quote_docs_read on storage.objects for select to authenticated
using (bucket_id = 'crm-r25-docs' and public.crm_quote_storage_access(name));

drop policy if exists quote_docs_upload on storage.objects;
create policy quote_docs_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'crm-r25-docs'
  and public.crm_quote_storage_access(name)
  and metadata->>'mimetype' in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
);

-- ----------------------------------------------------------------------------
-- 7. TRIGGERS DE INTEGRIDAD, SEGUIMIENTO Y NORMALIZACIÓN
-- ----------------------------------------------------------------------------

create or replace function public.crm_r5_lock() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(527105, 5);
  return new;
end $$;

create or replace function public.crm_r5_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n text; p text; e text; r text;
  conflict_field text;
  current_row record;
begin
  if tg_table_name = 'crm_clients' then
    select id, full_name, phone, email, rfc into current_row from public.crm_clients where id = new.id;
  else
    select id, full_name, phone, email, rfc into current_row from public.crm_leads where id = new.id and client_id is null;
  end if;
  if not found then return null; end if;
  n := public.crm_r5_name(current_row.full_name);
  p := public.crm_r5_phone(current_row.phone);
  e := public.crm_r5_email(current_row.email);
  r := public.crm_r5_rfc(current_row.rfc);
  if tg_op = 'UPDATE' then
    if n is not distinct from public.crm_r5_name(old.full_name) then n := null; end if;
    if p is not distinct from public.crm_r5_phone(old.phone) then p := null; end if;
    if e is not distinct from public.crm_r5_email(old.email) then e := null; end if;
    if r is not distinct from public.crm_r5_rfc(old.rfc) then r := null; end if;
  end if;
  select case
    when n = public.crm_r5_name(full_name) then 'nombre'
    when p = public.crm_r5_phone(phone) then 'teléfono'
    when e = public.crm_r5_email(email) then 'correo'
    else 'RFC'
  end into conflict_field
  from (
    select id, full_name, phone, email, rfc, 'crm_clients' as kind from public.crm_clients
    union all
    select id, full_name, phone, email, rfc, 'crm_leads' from public.crm_leads where client_id is null
  ) d
  where not (kind = tg_table_name and id = new.id)
    and (
      n = public.crm_r5_name(full_name)
      or p = public.crm_r5_phone(phone)
      or e = public.crm_r5_email(email)
      or r = public.crm_r5_rfc(rfc)
    )
  limit 1;
  if found then
    raise exception using errcode = '23505', message = 'Registro duplicado: ya existe una coincidencia de ' || conflict_field || '. Consulta el registro existente con Dirección.';
  end if;
  return null;
end $$;
revoke all on function public.crm_r5_check() from public, anon, authenticated;

drop trigger if exists crm_r5_lock on public.crm_clients;
create trigger crm_r5_lock before insert or update on public.crm_clients for each row execute function public.crm_r5_lock();
drop trigger if exists crm_r5_lock on public.crm_leads;
create trigger crm_r5_lock before insert or update on public.crm_leads for each row execute function public.crm_r5_lock();

drop trigger if exists crm_r5_check on public.crm_clients;
create constraint trigger crm_r5_check after insert or update on public.crm_clients deferrable initially deferred for each row execute function public.crm_r5_check();
drop trigger if exists crm_r5_check on public.crm_leads;
create constraint trigger crm_r5_check after insert or update on public.crm_leads deferrable initially deferred for each row execute function public.crm_r5_check();

create or replace function public.crm_r3111_normalize() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.full_name := upper(trim(regexp_replace(new.full_name, '[[:space:]]+', ' ', 'g')));
  new.company := upper(trim(regexp_replace(new.company, '[[:space:]]+', ' ', 'g')));
  new.rfc := nullif(upper(regexp_replace(coalesce(new.rfc, ''), '[[:space:]-]', '', 'g')), '');
  new.email := lower(trim(new.email));
  if tg_op = 'INSERT' then
    if new.rfc is not null and new.rfc !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' then raise exception 'RFC inválido'; end if;
  elsif new.rfc is distinct from nullif(upper(regexp_replace(coalesce(old.rfc, ''), '[[:space:]-]', '', 'g')), '') then
    if new.rfc is not null and new.rfc !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' then raise exception 'RFC inválido'; end if;
  end if;
  return new;
end $$;

drop trigger if exists crm_r3111_normalize on public.crm_clients;
create trigger crm_r3111_normalize before insert or update of full_name, company, rfc, email on public.crm_clients for each row execute function public.crm_r3111_normalize();
drop trigger if exists crm_r3111_normalize on public.crm_leads;
create trigger crm_r3111_normalize before insert or update of full_name, company, rfc, email on public.crm_leads for each row execute function public.crm_r3111_normalize();

create or replace function public.crm_r3114_validate_lead() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.full_name is distinct from old.full_name then
    if coalesce(trim(new.full_name), '') !~ '[^[:space:]]+[[:space:]]+[^[:space:]]+' then raise exception 'Captura nombre y al menos un apellido'; end if;
  end if;
  if tg_op = 'INSERT' or new.phone is distinct from old.phone then
    new.phone := regexp_replace(coalesce(new.phone, ''), '[^0-9]', '', 'g');
    if length(new.phone) <> 10 then raise exception 'El teléfono debe tener exactamente 10 dígitos'; end if;
  end if;
  if tg_op = 'INSERT' or new.source is distinct from old.source or new.r3114_expo is distinct from old.r3114_expo then
    if new.source = 'Expo / evento' and coalesce(trim(new.r3114_expo), '') = '' then raise exception 'Indica en qué exposición se captó el prospecto'; end if;
  end if;
  if tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to then
    if auth.uid() is not null and exists(select 1 from public.crm_profiles where user_id = new.assigned_to and role = 'director') and not exists(select 1 from public.crm_profiles where user_id = auth.uid() and role = 'director' and active) then
      raise exception 'Solo Dirección puede asignar prospectos a Dirección';
    end if;
  end if;
  new.treatment := upper(trim(new.treatment));
  return new;
end $$;
drop trigger if exists crm_r3114_validate_lead on public.crm_leads;
create trigger crm_r3114_validate_lead before insert or update of full_name, phone, source, r3114_expo, assigned_to, treatment on public.crm_leads for each row execute function public.crm_r3114_validate_lead();

create or replace function public.crm_r3114_copy_interests() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id is not null and new.client_id is distinct from old.client_id then
    update public.crm_clients c
    set
      r3114_expo = coalesce(c.r3114_expo, new.r3114_expo),
      r3114_products = array(select distinct v from unnest(c.r3114_products || new.r3114_products) v),
      r3114_services = array(select distinct v from unnest(c.r3114_services || new.r3114_services) v)
    where c.id = new.client_id;
  end if;
  return new;
end $$;
drop trigger if exists crm_r3114_copy_interests on public.crm_leads;
create trigger crm_r3114_copy_interests after update of client_id on public.crm_leads for each row execute function public.crm_r3114_copy_interests();

create or replace function public.crm_r29_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and (new.r29_owner_id is distinct from old.r29_owner_id or new.created_by is distinct from old.created_by or new.source_branch_id is distinct from old.source_branch_id) then
    raise exception 'Usa la reasignación autorizada';
  end if;
  return new;
end $$;
drop trigger if exists crm_r29_guard on public.crm_clients;
create trigger crm_r29_guard before update on public.crm_clients for each row execute function public.crm_r29_guard();

create or replace function public.crm_r319_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      if new.r319_cancelled_at is not null or new.r319_cancelled_by is not null or new.r319_cancel_reason is not null or new.r319_archived_at is not null or new.r319_archived_by is not null then
        raise exception 'Usa la baja autorizada';
      end if;
    elsif row(new.r319_cancelled_at, new.r319_cancelled_by, new.r319_cancel_reason, new.r319_archived_at, new.r319_archived_by)
      is distinct from row(old.r319_cancelled_at, old.r319_cancelled_by, old.r319_cancel_reason, old.r319_archived_at, old.r319_archived_by) then
      raise exception 'Usa la baja autorizada';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_r319_guard on public.crm_clients;
create trigger crm_r319_guard before insert or update on public.crm_clients for each row execute function public.crm_r319_guard();

create or replace function public.crm_r3110_lead_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.r3110_archived_at is not null or new.r3110_archived_by is not null or new.r3110_archive_reason is not null then
        raise exception 'Baja exclusiva de Dirección';
      end if;
    elsif row(new.r3110_archived_at, new.r3110_archived_by, new.r3110_archive_reason)
      is distinct from row(old.r3110_archived_at, old.r3110_archived_by, old.r3110_archive_reason) then
      raise exception 'Baja exclusiva de Dirección';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_r3110_lead_guard on public.crm_leads;
create trigger crm_r3110_lead_guard before insert or update on public.crm_leads for each row execute function public.crm_r3110_lead_guard();

create or replace function public.crm_r12_lead_conversion_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.client_id is not null or new.status = 'Convertido' then raise exception 'La conversión requiere una venta pagada'; end if;
    elsif new.client_id is distinct from old.client_id or (new.status = 'Convertido' and old.status is distinct from new.status) then
      raise exception 'La conversión requiere una venta pagada';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_r12_lead_conversion_guard on public.crm_leads;
create trigger crm_r12_lead_conversion_guard before insert or update on public.crm_leads for each row execute function public.crm_r12_lead_conversion_guard();

create or replace function public.crm_r12_paid_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.lead_id is not null or new.payment_confirmed_at is not null or new.status = 'won' then raise exception 'Utiliza el flujo autorizado R12'; end if;
    elsif new.lead_id is distinct from old.lead_id or new.payment_confirmed_at is distinct from old.payment_confirmed_at or (old.lead_id is not null and new.client_id is distinct from old.client_id) or (new.status = 'won' and old.status is distinct from new.status) then
      raise exception 'Utiliza el flujo autorizado R12';
    end if;
  end if;
  if new.status = 'won' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    if new.payment_confirmed_at is null or new.client_id is null or new.microsip_sale_confirmed is distinct from true or nullif(trim(new.microsip_folio), '') is null then
      raise exception 'Usa el cierre de venta pagada';
    end if;
    if new.lead_id is not null and not exists(select 1 from public.crm_leads l where l.id = new.lead_id and l.client_id = new.client_id) then
      raise exception 'Prospecto aún no convertido por cierre pagado';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_r12_paid_guard on public.crm_opportunities;
create trigger crm_r12_paid_guard before insert or update on public.crm_opportunities for each row execute function public.crm_r12_paid_guard();

create or replace function public.crm_r19_identity_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and (new.client_id is distinct from old.client_id or new.branch_id is distinct from old.branch_id or new.owner_id is distinct from old.owner_id) then
    raise exception 'La reasignación requiere un flujo autorizado';
  end if;
  return new;
end $$;
drop trigger if exists crm_r19_identity_guard on public.crm_opportunities;
create trigger crm_r19_identity_guard before update on public.crm_opportunities for each row execute function public.crm_r19_identity_guard();

create or replace function public.crm_r319_opp_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cid uuid; c public.crm_clients%rowtype;
begin
  if tg_op = 'UPDATE' then
    if new.client_id is not distinct from old.client_id and new.lead_id is not distinct from old.lead_id and new.branch_id is not distinct from old.branch_id then return new; end if;
  end if;
  cid := new.client_id;
  if cid is null and new.lead_id is not null then select client_id into cid from public.crm_leads where id = new.lead_id; end if;
  if cid is not null then
    select * into c from public.crm_clients where id = cid for share;
    if c.r319_archived_at is not null or (c.r319_cancelled_at is not null and new.branch_id = c.source_branch_id) then
      raise exception 'Cliente dado de baja: solicita reactivación a Dirección';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_r319_opp_guard on public.crm_opportunities;
create trigger crm_r319_opp_guard before insert or update of client_id, lead_id, branch_id on public.crm_opportunities for each row execute function public.crm_r319_opp_guard();

create or replace function public.crm_r3110_opp_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare archived timestamptz;
begin
  if new.lead_id is not null then
    select r3110_archived_at into archived from public.crm_leads where id = new.lead_id for share;
    if archived is not null then raise exception 'Prospecto en papelera'; end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_r3110_opp_guard on public.crm_opportunities;
create trigger crm_r3110_opp_guard before insert or update of lead_id on public.crm_opportunities for each row execute function public.crm_r3110_opp_guard();

create or replace function public.crm_r23_initial_lead() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id is null and not exists(select 1 from public.crm_r13_activities a where a.lead_id = new.id and a.kind in ('agenda', 'contacto')) then
    insert into public.crm_r13_activities(lead_id, author_id, kind, notes, due_date)
    values(new.id, coalesce(auth.uid(), new.assigned_to), 'agenda', 'Seguimiento inicial automático: contactar al prospecto.', (now() at time zone 'America/Mexico_City')::date);
  end if;
  return new;
end $$;
revoke all on function public.crm_r23_initial_lead() from public, anon, authenticated;
drop trigger if exists crm_r23_initial_lead on public.crm_leads;
create trigger crm_r23_initial_lead after insert on public.crm_leads for each row execute function public.crm_r23_initial_lead();

create or replace function public.crm_r23_quote_due() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.status = 'open' and new.stage is distinct from old.stage and new.stage::text in ('Cotizado en Microsip', 'Propuesta')
     and (new.next_follow_up_at is null or (new.next_follow_up_at at time zone 'America/Mexico_City')::date <= (now() at time zone 'America/Mexico_City')::date) then
    new.next_follow_up_at := (((now() at time zone 'America/Mexico_City')::date + 1) + time '12:00') at time zone 'America/Mexico_City';
  end if;
  return new;
end $$;
drop trigger if exists crm_r23_quote_due on public.crm_opportunities;
create trigger crm_r23_quote_due before update of stage on public.crm_opportunities for each row execute function public.crm_r23_quote_due();

create or replace function public.crm_r24_stamp_loss() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'lost' and (tg_op = 'INSERT' or old.status is distinct from new.status) then new.r24_lost_at = now();
  elsif new.status is distinct from 'lost' then new.r24_lost_at = null;
  end if;
  return new;
end $$;
drop trigger if exists crm_r24_stamp_loss on public.crm_opportunities;
create trigger crm_r24_stamp_loss before insert or update of status on public.crm_opportunities for each row execute function public.crm_r24_stamp_loss();

create or replace function public.crm_r31_stage() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.r31_stage_at := now();
  elsif new.stage is distinct from old.stage then new.r31_stage_at := now();
  else new.r31_stage_at := old.r31_stage_at;
  end if;
  return new;
end $$;
drop trigger if exists crm_r31_stage on public.crm_opportunities;
create trigger crm_r31_stage before insert or update on public.crm_opportunities for each row execute function public.crm_r31_stage();

create or replace function public.crm_r6_schedule() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.status = 'open' then
    if new.next_follow_up_at is null then raise exception 'Se requiere próxima acción.'; end if;
    update public.crm_tasks set status = 'Terminada', finished_at = now()
    where opportunity_id = new.id and status <> 'Terminada' and description = 'Próxima acción comercial obligatoria.'
      and (due_at is distinct from new.next_follow_up_at or assigned_to is distinct from new.owner_id or branch_id is distinct from new.branch_id);
    if not exists(select 1 from public.crm_tasks where opportunity_id = new.id and status <> 'Terminada' and contact_result is null and due_at = new.next_follow_up_at and assigned_to = new.owner_id) then
      insert into public.crm_tasks(title, branch_id, assigned_to, opportunity_id, client_id, due_at, priority, status, description)
      values('Seguimiento: ' || new.title, new.branch_id, new.owner_id, new.id, new.client_id, new.next_follow_up_at, 'Media', 'Pendiente', 'Próxima acción comercial obligatoria.');
    end if;
  else
    update public.crm_tasks set status = 'Terminada', finished_at = now()
    where opportunity_id = new.id and status <> 'Terminada' and description = 'Próxima acción comercial obligatoria.';
  end if;
  return new;
end $$;
drop trigger if exists crm_r6_schedule on public.crm_opportunities;
create trigger crm_r6_schedule after insert or update of next_follow_up_at, status, stage, owner_id, branch_id on public.crm_opportunities for each row execute function public.crm_r6_schedule();

create or replace function public.crm_r26_stage_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.stage is distinct from new.stage or old.status is distinct from new.status then
    insert into public.crm_r26_entries(opportunity_id, author_id, kind, title, notes)
    values(new.id, auth.uid(), 'etapa', 'Cambio de etapa', old.stage::text || ' → ' || new.stage::text || ' (' || new.status::text || ')');
  end if;
  if old.next_follow_up_at is distinct from new.next_follow_up_at and new.next_follow_up_at is not null then
    insert into public.crm_r26_entries(opportunity_id, author_id, kind, title, notes, visit_date)
    values(new.id, auth.uid(), 'contacto', 'Seguimiento programado', 'Fecha de próxima acción actualizada', (new.next_follow_up_at at time zone 'America/Mexico_City')::date);
  end if;
  return new;
end $$;
revoke all on function public.crm_r26_stage_log() from public, anon, authenticated;
drop trigger if exists crm_r26_stage_log on public.crm_opportunities;
create trigger crm_r26_stage_log after update on public.crm_opportunities for each row execute function public.crm_r26_stage_log();

create or replace function public.crm_r31_postventa() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'won' and new.microsip_sale_confirmed is true and new.payment_confirmed_at is not null then
    if not exists(select 1 from public.crm_tasks where opportunity_id = new.id and description in ('R31: seguimiento de posventa automático.', 'R31.13: seguimiento de posventa automático. Enviar mensaje al cliente para confirmar satisfacción y detectar incidencias.')) then
      insert into public.crm_tasks(title, branch_id, assigned_to, opportunity_id, client_id, due_at, priority, status, description)
      values('Posventa: ' || new.title, new.branch_id, new.owner_id, new.id, new.client_id, new.payment_confirmed_at + interval '7 days', 'Media', 'Pendiente', 'R31.13: seguimiento de posventa automático. Enviar mensaje al cliente para confirmar satisfacción y detectar incidencias.');
    end if;
  end if;
  return new;
end $$;
revoke all on function public.crm_r31_postventa() from public, anon, authenticated;
drop trigger if exists crm_r31_postventa on public.crm_opportunities;
create trigger crm_r31_postventa after insert or update on public.crm_opportunities for each row execute function public.crm_r31_postventa();

-- ----------------------------------------------------------------------------
-- 8. FUNCIONES RPC DEL CRM
-- ----------------------------------------------------------------------------

create or replace function public.crm_r17_lookup(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := trim(coalesce(p_query, '')); result jsonb;
begin
  if not exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role in ('director', 'manager', 'seller', 'coordinator')) then
    raise exception 'Sin permiso de búsqueda';
  end if;
  if length(q) < 3 or length(q) > 254 then raise exception 'Ingresa un identificador completo'; end if;
  with contacts as (
    select l.id, 'lead'::text kind, l.full_name, l.phone, l.email, l.rfc, l.branch_id, l.assigned_to owner_id, l.segment::text segment, l.created_at
    from public.crm_leads l where l.client_id is null
    union all
    select c.id, 'client', c.full_name, c.phone, c.email, c.rfc, c.source_branch_id, coalesce(c.r29_owner_id, c.created_by), c.segment::text, c.created_at
    from public.crm_clients c
  ), matches as (
    select c.*, (
      (q ~ '^[+0-9 ()-]+$' and length(public.crm_r5_phone(q)) >= 8 and public.crm_r5_phone(q) = public.crm_r5_phone(c.phone))
      or (position('@' in q) > 0 and public.crm_r5_email(q) = public.crm_r5_email(c.email))
      or (public.crm_r5_rfc(q) ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' and public.crm_r5_rfc(q) = public.crm_r5_rfc(c.rfc))
    ) is true as verified
    from contacts c
    where public.crm_r5_name(q) = public.crm_r5_name(c.full_name)
      or (q ~ '^[+0-9 ()-]+$' and length(public.crm_r5_phone(q)) >= 8 and public.crm_r5_phone(q) = public.crm_r5_phone(c.phone))
      or (position('@' in q) > 0 and public.crm_r5_email(q) = public.crm_r5_email(c.email))
      or (public.crm_r5_rfc(q) ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' and public.crm_r5_rfc(q) = public.crm_r5_rfc(c.rfc))
    limit 20
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'kind', m.kind, 'name', m.full_name, 'branch_id', m.branch_id,
    'branch', b.name, 'owner', p.full_name, 'created_at', m.created_at,
    'verified', m.verified, 'segment', m.segment,
    'open', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'branch', ob.name, 'owner', op.full_name, 'pipeline', o.pipeline, 'stage', o.stage, 'last_contact', o.last_contact_at))
      from public.crm_opportunities o
      left join public.crm_branches ob on ob.id = o.branch_id
      left join public.crm_profiles op on op.user_id = o.owner_id
      where o.status = 'open' and ((m.kind = 'lead' and o.lead_id = m.id) or (m.kind = 'client' and o.client_id = m.id))
    ), '[]'::jsonb)
  )), '[]'::jsonb)
  into result
  from matches m
  left join public.crm_branches b on b.id = m.branch_id
  left join public.crm_profiles p on p.user_id = m.owner_id;
  return result;
end $$;
revoke all on function public.crm_r17_lookup(text) from public, anon;
grant execute on function public.crm_r17_lookup(text) to authenticated;

create or replace function public.crm_r319_lookup(p_query text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    jsonb_agg(
      m.item || case when c.id is null then '{}'::jsonb else jsonb_build_object('r319_archived', c.r319_archived_at is not null, 'r319_cancelled', c.r319_cancelled_at is not null) end
      order by m.ord
    ), '[]'::jsonb
  )
  from jsonb_array_elements(public.crm_r17_lookup(p_query)) with ordinality m(item, ord)
  left join public.crm_clients c on m.item->>'kind' = 'client' and c.id::text = m.item->>'id'
$$;
revoke all on function public.crm_r319_lookup(text) from public, anon;
grant execute on function public.crm_r319_lookup(text) to authenticated;

create or replace function public.crm_r17_my_contacts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id, x.name), '{}'::jsonb)
  from (
    select o.id, coalesce(c.full_name, l.full_name, 'Contacto') name
    from public.crm_opportunities o
    left join public.crm_leads l on l.id = o.lead_id
    left join public.crm_clients c on c.id = o.client_id
    where public.crm_r12_can_write(o.branch_id, o.owner_id)
    limit 1000
  ) x
$$;
revoke all on function public.crm_r17_my_contacts() from public, anon;
grant execute on function public.crm_r17_my_contacts() to authenticated;

create or replace function public.crm_r17_action(
  p_query text, p_id uuid, p_kind text, p_action text, p_branch smallint, p_owner uuid,
  p_opp uuid, p_notes text, p_title text, p_pipeline text, p_amount numeric, p_next timestamptz, p_segment text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb; o public.crm_opportunities%rowtype; v public.crm_opportunities%rowtype; l public.crm_leads%rowtype;
  origin smallint; original uuid; lid uuid; cid uuid; oid uuid; eid uuid; first_stage text;
begin
  if not public.crm_r12_can_write(p_branch, p_owner)
     or not exists(select 1 from public.crm_profiles p where p.user_id = p_owner and p.active and ((p.role in ('seller', 'manager') and p.branch_id = p_branch) or (p.role = 'director' and p.user_id = auth.uid()))) then
    raise exception 'Responsable sin permiso';
  end if;
  if p_action is null or p_kind is null or p_action not in ('atencion', 'nueva', 'transferencia') or p_kind not in ('lead', 'client') or length(trim(coalesce(p_notes, ''))) not between 1 and 2000 then
    raise exception 'Completa la acción y el motivo';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(527105, 5);
  select x into m from jsonb_array_elements(public.crm_r17_lookup(p_query)) x where x->>'id' = p_id::text and x->>'kind' = p_kind and (x->>'verified')::boolean;
  if m is null then raise exception 'Confirma identidad con teléfono, correo o RFC exactos; vuelve a buscar si se convirtió'; end if;
  if p_kind = 'lead' then
    select * into l from public.crm_leads where id = p_id for update;
    lid := l.id; origin := l.branch_id; original := l.assigned_to;
  else
    select id, source_branch_id, coalesce(r29_owner_id, created_by) into cid, origin, original from public.crm_clients where id = p_id;
  end if;
  if origin is null then raise exception 'Contacto sin sucursal de origen: consulta a Dirección'; end if;
  if p_action in ('atencion', 'transferencia') and p_opp is null then
    o.branch_id := origin; o.owner_id := original;
  elsif p_action in ('atencion', 'transferencia') then
    select * into o from public.crm_opportunities where id = p_opp and status = 'open' and ((lid is not null and lead_id = lid) or (cid is not null and client_id = cid));
    if not found then raise exception 'Selecciona una oportunidad abierta del contacto'; end if;
    oid := o.id;
  else
    first_stage := case p_pipeline when 'materiales' then 'Nuevo' when 'instala' then 'Solicitud' when 'proyectos' then 'Proyecto detectado' end;
    if first_stage is null or length(trim(coalesce(p_title, ''))) not between 1 and 200 or p_amount is null or p_amount < 0 or p_next is null or p_next < now() - interval '1 day' then
      raise exception 'Completa los datos de la oportunidad';
    end if;
    if exists(select 1 from public.crm_opportunities where status = 'open' and ((lid is not null and lead_id = lid) or (cid is not null and client_id = cid)) and pipeline::text = p_pipeline and public.crm_r5_name(title) = public.crm_r5_name(p_title)) then
      raise exception 'Ya existe una oportunidad abierta con ese título y proceso';
    end if;
    if lid is not null and l.segment is null then
      if p_segment is null then raise exception 'Selecciona segmento'; end if;
      update public.crm_leads set segment = p_segment where id = lid;
    end if;
    v := jsonb_populate_record(null::public.crm_opportunities, jsonb_build_object('pipeline', p_pipeline, 'stage', first_stage, 'status', 'open'));
    insert into public.crm_opportunities(title, lead_id, client_id, branch_id, owner_id, pipeline, stage, status, amount_mxn, probability, next_follow_up_at)
    values(trim(p_title), lid, cid, p_branch, p_owner, v.pipeline, v.stage, v.status, p_amount, 15, p_next) returning id into oid;
    o.branch_id := p_branch; o.owner_id := p_owner;
  end if;
  insert into public.crm_r17_events(actor_id, actor_branch, origin_branch, origin_owner, target_branch, target_owner, contact_name, lead_id, client_id, opportunity_id, kind, notes)
  values(auth.uid(), p_branch, origin, original, o.branch_id, o.owner_id, m->>'name', lid, cid, oid, p_action, trim(p_notes)) returning id into eid;
  return eid;
end $$;
revoke all on function public.crm_r17_action(text, uuid, text, text, smallint, uuid, uuid, text, text, text, numeric, timestamptz, text) from public, anon;
grant execute on function public.crm_r17_action(text, uuid, text, text, smallint, uuid, uuid, text, text, text, numeric, timestamptz, text) to authenticated;

create or replace function public.crm_r17_review(p_event uuid, p_state text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_state is null or p_state not in ('revisado', 'rechazado') or not exists(select 1 from public.crm_profiles where user_id = auth.uid() and active and role = 'director') then
    raise exception 'Sin permiso';
  end if;
  update public.crm_r17_events set state = p_state where id = p_event and state = 'pendiente';
  if not found then raise exception 'Solicitud no disponible'; end if;
end $$;
revoke all on function public.crm_r17_review(uuid, text) from public, anon;
grant execute on function public.crm_r17_review(uuid, text) to authenticated;

create or replace function public.crm_r18_shared() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select distinct on (e.lead_id, e.client_id) e.contact_name as name, b.name as branch, e.kind, e.created_at as last_at
    from public.crm_r17_events e
    join public.crm_profiles p on p.user_id = auth.uid() and p.active
    left join public.crm_branches b on b.id = e.origin_branch
    where e.actor_branch <> e.origin_branch
      and (p.role = 'director' or (p.role = 'manager' and p.branch_id = e.actor_branch) or (p.role = 'seller' and p.user_id = e.actor_id))
    order by e.lead_id, e.client_id, e.created_at desc limit 200
  ) x
$$;
revoke all on function public.crm_r18_shared() from public, anon;
grant execute on function public.crm_r18_shared() to authenticated;

create or replace function public.crm_r20_events() returns jsonb
language sql stable security definer set search_path = '' as $$
  with visible as (
    select e.*, coalesce(a.full_name, 'Usuario') actor_name, coalesce(b.name, 'Sucursal') actor_branch_name,
      (e.actor_id <> p.user_id and (
        p.role = 'director'
        or (p.role = 'manager' and p.branch_id in (e.origin_branch, e.target_branch))
        or (p.role in ('seller', 'manager') and (
          p.user_id in (e.origin_owner, e.target_owner)
          or exists(select 1 from public.crm_opportunities o where o.owner_id = p.user_id and o.status = 'open' and o.branch_id = e.origin_branch and ((e.client_id is not null and o.client_id = e.client_id) or (e.lead_id is not null and o.lead_id = e.lead_id)))
        ))
      )) as incoming,
      r.read_at
    from public.crm_r17_events e
    join public.crm_profiles p on p.user_id = auth.uid() and p.active and p.role in ('director', 'manager', 'seller')
    left join public.crm_profiles a on a.user_id = e.actor_id
    left join public.crm_branches b on b.id = e.actor_branch
    left join public.crm_r20_reads r on r.event_id = e.id and r.user_id = p.user_id
  ), limited as (select * from visible where incoming or actor_id = auth.uid() order by created_at desc limit 200)
  select jsonb_build_object(
    'unread', (select count(*) from visible where incoming and read_at is null),
    'rows', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc) from limited l), '[]'::jsonb)
  )
$$;
revoke all on function public.crm_r20_events() from public, anon;
grant execute on function public.crm_r20_events() to authenticated;

create or replace function public.crm_r20_read(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from jsonb_array_elements(public.crm_r20_events()->'rows') x where x->>'id' = p_event::text and (x->>'incoming')::boolean) then
    raise exception 'Aviso no disponible';
  end if;
  insert into public.crm_r20_reads(event_id, user_id) values(p_event, auth.uid()) on conflict do nothing;
end $$;
revoke all on function public.crm_r20_read(uuid) from public, anon;
grant execute on function public.crm_r20_read(uuid) to authenticated;

create or replace function public.crm_r20_action(
  p_query text, p_id uuid, p_kind text, p_action text, p_branch smallint, p_owner uuid,
  p_opp uuid, p_notes text, p_title text, p_pipeline text, p_amount numeric, p_next timestamptz,
  p_segment text, p_channel text, p_result text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare eid uuid;
begin
  if p_channel is not null and p_channel not in ('Llamada', 'WhatsApp', 'Visita', 'Correo', 'Otro') then raise exception 'Medio inválido'; end if;
  if p_result is not null and p_result not in ('Interesado', 'Solicita cotización', 'Agendó visita', 'Sin respuesta', 'Consulta resuelta', 'Otro') then raise exception 'Resultado inválido'; end if;
  eid := public.crm_r17_action(p_query, p_id, p_kind, p_action, p_branch, p_owner, p_opp, p_notes, p_title, p_pipeline, p_amount, p_next, p_segment);
  update public.crm_r17_events set contact_channel = p_channel, contact_result = p_result, next_follow_up_at = p_next where id = eid and actor_id = auth.uid();
  return eid;
end $$;
revoke all on function public.crm_r20_action(text, uuid, text, text, smallint, uuid, uuid, text, text, text, numeric, timestamptz, text, text, text) from public, anon;
grant execute on function public.crm_r20_action(text, uuid, text, text, smallint, uuid, uuid, text, text, text, numeric, timestamptz, text, text, text) to authenticated;

create or replace function public.crm_r12_create_lead_opportunity(
  p_lead uuid, p_title text, p_branch smallint, p_owner uuid, p_pipeline text,
  p_amount numeric, p_next timestamptz, p_folio text, p_segment text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.crm_leads%rowtype; v public.crm_opportunities%rowtype; oid uuid; first_stage text;
begin
  if auth.uid() is null then raise exception 'Sesión requerida'; end if;
  perform pg_catalog.pg_advisory_xact_lock(527105, 5);
  select * into l from public.crm_leads where id = p_lead for update;
  if not found or not public.crm_r12_can_write(l.branch_id, l.assigned_to) or not public.crm_r12_can_write(p_branch, p_owner) then
    raise exception 'Prospecto o asignación sin permiso';
  end if;
  if not exists(select 1 from public.crm_branches where id = p_branch)
     or not exists(select 1 from public.crm_profiles p where p.user_id = p_owner and p.active and ((p.role in ('seller', 'manager') and p.branch_id = p_branch) or (p.role = 'director' and p.user_id = auth.uid()))) then
    raise exception 'Responsable o sucursal inválidos';
  end if;
  first_stage := case p_pipeline when 'materiales' then 'Nuevo' when 'instala' then 'Solicitud' when 'proyectos' then 'Proyecto detectado' end;
  if first_stage is null or nullif(trim(p_title), '') is null or p_amount is null or p_amount < 0 or p_next is null then
    raise exception 'Datos comerciales incompletos';
  end if;
  if l.segment is null and nullif(trim(p_segment), '') is not null then
    update public.crm_leads set segment = p_segment where id = l.id;
  end if;
  v := pg_catalog.jsonb_populate_record(null::public.crm_opportunities, pg_catalog.jsonb_build_object('pipeline', p_pipeline, 'stage', first_stage, 'status', 'open'));
  insert into public.crm_opportunities(title, lead_id, client_id, branch_id, owner_id, pipeline, stage, status, amount_mxn, probability, next_follow_up_at, microsip_folio)
  values(trim(p_title), l.id, l.client_id, p_branch, p_owner, v.pipeline, v.stage, v.status, p_amount, 15, p_next, nullif(trim(p_folio), '')) returning id into oid;
  return oid;
end $$;
revoke all on function public.crm_r12_create_lead_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text, text) from public, anon;
grant execute on function public.crm_r12_create_lead_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text, text) to authenticated;

create or replace function public.crm_r19_create_client_opportunity(
  p_client uuid, p_title text, p_branch smallint, p_owner uuid, p_pipeline text,
  p_amount numeric, p_next timestamptz, p_folio text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.crm_clients%rowtype; v public.crm_opportunities%rowtype; oid uuid; first_stage text;
begin
  if auth.uid() is null or not public.crm_r12_can_write(p_branch, p_owner) then raise exception 'Asignación sin permiso'; end if;
  if not exists(select 1 from public.crm_branches where id = p_branch)
     or not exists(select 1 from public.crm_profiles p where p.user_id = p_owner and p.active and ((p.role in ('seller', 'manager') and p.branch_id = p_branch) or (p.role = 'director' and p.user_id = auth.uid()))) then
    raise exception 'Responsable o sucursal inválidos';
  end if;
  select * into c from public.crm_clients where id = p_client;
  if not found then raise exception 'Cliente no disponible'; end if;
  if not exists(
    select 1 from public.crm_profiles p
    where p.user_id = auth.uid() and p.active
      and (p.role = 'director' or (p.branch_id = p_branch and p.role in ('manager', 'seller') and (c.source_branch_id = p_branch or exists(select 1 from public.crm_r17_events e where e.client_id = c.id and e.actor_branch = p_branch and (p.role = 'manager' or e.actor_id = p.user_id)))))
  ) then
    raise exception 'Cliente de otra sucursal: utiliza el directorio global';
  end if;
  first_stage := case p_pipeline when 'materiales' then 'Nuevo' when 'instala' then 'Solicitud' when 'proyectos' then 'Proyecto detectado' end;
  if first_stage is null or length(trim(coalesce(p_title, ''))) not between 1 and 200 or p_amount is null or p_amount < 0 or p_next is null or (p_next at time zone 'America/Mexico_City')::date < (now() at time zone 'America/Mexico_City')::date then
    raise exception 'Completa los datos y una fecha vigente';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(527105, 5);
  if exists(select 1 from public.crm_opportunities where client_id = p_client and status = 'open' and pipeline::text = p_pipeline and public.crm_r5_name(title) = public.crm_r5_name(p_title)) then
    raise exception 'Ya existe una oportunidad abierta con ese título y proceso';
  end if;
  v := pg_catalog.jsonb_populate_record(null::public.crm_opportunities, pg_catalog.jsonb_build_object('pipeline', p_pipeline, 'stage', first_stage, 'status', 'open'));
  insert into public.crm_opportunities(title, client_id, branch_id, owner_id, pipeline, stage, status, amount_mxn, probability, next_follow_up_at, microsip_folio)
  values(trim(p_title), p_client, p_branch, p_owner, v.pipeline, v.stage, v.status, p_amount, 15, p_next, nullif(trim(p_folio), '')) returning id into oid;
  return oid;
end $$;
revoke all on function public.crm_r19_create_client_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text) from public, anon;
grant execute on function public.crm_r19_create_client_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text) to authenticated;

create or replace function public.crm_r315_create_lead_opportunity(
  p_lead uuid, p_title text, p_branch smallint, p_owner uuid, p_pipeline text,
  p_amount numeric, p_next timestamptz, p_folio text, p_segment text, p_description text
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare oid uuid;
begin
  if length(trim(coalesce(p_description, ''))) not between 1 and 5000 then raise exception 'Detalle obligatorio (1 a 5000 caracteres)'; end if;
  oid := public.crm_r12_create_lead_opportunity(p_lead, p_title, p_branch, p_owner, p_pipeline, p_amount, p_next, p_folio, p_segment);
  update public.crm_opportunities set r315_description = trim(p_description) where id = oid;
  if not found then raise exception 'No se pudo guardar el detalle'; end if;
  return oid;
end $$;
revoke all on function public.crm_r315_create_lead_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text, text, text) from public, anon;
grant execute on function public.crm_r315_create_lead_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text, text, text) to authenticated;

create or replace function public.crm_r315_create_client_opportunity(
  p_client uuid, p_title text, p_branch smallint, p_owner uuid, p_pipeline text,
  p_amount numeric, p_next timestamptz, p_folio text, p_description text
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare oid uuid;
begin
  if length(trim(coalesce(p_description, ''))) not between 1 and 5000 then raise exception 'Detalle obligatorio (1 a 5000 caracteres)'; end if;
  oid := public.crm_r19_create_client_opportunity(p_client, p_title, p_branch, p_owner, p_pipeline, p_amount, p_next, p_folio);
  update public.crm_opportunities set r315_description = trim(p_description) where id = oid;
  if not found then raise exception 'No se pudo guardar el detalle'; end if;
  return oid;
end $$;
revoke all on function public.crm_r315_create_client_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text, text) from public, anon;
grant execute on function public.crm_r315_create_client_opportunity(uuid, text, smallint, uuid, text, numeric, timestamptz, text, text) to authenticated;

create or replace function public.crm_r12_close_paid(p_opp uuid, p_folio text, p_paid boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o public.crm_opportunities%rowtype; l public.crm_leads%rowtype; cid uuid;
begin
  if auth.uid() is null or p_paid is distinct from true or nullif(trim(p_folio), '') is null then
    raise exception 'Confirma pago y folio Microsip';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(527105, 5);
  select * into o from public.crm_opportunities where id = p_opp;
  if not found or not public.crm_r12_can_write(o.branch_id, o.owner_id) then raise exception 'Oportunidad sin permiso'; end if;
  if o.lead_id is not null then
    select * into l from public.crm_leads where id = o.lead_id for update;
    if not found then raise exception 'Prospecto no disponible'; end if;
  end if;
  select * into o from public.crm_opportunities where id = p_opp for update;
  if not found or o.status <> 'open' or not public.crm_r12_can_write(o.branch_id, o.owner_id) then raise exception 'Oportunidad no abierta o sin permiso'; end if;
  cid := o.client_id;
  if o.lead_id is not null then
    cid := coalesce(l.client_id, cid);
    if cid is null then
      if l.segment is null then raise exception 'Completa el segmento del prospecto antes de cerrar la primera venta'; end if;
      insert into public.crm_clients(full_name, phone, email, rfc, source_branch_id, source, company, segment, referred_by_client_id, referred_by_name, treatment, secondary_phone, job_title, region, municipality, postal_code, address, website, instagram, birthday, preferred_channel, commercial_potential, notes)
      values(l.full_name, l.phone, l.email, l.rfc, l.branch_id, l.source, l.company, l.segment, l.referred_by_client_id, l.referred_by_name, l.treatment, l.secondary_phone, l.job_title, l.region, l.municipality, l.postal_code, l.address, l.website, l.instagram, l.birthday, l.preferred_channel, l.commercial_potential, l.notes)
      returning id into cid;
    end if;
    update public.crm_leads set status = 'Convertido', client_id = cid where id = l.id;
    update public.crm_opportunities set client_id = cid where lead_id = l.id and client_id is null;
    update public.crm_tasks set client_id = cid where opportunity_id in (select id from public.crm_opportunities where lead_id = l.id) and client_id is null;
  end if;
  if cid is null then raise exception 'Contacto no disponible'; end if;
  update public.crm_opportunities
  set client_id = cid, status = 'won', stage = 'Resultado', probability = 100, microsip_folio = trim(p_folio), microsip_sale_confirmed = true, payment_confirmed_at = now()
  where id = p_opp;
  return cid;
end $$;
revoke all on function public.crm_r12_close_paid(uuid, text, boolean) from public, anon;
grant execute on function public.crm_r12_close_paid(uuid, text, boolean) to authenticated;

create or replace function public.crm_r6_followup(opp_id uuid, channel text, outcome text, notes text, next_at timestamptz) returns void
language plpgsql security invoker set search_path = '' as $$
declare o public.crm_opportunities%rowtype;
begin
  if auth.uid() is null then raise exception 'Sesión requerida'; end if;
  if nullif(trim(notes), '') is null or next_at is null or (next_at at time zone 'America/Mexico_City')::date < (now() at time zone 'America/Mexico_City')::date then
    raise exception 'Comentarios y próxima fecha vigente obligatorios';
  end if;
  if channel is null or channel not in ('WhatsApp', 'Llamada', 'Correo', 'Visita') or outcome is null or outcome not in ('No contestó', 'Cliente interesado', 'Solicita seguimiento', 'Solicita cotización', 'Cotización enviada', 'En negociación', 'Visita programada', 'No interesado') then
    raise exception 'Resultado o medio inválido';
  end if;
  select * into o from public.crm_opportunities where id = opp_id and status = 'open' for update;
  if not found then raise exception 'Oportunidad no disponible'; end if;
  if not exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and (p.role = 'director' or (p.role = 'manager' and p.branch_id = o.branch_id) or (p.role = 'seller' and p.user_id = o.owner_id and p.branch_id = o.branch_id))) then
    raise exception 'Sin permiso';
  end if;
  update public.crm_tasks set status = 'Terminada', finished_at = now() where opportunity_id = o.id and status <> 'Terminada' and description = 'Próxima acción comercial obligatoria.';
  insert into public.crm_tasks(title, branch_id, assigned_to, opportunity_id, client_id, due_at, priority, status, description, finished_at, contact_result, contact_channel)
  values('Contacto: ' || o.title, o.branch_id, o.owner_id, o.id, o.client_id, now(), 'Media', 'Terminada', notes, now(), outcome, channel);
  update public.crm_opportunities set last_contact_at = now(), next_follow_up_at = next_at where id = o.id;
end $$;
revoke all on function public.crm_r6_followup(uuid, text, text, text, timestamptz) from public, anon;
grant execute on function public.crm_r6_followup(uuid, text, text, text, timestamptz) to authenticated;

create or replace function public.crm_r315_followup(p_id uuid, p_opp uuid, p_channel text, p_outcome text, p_notes text, p_next timestamptz, p_evidence text[]) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare o public.crm_opportunities%rowtype; v_path text; v_existing public.crm_tasks%rowtype;
begin
  if auth.uid() is null or p_id is null then raise exception 'Sesión requerida'; end if;
  select * into o from public.crm_opportunities where id = p_opp for update;
  if not found or not public.crm_r12_can_write(o.branch_id, o.owner_id) then raise exception 'Oportunidad sin permiso'; end if;
  select * into v_existing from public.crm_tasks where id = p_id;
  if found then
    if v_existing.opportunity_id = p_opp and v_existing.r315_contact_author = auth.uid() and v_existing.r315_evidence = coalesce(p_evidence, '{}') and v_existing.description = trim(p_notes) and v_existing.contact_channel = p_channel and v_existing.contact_result = p_outcome then
      return p_id;
    end if;
    raise exception 'Identificador de seguimiento en uso';
  end if;
  if o.status <> 'open' then raise exception 'Oportunidad no abierta'; end if;
  if nullif(trim(p_notes), '') is null or p_next is null or (p_next at time zone 'America/Mexico_City')::date < (now() at time zone 'America/Mexico_City')::date then
    raise exception 'Comentarios y próxima fecha vigente obligatorios';
  end if;
  if p_channel is null or p_channel not in ('WhatsApp', 'Llamada', 'Correo', 'Visita') or p_outcome is null or p_outcome not in ('No contestó', 'Cliente interesado', 'Solicita seguimiento', 'Solicita cotización', 'Cotización enviada', 'En negociación', 'Visita programada', 'No interesado') then
    raise exception 'Resultado o medio inválido';
  end if;
  if coalesce(cardinality(p_evidence), 0) > 5 then raise exception 'Máximo cinco archivos'; end if;
  foreach v_path in array coalesce(p_evidence, '{}'::text[]) loop
    if v_path is null or split_part(v_path, '/', 1) <> 'opportunity' or split_part(v_path, '/', 2) <> p_opp::text or split_part(v_path, '/', 3) <> 'Seguimiento' or array_length(string_to_array(v_path, '/'), 1) <> 4 or left(split_part(v_path, '/', 4), 37) <> p_id::text || '_' then
      raise exception 'Ruta de evidencia inválida';
    end if;
    if not exists(select 1 from storage.objects where bucket_id = 'crm-r25-docs' and name = v_path) then raise exception 'Archivo no disponible'; end if;
  end loop;
  update public.crm_tasks set status = 'Terminada', finished_at = now() where opportunity_id = o.id and status <> 'Terminada' and description = 'Próxima acción comercial obligatoria.';
  insert into public.crm_tasks(id, title, branch_id, assigned_to, opportunity_id, client_id, due_at, priority, status, description, finished_at, contact_result, contact_channel, r315_evidence, r315_contact_author)
  values(p_id, 'Contacto: ' || o.title, o.branch_id, o.owner_id, o.id, o.client_id, now(), 'Media', 'Terminada', trim(p_notes), now(), p_outcome, p_channel, coalesce(p_evidence, '{}'), auth.uid());
  update public.crm_opportunities set last_contact_at = now(), next_follow_up_at = p_next where id = o.id;
  return p_id;
end $$;
revoke all on function public.crm_r315_followup(uuid, uuid, text, text, text, timestamptz, text[]) from public, anon;
grant execute on function public.crm_r315_followup(uuid, uuid, text, text, text, timestamptz, text[]) to authenticated;

create or replace function public.crm_r25_import(p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare r jsonb; oid uuid; n integer; total integer := 0; amt numeric;
begin
  if not exists(select 1 from public.crm_profiles where user_id = auth.uid() and active and role = 'director') then raise exception 'Solo Dirección'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 200 then raise exception 'Lote inválido'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    amt := (r->>'amount')::numeric;
    if amt is null or amt <= 0 or amt > 999999999999.99 or amt <> round(amt, 2) or nullif(trim(r->>'folio'), '') is null then
      raise exception 'Importe o folio inválido';
    end if;
    select count(*), min(o.id::text)::uuid into n, oid
    from public.crm_opportunities o join public.crm_branches b on b.id = o.branch_id
    where b.name = r->>'branch' and trim(o.microsip_folio) = trim(r->>'folio') and o.status = 'won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at is not null;
    if n <> 1 then raise exception 'Folio sin coincidencia única pagada: %', r->>'folio'; end if;
    insert into public.crm_r24_sales(opportunity_id, amount) values(oid, amt);
    total := total + 1;
  end loop;
  return total;
end $$;
revoke all on function public.crm_r25_import(jsonb) from public, anon;
grant execute on function public.crm_r25_import(jsonb) to authenticated;

create or replace function public.crm_r28_edit_surface(p_id uuid, p_title text, p_material text, p_width numeric, p_height numeric, p_deduction numeric, p_waste numeric, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
declare oldrow public.crm_r26_entries%rowtype;
begin
  select * into oldrow from public.crm_r26_entries where id = p_id and kind = 'superficie' for update;
  if not found or not public.crm_r26_access(oldrow.opportunity_id) then raise exception 'Superficie no disponible'; end if;
  update public.crm_r26_entries
  set title = trim(p_title), material = p_material, width_m = p_width, height_m = p_height, deduction_m2 = p_deduction, waste_pct = p_waste, notes = coalesce(p_notes, '')
  where id = p_id;
  insert into public.crm_r26_entries(opportunity_id, author_id, kind, title, notes)
  values(oldrow.opportunity_id, auth.uid(), 'nota', 'Superficie editada', left(oldrow.title || ' · Medidas anteriores: ' || oldrow.width_m || ' × ' || oldrow.height_m || ' m; descuento: ' || oldrow.deduction_m2 || '; desperdicio: ' || oldrow.waste_pct || '% · Material anterior: ' || coalesce(oldrow.material, '') || ' · Notas anteriores: ' || oldrow.notes, 5000));
end $$;
revoke all on function public.crm_r28_edit_surface(uuid, text, text, numeric, numeric, numeric, numeric, text) from public, anon;
grant execute on function public.crm_r28_edit_surface(uuid, text, text, numeric, numeric, numeric, numeric, text) to authenticated;

create or replace function public.crm_r29_transfer(p_branch smallint, p_kind text, p_id uuid, p_source uuid, p_target uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ls uuid[]; cs uuid[]; os uuid[]; n int; result jsonb; actor uuid := auth.uid();
begin
  if not exists(select 1 from public.crm_profiles where user_id = actor and active and (role = 'director' or (role = 'manager' and branch_id = p_branch))) then
    raise exception 'Sin permiso';
  end if;
  if not exists(select 1 from public.crm_profiles where user_id = p_target and active and role = 'seller' and branch_id = p_branch) then
    raise exception 'Destino inválido';
  end if;
  if nullif(trim(p_reason), '') is null or length(p_reason) > 1000 or p_kind not in ('bulk', 'client', 'lead') then
    raise exception 'Datos inválidos';
  end if;
  if p_kind = 'bulk' and (p_source is null or p_source = p_target or not exists(select 1 from public.crm_profiles where user_id = p_source and branch_id = p_branch and role in ('seller', 'manager'))) then
    raise exception 'Origen inválido';
  end if;
  select coalesce(array_agg(id), '{}') into ls from public.crm_leads where branch_id = p_branch and client_id is null and ((p_kind = 'bulk' and assigned_to = p_source) or (p_kind = 'lead' and id = p_id));
  select coalesce(array_agg(id), '{}') into cs from public.crm_clients where source_branch_id = p_branch and ((p_kind = 'bulk' and coalesce(r29_owner_id, created_by) = p_source) or (p_kind = 'client' and id = p_id));
  if (p_kind = 'lead' and cardinality(ls) = 0) or (p_kind = 'client' and cardinality(cs) = 0) then
    raise exception 'Contacto no disponible en esta sucursal';
  end if;
  select coalesce(array_agg(id), '{}') into os from public.crm_opportunities where branch_id = p_branch and status = 'open' and ((p_kind = 'bulk' and owner_id = p_source) or (p_kind <> 'bulk' and (lead_id = any(ls) or client_id = any(cs))));
  update public.crm_leads set assigned_to = p_target where id = any(ls);
  update public.crm_clients set r29_owner_id = p_target where id = any(cs);
  update public.crm_opportunities set owner_id = p_target where id = any(os);
  update public.crm_tasks set assigned_to = p_target where branch_id = p_branch and status <> 'Terminada' and (opportunity_id = any(os) or (opportunity_id is null and ((p_kind = 'bulk' and assigned_to = p_source) or client_id = any(cs))));
  get diagnostics n = row_count;
  result := jsonb_build_object('prospectos', cardinality(ls), 'clientes', cardinality(cs), 'oportunidades', cardinality(os), 'tareas', n);
  insert into public.crm_r29_transfers(branch_id, actor_id, target_id, source_id, kind, contact_id, reason, counts)
  values(p_branch, actor, p_target, p_source, p_kind, p_id, p_reason, result);
  return result;
end $$;
revoke all on function public.crm_r29_transfer(smallint, text, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.crm_r29_transfer(smallint, text, uuid, uuid, uuid, text) to authenticated;

create or replace function public.crm_r291_directory()
returns table(user_id uuid, full_name text, role text, branch_id smallint, active boolean)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.full_name::text, p.role::text, p.branch_id::smallint, p.active
  from public.crm_profiles p
  join public.crm_profiles a on a.user_id = auth.uid() and a.active
  where a.role in ('director', 'coordinator')
    or (a.role in ('manager', 'seller') and (p.user_id = a.user_id or (p.branch_id = a.branch_id and p.role in ('manager', 'seller'))))
$$;
revoke all on function public.crm_r291_directory() from public, anon;
grant execute on function public.crm_r291_directory() to authenticated;

create or replace function public.crm_r319_status(p_id uuid, p_action text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.crm_profiles%rowtype; c public.crm_clients%rowtype; why text := trim(coalesce(p_reason, ''));
begin
  select * into a from public.crm_profiles where user_id = auth.uid() and active;
  if not found or a.role not in ('director', 'manager') then raise exception 'Sin permiso'; end if;
  if p_action is null or p_action not in ('cancel', 'archive', 'restore') or length(why) < 3 or length(why) > 1000 then
    raise exception 'Motivo o acción inválida';
  end if;
  select * into c from public.crm_clients where id = p_id for update;
  if not found then raise exception 'Cliente no disponible'; end if;
  if p_action = 'cancel' then
    if a.role = 'director' or a.branch_id is distinct from c.source_branch_id then raise exception 'Solo la sucursal de origen y el responsable autorizado pueden cancelar'; end if;
    if c.r319_cancelled_at is not null or c.r319_archived_at is not null then raise exception 'Cliente ya dado de baja'; end if;
    update public.crm_clients set r319_cancelled_at = now(), r319_cancelled_by = a.user_id, r319_cancel_reason = why where id = p_id;
  elsif p_action = 'archive' then
    if a.role <> 'director' then raise exception 'Solo Dirección General'; end if;
    if c.r319_archived_at is not null then raise exception 'Cliente ya eliminado de cartera'; end if;
    update public.crm_clients set r319_archived_at = now(), r319_archived_by = a.user_id where id = p_id;
  else
    if a.role <> 'director' then raise exception 'Solo Dirección General'; end if;
    if c.r319_archived_at is null and c.r319_cancelled_at is null then raise exception 'Cliente ya activo'; end if;
    update public.crm_clients set r319_cancelled_at = null, r319_cancelled_by = null, r319_cancel_reason = null, r319_archived_at = null, r319_archived_by = null where id = p_id;
  end if;
  insert into public.crm_r319_audit(client_id, actor_id, branch_id, action, reason) values(p_id, a.user_id, c.source_branch_id, p_action, why);
  return jsonb_build_object('ok', true, 'action', p_action);
end $$;
revoke all on function public.crm_r319_status(uuid, text, text) from public, anon;
grant execute on function public.crm_r319_status(uuid, text, text) to authenticated;

create or replace function public.crm_r3110_lead_status(p_id uuid, p_restore boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.crm_leads%rowtype;
begin
  if not exists(select 1 from public.crm_profiles where user_id = auth.uid() and active and role = 'director') then raise exception 'Solo Dirección'; end if;
  if p_restore is null or length(trim(coalesce(p_reason, ''))) not between 3 and 1000 then raise exception 'Motivo obligatorio'; end if;
  select * into l from public.crm_leads where id = p_id for update;
  if not found then raise exception 'Prospecto no disponible'; end if;
  if p_restore then
    if l.r3110_archived_at is null then raise exception 'Prospecto activo'; end if;
    update public.crm_leads set r3110_archived_at = null, r3110_archived_by = null, r3110_archive_reason = null where id = p_id;
  else
    if l.client_id is not null or lower(l.status::text) = 'convertido' or exists(select 1 from public.crm_opportunities where lead_id = p_id) then
      raise exception 'No se puede eliminar un prospecto convertido o con oportunidades vinculadas';
    end if;
    if l.r3110_archived_at is not null then raise exception 'Ya está en papelera'; end if;
    update public.crm_leads set r3110_archived_at = now(), r3110_archived_by = auth.uid(), r3110_archive_reason = trim(p_reason) where id = p_id;
  end if;
  insert into public.crm_r3110_lead_audit(lead_id, actor_id, action, reason)
  values(p_id, auth.uid(), case when p_restore then 'restore' else 'archive' end, trim(p_reason));
end $$;
revoke all on function public.crm_r3110_lead_status(uuid, boolean, text) from public, anon;
grant execute on function public.crm_r3110_lead_status(uuid, boolean, text) to authenticated;

create or replace function public.crm_r3110_relink(p_opp uuid, p_kind text, p_contact uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.crm_profiles%rowtype; o public.crm_opportunities%rowtype; c public.crm_clients%rowtype; l public.crm_leads%rowtype; cid uuid; lid uuid; oldname text; newname text;
begin
  select * into a from public.crm_profiles where user_id = auth.uid() and active;
  if not found or a.role not in ('director', 'manager') then raise exception 'Sin permiso'; end if;
  if length(trim(coalesce(p_reason, ''))) not between 3 and 1000 then raise exception 'Motivo obligatorio'; end if;
  select * into o from public.crm_opportunities where id = p_opp for update;
  if not found or o.status <> 'open' or (a.role = 'manager' and a.branch_id is distinct from o.branch_id) then
    raise exception 'Solo oportunidades abiertas autorizadas';
  end if;
  if p_kind = 'client' then
    select * into c from public.crm_clients where id = p_contact for share;
    if not found or c.r319_archived_at is not null or c.r319_cancelled_at is not null or (a.role = 'manager' and c.source_branch_id is distinct from a.branch_id) then
      raise exception 'Cliente no autorizado o dado de baja';
    end if;
    cid := c.id; newname := c.full_name;
  elsif p_kind = 'lead' then
    select * into l from public.crm_leads where id = p_contact for share;
    if not found or l.client_id is not null or lower(l.status::text) = 'convertido' or l.r3110_archived_at is not null or l.branch_id is distinct from o.branch_id then
      raise exception 'Prospecto no activo o de otra sucursal';
    end if;
    lid := l.id; newname := l.full_name;
  else
    raise exception 'Tipo inválido';
  end if;
  if o.client_id is not distinct from cid and o.lead_id is not distinct from lid then raise exception 'El contacto ya está asociado'; end if;
  if exists(select 1 from public.crm_opportunities x where x.id <> o.id and x.status = 'open' and x.pipeline = o.pipeline and public.crm_r5_name(x.title) = public.crm_r5_name(o.title) and ((cid is not null and x.client_id = cid) or (lid is not null and x.lead_id = lid))) then
    raise exception 'Ya existe una oportunidad abierta equivalente';
  end if;
  select coalesce((select full_name from public.crm_clients where id = o.client_id), (select full_name from public.crm_leads where id = o.lead_id), 'Sin nombre') into oldname;
  update public.crm_opportunities set client_id = cid, lead_id = lid where id = o.id;
  update public.crm_tasks set client_id = cid where opportunity_id = o.id;
  insert into public.crm_r26_entries(opportunity_id, author_id, kind, title, notes)
  values(o.id, a.user_id, 'nota', 'Cambio de contacto asociado', oldname || ' → ' || newname || ' · Motivo: ' || trim(p_reason) || ' · IDs anteriores: ' || coalesce(o.client_id::text, o.lead_id::text, '—') || ' · Nuevo ID: ' || p_contact::text);
end $$;
revoke all on function public.crm_r3110_relink(uuid, text, uuid, text) from public, anon;
grant execute on function public.crm_r3110_relink(uuid, text, uuid, text) to authenticated;

-- Funciones RH (R31.17)
create or replace function public.crm_rh_norm_r3117(p_name text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select regexp_replace(btrim(translate(lower(coalesce(p_name, '')), 'áéíóúü', 'aeiouu')), '[[:space:]]+', ' ', 'g')
$$;
revoke all on function public.crm_rh_norm_r3117(text) from public, anon, authenticated;

create or replace function public.crm_rh_require_director_r3117() returns void
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if auth.uid() is null or not exists(select 1 from public.crm_profiles p where p.user_id = auth.uid() and p.active and p.role = 'director') then
    raise exception 'Solo Direccion General activa' using errcode = '42501';
  end if;
end $$;
revoke all on function public.crm_rh_require_director_r3117() from public, anon, authenticated;

create or replace function public.crm_rh_team_v1()
returns table(
  rh_id text, nombre text, puesto text, sucursal text, activo boolean,
  presente_en_origen boolean, recibido_at timestamptz, usuario_crm uuid,
  nombre_crm text, rol_crm text, sucursal_crm text, acceso_crm_activo boolean
)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.crm_rh_require_director_r3117();
  return query
  select d.rh_id, d.nombre, d.puesto, d.sucursal, d.activo, d.presente_en_origen, d.recibido_at,
    l.user_id, p.full_name, p.role, b.name, p.active
  from public.crm_rh_directory_v1 d
  left join public.crm_rh_links_v1 l on l.rh_id = d.rh_id
  left join public.crm_profiles p on p.user_id = l.user_id
  left join public.crm_branches b on b.id = p.branch_id
  order by d.nombre;
end $$;
revoke all on function public.crm_rh_team_v1() from public, anon, authenticated;
grant execute on function public.crm_rh_team_v1() to authenticated;

create or replace function public.crm_rh_candidates_r3117()
returns table(rh_id text, usuario_crm uuid, nombre_crm text, rol_crm text, sucursal_crm text, sucursal_distinta boolean)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.crm_rh_require_director_r3117();
  return query
  select d.rh_id, p.user_id, p.full_name, p.role, b.name,
    b.name is not null and regexp_replace(public.crm_rh_norm_r3117(d.sucursal), '^teknospazio[[:space:]]+', '') <> regexp_replace(public.crm_rh_norm_r3117(b.name), '^teknospazio[[:space:]]+', '')
  from public.crm_rh_directory_v1 d
  join public.crm_profiles p on public.crm_rh_norm_r3117(d.nombre) = public.crm_rh_norm_r3117(p.full_name)
  left join public.crm_branches b on b.id = p.branch_id
  where d.activo and d.presente_en_origen and p.active and p.role <> 'director'
    and public.crm_rh_norm_r3117(d.nombre) <> ''
    and (select count(*) from public.crm_rh_directory_v1 d2 where public.crm_rh_norm_r3117(d2.nombre) = public.crm_rh_norm_r3117(d.nombre)) = 1
    and (select count(*) from public.crm_profiles p2 where public.crm_rh_norm_r3117(p2.full_name) = public.crm_rh_norm_r3117(p.full_name)) = 1
    and not exists(select 1 from public.crm_rh_links_v1 l where l.rh_id = d.rh_id or l.user_id = p.user_id);
end $$;
revoke all on function public.crm_rh_candidates_r3117() from public, anon, authenticated;
grant execute on function public.crm_rh_candidates_r3117() to authenticated;

create or replace function public.crm_rh_link_r3117(p_rh_id text, p_user_id uuid, p_confirm_branch boolean default false) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare c record;
begin
  perform public.crm_rh_require_director_r3117();
  perform pg_advisory_xact_lock(618924101::bigint);
  perform 1 from public.crm_rh_directory_v1 d where d.rh_id = p_rh_id for update;
  perform 1 from public.crm_profiles p where p.user_id = p_user_id for share;
  if exists(select 1 from public.crm_rh_links_v1 l where l.rh_id = p_rh_id and l.user_id = p_user_id) then return; end if;
  select * into c from public.crm_rh_candidates_r3117() x where x.rh_id = p_rh_id and x.usuario_crm = p_user_id;
  if not found then raise exception 'Coincidencia no disponible, ambigua o ya vinculada. Actualiza la lista.'; end if;
  if c.sucursal_distinta and p_confirm_branch is distinct from true then raise exception 'Confirma expresamente la diferencia de sucursal'; end if;
  insert into public.crm_rh_links_v1(rh_id, user_id) values(p_rh_id, p_user_id);
  insert into public.crm_rh_link_audit_r3117(rh_id, usuario_crm, actor_id, accion, sucursal_distinta) values(p_rh_id, p_user_id, auth.uid(), 'vincular', c.sucursal_distinta);
end $$;
revoke all on function public.crm_rh_link_r3117(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.crm_rh_link_r3117(text, uuid, boolean) to authenticated;

create or replace function public.crm_rh_unlink_r3117(p_rh_id text, p_user_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.crm_rh_require_director_r3117();
  perform pg_advisory_xact_lock(618924101::bigint);
  delete from public.crm_rh_links_v1 where rh_id = p_rh_id and user_id = p_user_id;
  if found then insert into public.crm_rh_link_audit_r3117(rh_id, usuario_crm, actor_id, accion) values(p_rh_id, p_user_id, auth.uid(), 'desvincular'); end if;
end $$;
revoke all on function public.crm_rh_unlink_r3117(text, uuid) from public, anon, authenticated;
grant execute on function public.crm_rh_unlink_r3117(text, uuid) to authenticated;

create or replace function public.crm_rh_metrics_r3117(p_month date)
returns table(usuario_crm uuid, prospectos bigint, abiertas bigint, ganadas bigint, perdidas bigint, ventas_registradas bigint, importe_registrado numeric, meta numeric)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare t0 timestamptz; t1 timestamptz;
begin
  perform public.crm_rh_require_director_r3117();
  if p_month is null or extract(day from p_month) <> 1 then raise exception 'Mes invalido'; end if;
  t0 := p_month::timestamp at time zone 'America/Mexico_City';
  t1 := (p_month + interval '1 month') at time zone 'America/Mexico_City';
  return query
  select l.user_id,
    (select count(*) from public.crm_leads x where x.assigned_to = l.user_id and x.created_at >= t0 and x.created_at < t1 and x.r3110_archived_at is null),
    (select count(*) from public.crm_opportunities o where o.owner_id = l.user_id and o.status = 'open'),
    (select count(*) from public.crm_opportunities o where o.owner_id = l.user_id and o.status = 'won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at >= t0 and o.payment_confirmed_at < t1),
    (select count(*) from public.crm_opportunities o where o.owner_id = l.user_id and o.status = 'lost' and o.r24_lost_at >= t0 and o.r24_lost_at < t1),
    (select count(*) from public.crm_opportunities o join public.crm_r24_sales s on s.opportunity_id = o.id where o.owner_id = l.user_id and o.status = 'won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at >= t0 and o.payment_confirmed_at < t1),
    (select coalesce(sum(s.amount), 0) from public.crm_opportunities o join public.crm_r24_sales s on s.opportunity_id = o.id where o.owner_id = l.user_id and o.status = 'won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at >= t0 and o.payment_confirmed_at < t1),
    (select sum(g.amount) from public.crm_r24_goals g where g.month = p_month and g.scope = 'person' and g.target_key = l.user_id::text)
  from public.crm_rh_links_v1 l;
end $$;
revoke all on function public.crm_rh_metrics_r3117(date) from public, anon, authenticated;
grant execute on function public.crm_rh_metrics_r3117(date) to authenticated;

-- ----------------------------------------------------------------------------
-- 9. ÍNDICES DE RENDIMIENTO (CORRIGEN ESCANEOS COMPLETOS EN BÚSQUEDAS Y TRIGGERS)
-- ----------------------------------------------------------------------------

create index if not exists crm_clients_referrer_idx on public.crm_clients(referred_by_client_id);
create index if not exists crm_leads_referrer_idx on public.crm_leads(referred_by_client_id);
create index if not exists crm_r12_opp_lead_idx on public.crm_opportunities(lead_id);
create index if not exists crm_r12_opp_client_idx on public.crm_opportunities(client_id);
create index if not exists crm_r13_activity_lead_idx on public.crm_r13_activities(lead_id, created_at desc);
create index if not exists crm_r13_activity_client_idx on public.crm_r13_activities(client_id, created_at desc);
create index if not exists r17_events_actor_idx on public.crm_r17_events(actor_id, created_at desc);
create index if not exists crm_r26_entries_opp on public.crm_r26_entries(opportunity_id, created_at desc);

create index if not exists crm_clients_r5_name_idx on public.crm_clients (public.crm_r5_name(full_name));
create index if not exists crm_clients_r5_phone_idx on public.crm_clients (public.crm_r5_phone(phone));
create index if not exists crm_clients_r5_email_idx on public.crm_clients (public.crm_r5_email(email));
create index if not exists crm_clients_r5_rfc_idx on public.crm_clients (public.crm_r5_rfc(rfc));

create index if not exists crm_leads_r5_name_idx on public.crm_leads (public.crm_r5_name(full_name));
create index if not exists crm_leads_r5_phone_idx on public.crm_leads (public.crm_r5_phone(phone));
create index if not exists crm_leads_r5_email_idx on public.crm_leads (public.crm_r5_email(email));
create index if not exists crm_leads_r5_rfc_idx on public.crm_leads (public.crm_r5_rfc(rfc));

create index if not exists crm_quotes_branch_idx on public.crm_quotes(branch_id, created_at desc);
create index if not exists crm_quotes_opp_idx on public.crm_quotes(opportunity_id);
create index if not exists crm_quotes_client_idx on public.crm_quotes(client_id);
create index if not exists catalog_products_name_idx on public.catalog_products(name);

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

commit;
notify pgrst, 'reload schema';
