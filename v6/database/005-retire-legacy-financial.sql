-- Approved one-time fresh start. Run only after the v6 production root is live.
-- The migration runner executes the entire migration transactionally.
set local lock_timeout = '5s';

lock table public.family_budget_limits, public.family_checklist,
  public.family_debts, public.family_goals, public.family_leave,
  public.family_recurring, public.family_salary_schedules, public.family_savings,
  public.family_transactions in access exclusive mode;

do $reset$
declare
  table_name text;
  expected_count bigint;
  actual_count bigint;
  member_count bigint;
  profile_count bigint;
  user_count bigint;
begin
  select count(*) into member_count from public.family_members;
  select count(*) into profile_count from public.family_profile;
  select count(*) into user_count from auth.users;
  if member_count <> 1 or profile_count <> 1 or user_count <> 1 then
    raise exception 'Family identity inventory changed; review before reset';
  end if;

  for table_name, expected_count in
    select * from (values
      ('family_budget_limits',3),('family_checklist',0),('family_debts',4),
      ('family_goals',1),('family_leave',0),('family_recurring',5),
      ('family_salary_schedules',2),('family_savings',0),('family_transactions',1)
    ) as reviewed(name, rows)
  loop
    execute format('select count(*) from public.%I', table_name) into actual_count;
    if actual_count <> expected_count then
      raise exception 'Legacy inventory changed in %: expected %, found %', table_name, expected_count, actual_count;
    end if;
    -- Restrictive policies coexist with the historical policies; old clients cannot write.
    execute format('create policy bf7_legacy_financial_retired on public.%I as restrictive for all to anon, authenticated using (false) with check (false)', table_name);
  end loop;

  delete from public.family_savings;
  delete from public.family_goals;
  delete from public.family_transactions;
  -- The existing debt trigger requires history to be removed first.
  update public.family_debts set events = '[]'::jsonb, statements = '{}'::jsonb;
  delete from public.family_debts;
  delete from public.family_recurring;
  delete from public.family_salary_schedules;
  delete from public.family_budget_limits;
  delete from public.family_checklist;
  delete from public.family_leave;

  foreach table_name in array array[
    'family_budget_limits','family_checklist','family_debts','family_goals',
    'family_leave','family_recurring','family_salary_schedules','family_savings',
    'family_transactions'
  ] loop
    execute format('select count(*) from public.%I', table_name) into actual_count;
    if actual_count <> 0 then
      raise exception 'Reset verification failed in %', table_name;
    end if;
  end loop;
  if (select count(*) from public.family_members) <> member_count
     or (select count(*) from public.family_profile) <> profile_count
     or (select count(*) from auth.users) <> user_count then
    raise exception 'Family identity verification failed';
  end if;
end
$reset$;
