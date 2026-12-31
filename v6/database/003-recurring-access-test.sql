BEGIN;
-- Use the existing family membership only within this rollback test.
DO $$ DECLARE member_id uuid; BEGIN
 SELECT user_id INTO STRICT member_id FROM public.family_members LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',member_id::text,true);
END $$;
SET LOCAL ROLE authenticated;
DO $$ DECLARE a uuid; s uuid; balance numeric; BEGIN
 INSERT INTO public.bf6_accounts(name,owner,account_type,opening_balance_cents,opening_date)
 VALUES ('Temporary access test','Shared','chequing',50000,public.bf6_today()-1) RETURNING id INTO a;
 INSERT INTO public.bf6_recurring_schedules(kind,account_id,name,category,amount_cents,frequency,first_due_date)
 VALUES ('income',a,'Temporary confirmation','Salary',10000,'monthly',public.bf6_today()-1) RETURNING id INTO s;
 INSERT INTO public.bf6_transactions(kind,amount_cents,transaction_date,to_account_id,category,schedule_id,scheduled_date)
 VALUES ('income',10000,public.bf6_today(),a,'Salary',s,public.bf6_today()-1);
 SELECT balance_cents INTO balance FROM public.bf6_account_balances WHERE id=a;
 IF balance<>60000 THEN RAISE EXCEPTION 'Family role could not confirm recurring income'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Family-role schedule creation, income confirmation and balance passed; rolled back' AS result;
