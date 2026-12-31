-- Budget Family 6.0 / Phase 1 integration tests.
-- Run in a TEST Supabase project or test database after 001-accounts.sql.
-- Requires the existing-family-members policy dependency and Supabase roles/auth.uid.
-- All fixtures are synthetic and rolled back. Never commit the fixtures.
BEGIN;

DO $$
DECLARE
  ch uuid := gen_random_uuid();
  sav uuid := gen_random_uuid();
  card uuid := gen_random_uuid();
  loc uuid := gen_random_uuid();
  st uuid := gen_random_uuid();
  pay uuid := gen_random_uuid();
  ach uuid := gen_random_uuid();
  test_day date := public.bf6_today() - 2;
  open_day date := public.bf6_today() - 10;
  due_day date := public.bf6_today() + 5;
  outsider uuid := gen_random_uuid();
  v numeric;
BEGIN
  INSERT INTO public.bf6_accounts
    (id,name,owner,account_type,opening_balance_cents,opening_date,credit_limit_cents,preferred_payment_account_id)
  VALUES
    (ch,'Fixture chequing','Alen','chequing',100000,open_day,NULL,NULL),
    (sav,'Fixture savings','Alen','savings',10000,open_day,NULL,NULL),
    (card,'Fixture credit card','Alen','credit_card',-20000,open_day,100000,NULL),
    (loc,'Fixture line of credit','Feba','line_of_credit',-30000,open_day,300000,NULL),
    (ach,'Fixture archived cash','Shared','cash',0,open_day,NULL,NULL);
  UPDATE public.bf6_accounts SET preferred_payment_account_id=ch WHERE id=card;
  INSERT INTO public.bf6_credit_statements(id,account_id,statement_balance_cents,minimum_cents,due_date)
    VALUES(st,card,20000,3500,due_day);
  INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,to_account_id,category)
    VALUES('income',50000,test_day,ch,'Salary');
  INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,category)
    VALUES('expense',5000,test_day,ch,'Groceries'),('expense',7500,test_day,card,'Fuel');
  INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,to_account_id)
    VALUES('transfer',10000,test_day,ch,sav);
  INSERT INTO public.bf6_transactions(id,kind,amount_cents,transaction_date,from_account_id,to_account_id,statement_id)
    VALUES(pay,'transfer',4000,test_day,ch,card,st);

  IF (SELECT balance_cents FROM public.bf6_account_balances WHERE id=ch) IS DISTINCT FROM 131000::numeric
    OR (SELECT balance_cents FROM public.bf6_account_balances WHERE id=sav) IS DISTINCT FROM 20000::numeric
    OR (SELECT balance_cents FROM public.bf6_account_balances WHERE id=card) IS DISTINCT FROM -23500::numeric
    OR (SELECT available_credit_cents FROM public.bf6_account_balances WHERE id=card) IS DISTINCT FROM 76500::numeric
    THEN RAISE EXCEPTION 'Wrong account or available credit balance'; END IF;
  SELECT sum(balance_cents) INTO v FROM public.bf6_account_balances WHERE id IN(ch,sav,card,loc);
  IF v IS DISTINCT FROM 97500::numeric THEN RAISE EXCEPTION 'Transfers unexpectedly changed family net balance'; END IF;
  SELECT sum(amount_cents) INTO v FROM public.bf6_reportable_activity WHERE kind='expense' AND account_id IN(ch,sav,card,loc);
  IF v IS DISTINCT FROM 12500::numeric THEN RAISE EXCEPTION 'Transfer counted as spending'; END IF;
  IF (SELECT minimum_remaining_cents FROM public.bf6_credit_statement_status WHERE id=st) IS DISTINCT FROM 0::numeric
    OR (SELECT statement_remaining_cents FROM public.bf6_credit_statement_status WHERE id=st) IS DISTINCT FROM 16000::numeric
    OR (SELECT payment_status FROM public.bf6_credit_statement_status WHERE id=st) IS DISTINCT FROM 'minimum_met'::text
    THEN RAISE EXCEPTION 'Credit statement status incorrect'; END IF;

  UPDATE public.bf6_transactions SET amount_cents=2000 WHERE id=pay AND revision=1;
  IF (SELECT revision FROM public.bf6_transactions WHERE id=pay) IS DISTINCT FROM 2::bigint
    OR (SELECT balance_cents FROM public.bf6_account_balances WHERE id=ch) IS DISTINCT FROM 133000::numeric
    OR (SELECT balance_cents FROM public.bf6_account_balances WHERE id=card) IS DISTINCT FROM -25500::numeric
    OR (SELECT minimum_remaining_cents FROM public.bf6_credit_statement_status WHERE id=st) IS DISTINCT FROM 1500::numeric
    THEN RAISE EXCEPTION 'Editing a payment did not recalculate both accounts or advance revision'; END IF;

  BEGIN
    INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,to_account_id,statement_id)
      VALUES('transfer',100,test_day,ch,loc,st);
    RAISE EXCEPTION 'Statement on the wrong destination account accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
    DELETE FROM public.bf6_credit_statements WHERE id=st;
    RAISE EXCEPTION 'Linked statement deletion accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  DELETE FROM public.bf6_transactions WHERE id=pay;
  IF (SELECT balance_cents FROM public.bf6_account_balances WHERE id=ch) IS DISTINCT FROM 135000::numeric
    OR (SELECT balance_cents FROM public.bf6_account_balances WHERE id=card) IS DISTINCT FROM -27500::numeric
    OR (SELECT payment_status FROM public.bf6_credit_statement_status WHERE id=st) IS DISTINCT FROM 'upcoming'::text
    THEN RAISE EXCEPTION 'Deleting a payment did not reverse both sides'; END IF;
  UPDATE public.bf6_credit_statements SET due_date=public.bf6_today()-1 WHERE id=st;
  IF (SELECT payment_status FROM public.bf6_credit_statement_status WHERE id=st) IS DISTINCT FROM 'overdue'::text
    THEN RAISE EXCEPTION 'Overdue status incorrect'; END IF;

  BEGIN
    INSERT INTO public.bf6_credit_statements(account_id,statement_balance_cents,minimum_cents,due_date)
      VALUES(card,100,10,public.bf6_today()-1);
    RAISE EXCEPTION 'Duplicate statement due-month accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.bf6_credit_statements(account_id,statement_balance_cents,minimum_cents,due_date)
      VALUES(ch,100,10,due_day);
    RAISE EXCEPTION 'Statement allowed on a non-credit account';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,to_account_id)
      VALUES('transfer',100,test_day,ch,ch);
    RAISE EXCEPTION 'Self-transfer accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,category)
      VALUES('expense',100,public.bf6_today()+1,ch,'Future');
    RAISE EXCEPTION 'Future actual transaction accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,category)
      VALUES('expense',100,open_day-1,ch,'Too early');
    RAISE EXCEPTION 'Pre-opening transaction accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.bf6_accounts SET opening_date=test_day+1 WHERE id=ch;
    RAISE EXCEPTION 'Opening date changed past existing activity';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.bf6_accounts SET preferred_payment_account_id=loc WHERE id=card;
    RAISE EXCEPTION 'Credit account accepted as default payment source';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.bf6_accounts SET is_archived=true WHERE id=ch;
    RAISE EXCEPTION 'Preferred payment source archived without clearing references';
  EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE public.bf6_accounts SET is_archived=true WHERE id=ach;
  BEGIN
    INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,from_account_id,to_account_id)
      VALUES('transfer',100,test_day,ch,ach);
    RAISE EXCEPTION 'Archived account accepted new transactions';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    DELETE FROM public.bf6_accounts WHERE id=card;
    RAISE EXCEPTION 'Account with history deleted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('bf6_accounts','bf6_transactions','bf6_credit_statements') AND NOT c.relrowsecurity)
    THEN RAISE EXCEPTION 'RLS is not enabled'; END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('bf6_account_postings','bf6_account_balances','bf6_credit_statement_status','bf6_reportable_activity')
      AND NOT coalesce('security_invoker=true'=ANY(c.reloptions),false))
    THEN RAISE EXCEPTION 'View is not security invoker'; END IF;

  -- Set an unrecognized authenticated principal. No existing real user's data is read.
  WHILE EXISTS (SELECT 1 FROM public.family_members WHERE user_id=outsider) LOOP
    outsider:=gen_random_uuid();
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
END $$;

SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bf6_accounts) OR EXISTS (SELECT 1 FROM public.bf6_transactions)
    OR EXISTS (SELECT 1 FROM public.bf6_credit_statements) OR EXISTS (SELECT 1 FROM public.bf6_account_balances)
    OR EXISTS (SELECT 1 FROM public.bf6_credit_statement_status) OR EXISTS (SELECT 1 FROM public.bf6_reportable_activity)
    THEN RAISE EXCEPTION 'Nonmember could see family records'; END IF;
  BEGIN
    INSERT INTO public.bf6_accounts(name,owner,account_type) VALUES('Unauthorized fixture','Alen','chequing');
    RAISE EXCEPTION 'Nonmember could create family records';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
