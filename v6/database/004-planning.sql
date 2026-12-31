-- Budget Family v6 / Phase 5. Additive tables only.
BEGIN;
CREATE TABLE public.bf6_savings_goals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES public.bf6_accounts(id) ON DELETE RESTRICT,
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 80),
 target_cents bigint NOT NULL CHECK(target_cents BETWEEN 1 AND 99999999999),
 allocated_cents bigint NOT NULL DEFAULT 0 CHECK(allocated_cents BETWEEN 0 AND target_cents),
 target_date date CHECK(target_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bf6_goals_account_idx ON public.bf6_savings_goals(account_id);
CREATE FUNCTION public.bf6_valid_category_limits(limits jsonb) RETURNS boolean
 LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 DECLARE item record; n numeric; count_items integer;
 BEGIN
 IF jsonb_typeof(limits) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 SELECT count(*) INTO count_items FROM pg_catalog.jsonb_each(limits);
 IF count_items>50 THEN RETURN false; END IF;
 FOR item IN SELECT * FROM pg_catalog.jsonb_each(limits) LOOP
  IF char_length(btrim(item.key)) NOT BETWEEN 1 AND 80 OR item.key<>btrim(item.key) OR jsonb_typeof(item.value)<>'number' THEN RETURN false; END IF;
  n:=item.value::text::numeric;
  IF n<>trunc(n) OR n<1 OR n>99999999999 THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
 END $$;
CREATE TABLE public.bf6_monthly_budgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 month date NOT NULL UNIQUE CHECK(month BETWEEN DATE '0001-01-01' AND DATE '9999-12-01' AND extract(day FROM month)=1),
 overall_cents bigint CHECK(overall_cents BETWEEN 1 AND 99999999999),
 category_limits jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(public.bf6_valid_category_limits(category_limits)),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(overall_cents IS NOT NULL OR category_limits<>'{}'::jsonb)
);
CREATE FUNCTION public.bf6_guard_goal() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
 DECLARE a public.bf6_accounts%ROWTYPE; available numeric; assigned numeric; must_check boolean;
 BEGIN
 -- Serialize new/increased allocations with each other and ledger changes.
 SELECT * INTO a FROM public.bf6_accounts WHERE id=NEW.account_id FOR UPDATE;
 IF NOT FOUND OR a.account_type<>'savings' OR a.is_archived THEN
  RAISE EXCEPTION 'Choose an active savings account' USING ERRCODE='23514';
 END IF;
 IF TG_OP='INSERT' THEN must_check:=true;
 ELSE must_check:=NEW.account_id IS DISTINCT FROM OLD.account_id OR NEW.allocated_cents>OLD.allocated_cents;
 END IF;
 IF must_check AND NEW.allocated_cents>0 THEN
  SELECT greatest(0,balance_cents) INTO available FROM public.bf6_account_balances WHERE id=NEW.account_id;
  SELECT coalesce(sum(allocated_cents),0) INTO assigned FROM public.bf6_savings_goals WHERE account_id=NEW.account_id AND id<>NEW.id;
  IF assigned+NEW.allocated_cents>available THEN
   RAISE EXCEPTION 'Allocation exceeds unassigned money in the savings account' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
 END $$;
CREATE FUNCTION public.bf6_guard_goal_account() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
 BEGIN
 IF (NEW.is_archived OR NEW.account_type<>'savings') AND EXISTS(
 SELECT 1 FROM public.bf6_savings_goals WHERE account_id=OLD.id) THEN
  RAISE EXCEPTION 'Move or remove the savings goals before archiving or changing this account' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
 END $$;
CREATE TRIGGER bf6_goals_guard BEFORE INSERT OR UPDATE ON public.bf6_savings_goals FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_goal();
CREATE TRIGGER bf6_goals_stamp BEFORE INSERT OR UPDATE ON public.bf6_savings_goals FOR EACH ROW EXECUTE FUNCTION public.bf6_stamp();
CREATE TRIGGER bf6_budgets_stamp BEFORE INSERT OR UPDATE ON public.bf6_monthly_budgets FOR EACH ROW EXECUTE FUNCTION public.bf6_stamp();
CREATE TRIGGER bf6_accounts_goal_guard BEFORE UPDATE ON public.bf6_accounts FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_goal_account();
ALTER TABLE public.bf6_savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bf6_monthly_budgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bf6_savings_goals,public.bf6_monthly_budgets FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.bf6_savings_goals,public.bf6_monthly_budgets TO authenticated;
CREATE POLICY bf6_goals_family ON public.bf6_savings_goals FOR ALL TO authenticated
 USING (EXISTS(SELECT 1 FROM public.family_members m WHERE m.user_id=(SELECT auth.uid())))
 WITH CHECK (EXISTS(SELECT 1 FROM public.family_members m WHERE m.user_id=(SELECT auth.uid())));
CREATE POLICY bf6_budgets_family ON public.bf6_monthly_budgets FOR ALL TO authenticated
 USING (EXISTS(SELECT 1 FROM public.family_members m WHERE m.user_id=(SELECT auth.uid())))
 WITH CHECK (EXISTS(SELECT 1 FROM public.family_members m WHERE m.user_id=(SELECT auth.uid())));
REVOKE ALL ON FUNCTION public.bf6_guard_goal(),public.bf6_guard_goal_account(),public.bf6_valid_category_limits(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.bf6_valid_category_limits(jsonb) TO authenticated;
COMMIT;
