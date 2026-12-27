-- Budget Family 5.6.0. Additive migration; does not modify existing financial tables.
-- Run once in the existing Supabase SQL Editor as the project administrator.
begin;
create or replace function public.budget_debt_valid_v560(events jsonb, statements jsonb, opened date)
returns boolean language plpgsql immutable set search_path = '' as $$
declare e jsonb; s jsonb; k text; seen text[] := array[]::text[]; d date;
begin
 if jsonb_typeof(events) is distinct from 'array' or jsonb_typeof(statements) is distinct from 'object' then return false; end if;
 if jsonb_array_length(events)>10000 then return false; end if;
 for k,s in select * from jsonb_each(statements) loop
  if k !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or k < to_char(opened,'YYYY-MM') then return false; end if;
  if jsonb_typeof(s) is distinct from 'object' or jsonb_typeof(s->'minimum_cents') is distinct from 'number' or jsonb_typeof(s->'extra_cents') is distinct from 'number' or jsonb_typeof(s->'skip_extra') is distinct from 'boolean' then return false; end if;
  if (s->>'minimum_cents') !~ '^[0-9]+$' or (s->>'extra_cents') !~ '^[0-9]+$' or (s->>'minimum_cents')::numeric > 99999999999 or (s->>'extra_cents')::numeric > 99999999999 then return false; end if;
  if coalesce(s->>'due','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(s->>'extra_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  d:=(s->>'due')::date;
  if to_char(d,'YYYY-MM')<>k then return false; end if;
  d:=(s->>'extra_date')::date;
  if to_char(d,'YYYY-MM')<>k then return false; end if;
 end loop;
 for e in select value from jsonb_array_elements(events) loop
  if jsonb_typeof(e) is distinct from 'object' or coalesce(e->>'id','') !~ '^[0-9a-fA-F-]{36}$' then return false; end if;
  perform (e->>'id')::uuid;
  if e->>'id'=any(seen) then return false; end if;
  seen:=array_append(seen,e->>'id');
  if coalesce(e->>'kind','') not in ('purchase','interest','payment') or jsonb_typeof(e->'cents') is distinct from 'number' or coalesce(e->>'cents','') !~ '^[0-9]+$' or (e->>'cents')::numeric not between 1 and 99999999999 then return false; end if;
  if coalesce(e->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  d:=(e->>'date')::date; if d<opened then return false; end if;
  if length(btrim(coalesce(e->>'description',''))) not between 1 and 120 then return false; end if;
  if e->>'kind'='payment' then
   if coalesce(e->>'category','')<>'' or (e->>'statement' is not null and not (statements ? (e->>'statement'))) then return false; end if;
  elsif e->>'kind'='interest' then
   if coalesce(e->>'category','')<>'Debt interest' or e->>'statement' is not null then return false; end if;
  else
   if length(btrim(coalesce(e->>'category',''))) not between 1 and 120 or e->>'statement' is not null then return false; end if;
  end if;
 end loop;
 return true;
exception when others then return false;
end $$;

create table if not exists public.family_debts (
 id uuid primary key,
 name text not null check(length(btrim(name)) between 1 and 120),
 kind text not null check(kind in ('Credit card','Line of credit')),
 person text not null check(person in ('Shared','Alen','Feba')),
 apr numeric(5,2) not null check(apr between 0 and 100),
 open_cents bigint not null check(open_cents between 0 and 99999999999),
 open_date date not null check(open_date between date '0001-01-01' and date '9999-12-31'),
 events jsonb not null default '[]'::jsonb,
 statements jsonb not null default '{}'::jsonb,
 revision bigint not null default 1,
 constraint family_debts_valid_v560 check(public.budget_debt_valid_v560(events,statements,open_date))
);
alter table public.family_debts enable row level security;
revoke all on public.family_debts from public, anon, authenticated;
grant select, insert, update, delete on public.family_debts to authenticated;
drop policy if exists budget_debts_family_v560 on public.family_debts;
create policy budget_debts_family_v560 on public.family_debts
 for all to authenticated
 using (exists(select 1 from public.family_members m where m.user_id=(select auth.uid())))
 with check (exists(select 1 from public.family_members m where m.user_id=(select auth.uid())));
create or replace function public.budget_debt_revision_v560()
returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op='DELETE' then
  if jsonb_array_length(old.events)>0 or old.statements<>'{}'::jsonb then raise exception 'Remove history first' using errcode='23503'; end if;
  return old;
 end if;
 if tg_op='INSERT' then new.revision=1; return new; end if;
 if (jsonb_array_length(old.events)>0 or old.statements<>'{}'::jsonb) and (new.open_cents<>old.open_cents or new.open_date<>old.open_date) then
  raise exception 'Starting balance cannot change after history is recorded' using errcode='23514';
 end if;
 new.revision=old.revision+1;
 return new;
end $$;
drop trigger if exists budget_debt_revision_v560 on public.family_debts;
create trigger budget_debt_revision_v560 before insert or update or delete on public.family_debts
 for each row execute function public.budget_debt_revision_v560();
commit;
