begin;
create table if not exists public.crm_r24_goals (
  month date not null check (extract(day from month)=1),
  branch_id smallint not null references public.crm_branches(id),
  scope text not null check(scope in ('branch','person')),
  target_key text not null,
  amount numeric(14,2) not null check(amount>=0),
  primary key(month,branch_id,scope,target_key),
  check((scope='branch' and target_key='branch') or (scope='person' and target_key ~ '^[0-9a-f-]{36}$'))
);
create table if not exists public.crm_r24_sales (
  opportunity_id uuid primary key references public.crm_opportunities(id) on delete cascade,
  amount numeric(14,2) not null check(amount>0),
  recorded_at timestamptz not null default now()
);
alter table public.crm_r24_goals enable row level security;
alter table public.crm_r24_sales enable row level security;
drop policy if exists r24_director_goals on public.crm_r24_goals;
create policy r24_director_goals on public.crm_r24_goals for all to authenticated using (exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='director')) with check (exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='director'));
drop policy if exists r24_director_sales on public.crm_r24_sales;
create policy r24_director_sales on public.crm_r24_sales for all to authenticated using (exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='director')) with check (exists(select 1 from public.crm_profiles p where p.user_id=auth.uid() and p.active and p.role='director') and exists(select 1 from public.crm_opportunities o where o.id=opportunity_id and o.status='won' and o.microsip_sale_confirmed is true and o.payment_confirmed_at is not null));
revoke all on public.crm_r24_goals,public.crm_r24_sales from anon,authenticated;
grant select,insert,update,delete on public.crm_r24_goals,public.crm_r24_sales to authenticated;
alter table public.crm_opportunities add column if not exists r24_lost_at timestamptz;
create or replace function public.crm_r24_stamp_loss() returns trigger language plpgsql set search_path='' as $$ begin
 if new.status='lost' and (tg_op='INSERT' or old.status is distinct from new.status) then new.r24_lost_at=now(); elsif new.status is distinct from 'lost' then new.r24_lost_at=null; end if; return new; end; $$;
drop trigger if exists crm_r24_stamp_loss on public.crm_opportunities;
create trigger crm_r24_stamp_loss before insert or update of status on public.crm_opportunities for each row execute function public.crm_r24_stamp_loss();
commit;
select tablename from pg_tables where schemaname='public' and tablename in ('crm_r24_goals','crm_r24_sales');
