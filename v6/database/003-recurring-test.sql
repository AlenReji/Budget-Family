BEGIN;
DO $$
DECLARE a uuid; s uuid; t uuid; row_value public.bf6_recurring_schedules; bal numeric; count_rows integer;
BEGIN
 INSERT INTO public.bf6_accounts(name,owner,account_type,opening_balance_cents,opening_date)
 VALUES ('Phase4 test','Alen','chequing',100000,public.bf6_today()-90) RETURNING id INTO a;
 INSERT INTO public.bf6_recurring_schedules(kind,account_id,name,category,amount_cents,frequency,first_due_date)
 VALUES ('expense',a,'synthetic bill','Utilities',12000,'weekly',public.bf6_today()-14) RETURNING id INTO s;
 SELECT * INTO row_value FROM public.bf6_recurring_schedules WHERE id=s;
 IF NOT public.bf6_occurs(row_value,public.bf6_today()) OR public.bf6_occurs(row_value,public.bf6_today()-1) THEN RAISE EXCEPTION 'Weekly recurrence failed'; END IF;
 SELECT balance_cents INTO bal FROM public.bf6_account_balances WHERE id=a;
 IF bal<>100000 THEN RAISE EXCEPTION 'Schedule changed ledger'; END IF;
 INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,category,schedule_id,scheduled_date)
 VALUES ('expense',11000,public.bf6_today(),a,'Utilities',s,public.bf6_today()-14) RETURNING id INTO t;
 SELECT balance_cents INTO bal FROM public.bf6_account_balances WHERE id=a;
 IF bal<>89000 THEN RAISE EXCEPTION 'Confirmation incorrect'; END IF;
 BEGIN
  INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,category,schedule_id,scheduled_date)
  VALUES ('expense',11000,public.bf6_today(),a,'Utilities',s,public.bf6_today()-14);
  RAISE EXCEPTION 'Duplicate confirmation accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,category,schedule_id,scheduled_date)
  VALUES ('expense',11000,public.bf6_today(),a,'Utilities',s,public.bf6_today()-13);
  RAISE EXCEPTION 'Invalid occurrence accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.bf6_recurring_schedules SET frequency='monthly' WHERE id=s;
  RAISE EXCEPTION 'Confirmed schedule timing was editable';
 EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.bf6_recurring_schedules SET is_active=false WHERE id=s;
 UPDATE public.bf6_transactions SET amount_cents=12000 WHERE id=t;
 SELECT balance_cents INTO bal FROM public.bf6_account_balances WHERE id=a;
 IF bal<>88000 THEN RAISE EXCEPTION 'Edit incorrect'; END IF;
 BEGIN
  INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,category,schedule_id,scheduled_date)
  VALUES ('expense',11000,public.bf6_today(),a,'Utilities',s,public.bf6_today()-7);
  RAISE EXCEPTION 'Paused schedule confirmed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 row_value.frequency:='monthly';row_value.first_due_date:='2024-01-31';
 IF NOT public.bf6_occurs(row_value,'2024-02-29') OR NOT public.bf6_occurs(row_value,'2024-03-31') OR public.bf6_occurs(row_value,'2024-03-29') THEN RAISE EXCEPTION 'Month-end recurrence failed'; END IF;
 row_value.frequency:='semimonthly';row_value.day_one:=15;row_value.day_two:=31;row_value.first_due_date:='2024-01-15';
 IF NOT public.bf6_occurs(row_value,'2024-02-29') OR NOT public.bf6_occurs(row_value,'2024-02-15') OR public.bf6_occurs(row_value,'2024-02-28') THEN RAISE EXCEPTION 'Twice-monthly recurrence failed'; END IF;
END $$;
-- RLS: simulate signed-in nonmember without exposing the family identity.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.bf6_recurring_schedules) THEN RAISE EXCEPTION 'Nonmember could see schedules'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Recurring ledger, dates, duplicate prevention and nonmember RLS passed; fixtures rolled back' AS result;
