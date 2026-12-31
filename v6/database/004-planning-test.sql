BEGIN;
-- Run all financial fixtures as the existing family role, no actual records retained.
DO $$ DECLARE member_id uuid; BEGIN
 SELECT user_id INTO STRICT member_id FROM public.family_members LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',member_id::text,true);
END $$;
SET LOCAL ROLE authenticated;
DO $$
DECLARE savings uuid; bank uuid; goal uuid; b uuid; balance numeric; test_month date:=date_trunc('month',public.bf6_today())::date;
BEGIN
 INSERT INTO public.bf6_accounts(name,owner,account_type,opening_balance_cents,opening_date)
 VALUES ('Temporary savings test','Shared','savings',100000,public.bf6_today()) RETURNING id INTO savings;
 INSERT INTO public.bf6_accounts(name,owner,account_type,opening_balance_cents,opening_date)
 VALUES ('Temporary bank test','Shared','chequing',50000,public.bf6_today()) RETURNING id INTO bank;
 INSERT INTO public.bf6_savings_goals(account_id,name,target_cents,allocated_cents)
 VALUES(savings,'Temporary goal',120000,70000) RETURNING id INTO goal;
 SELECT balance_cents INTO balance FROM public.bf6_account_balances WHERE id=savings;
 IF balance<>100000 THEN RAISE EXCEPTION 'Allocation changed bank balance'; END IF;
 BEGIN
  INSERT INTO public.bf6_savings_goals(account_id,name,target_cents,allocated_cents) VALUES(savings,'Overallocated',40000,40000);
  RAISE EXCEPTION 'Over-allocation allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.bf6_savings_goals(account_id,name,target_cents,allocated_cents) VALUES(bank,'Wrong account',1000,0);
  RAISE EXCEPTION 'Non-savings account accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.bf6_transactions(kind,amount_cents,from_account_id,to_account_id)
 VALUES('transfer',50000,savings,bank);
 SELECT balance_cents INTO balance FROM public.bf6_account_balances WHERE id=savings;
 IF balance<>50000 THEN RAISE EXCEPTION 'Actual withdrawal rejected'; END IF;
 UPDATE public.bf6_savings_goals SET allocated_cents=60000 WHERE id=goal;
 UPDATE public.bf6_savings_goals SET allocated_cents=50000 WHERE id=goal;
 BEGIN
  UPDATE public.bf6_accounts SET is_archived=true WHERE id=savings;
  RAISE EXCEPTION 'Archive with goal allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.bf6_monthly_budgets(month,overall_cents,category_limits)
 VALUES(test_month,300000,'{"Groceries":50000}') RETURNING id INTO b;
 BEGIN
  UPDATE public.bf6_monthly_budgets SET category_limits='{"Groceries":1.5}' WHERE id=b;
  RAISE EXCEPTION 'Fractional budget accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.bf6_monthly_budgets(month,overall_cents) VALUES(test_month,1000);
  RAISE EXCEPTION 'Duplicate month allowed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 DELETE FROM public.bf6_savings_goals WHERE id=goal;
 UPDATE public.bf6_accounts SET is_archived=true WHERE id=savings;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.bf6_monthly_budgets) OR EXISTS(SELECT 1 FROM public.bf6_savings_goals) OR EXISTS(SELECT 1 FROM public.bf6_account_balances) THEN RAISE EXCEPTION 'Nonmember sees family records'; END IF;
 BEGIN
 INSERT INTO public.bf6_monthly_budgets(month,overall_cents) VALUES('2099-01-01',100);
 RAISE EXCEPTION 'Nonmember write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Planning constraints, family access, actual transfer, nonmember RLS verified; rollback complete' AS result;
