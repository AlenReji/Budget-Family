-- Budget Family v6 / Phases 3–4. Additive, no legacy financial data changes.
BEGIN;
CREATE TABLE public.bf6_recurring_schedules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK (kind IN ('income','expense')),
 account_id uuid NOT NULL REFERENCES public.bf6_accounts(id) ON DELETE RESTRICT,
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
 category text NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 80),
 amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
 frequency text NOT NULL CHECK (frequency IN ('weekly','biweekly','semimonthly','monthly','quarterly','annually')),
 first_due_date date NOT NULL CHECK (first_due_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 day_one integer,
 day_two integer,
 is_active boolean NOT NULL DEFAULT true,
 revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((frequency='semimonthly' AND day_one IS NOT NULL AND day_two IS NOT NULL AND day_one BETWEEN 1 AND 30 AND day_two BETWEEN 2 AND 31 AND day_one<day_two)
 OR (frequency<>'semimonthly' AND day_one IS NULL AND day_two IS NULL))
);
CREATE INDEX bf6_recurring_account_idx ON public.bf6_recurring_schedules(account_id);
ALTER TABLE public.bf6_transactions
 ADD COLUMN schedule_id uuid REFERENCES public.bf6_recurring_schedules(id) ON DELETE RESTRICT,
 ADD COLUMN scheduled_date date,
 ADD CONSTRAINT bf6_occurrence_pair CHECK ((schedule_id IS NULL AND scheduled_date IS NULL) OR (schedule_id IS NOT NULL AND scheduled_date IS NOT NULL AND kind IN ('income','expense'))),
 ADD CONSTRAINT bf6_occurrence_once UNIQUE(schedule_id,scheduled_date);

CREATE FUNCTION public.bf6_occurs(s public.bf6_recurring_schedules, d date)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $$
DECLARE days integer; months integer; lastday integer; dd integer;
BEGIN
 IF d<s.first_due_date THEN RETURN false; END IF;
 days:=d-s.first_due_date;
 IF s.frequency='weekly' THEN RETURN days%7=0; END IF;
 IF s.frequency='biweekly' THEN RETURN days%14=0; END IF;
 dd:=extract(day FROM d)::integer;
 lastday:=extract(day FROM (date_trunc('month',d::timestamp)+interval '1 month - 1 day'))::integer;
 IF s.frequency='semimonthly' THEN
   RETURN dd IN (least(lastday,s.day_one),least(lastday,s.day_two));
 END IF;
 months:=(extract(year FROM d)::integer-extract(year FROM s.first_due_date)::integer)*12+
   extract(month FROM d)::integer-extract(month FROM s.first_due_date)::integer;
 RETURN months % CASE s.frequency WHEN 'quarterly' THEN 3 WHEN 'annually' THEN 12 ELSE 1 END=0
 AND dd=least(lastday,extract(day FROM s.first_due_date)::integer);
END $$;

CREATE FUNCTION public.bf6_guard_schedule()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE a public.bf6_accounts%ROWTYPE;
BEGIN
 SELECT * INTO a FROM public.bf6_accounts WHERE id=NEW.account_id FOR SHARE;
 IF NOT FOUND OR (NEW.is_active AND a.is_archived) THEN
   RAISE EXCEPTION 'Choose an active account' USING ERRCODE='23514';
 END IF;
 IF NEW.first_due_date<a.opening_date OR NOT public.bf6_occurs(NEW,NEW.first_due_date) THEN
   RAISE EXCEPTION 'First due date must be a valid occurrence on or after account opening' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.kind,NEW.account_id,NEW.frequency,NEW.first_due_date,NEW.day_one,NEW.day_two)
 IS DISTINCT FROM (OLD.kind,OLD.account_id,OLD.frequency,OLD.first_due_date,OLD.day_one,OLD.day_two)
 AND EXISTS(SELECT 1 FROM public.bf6_transactions WHERE schedule_id=OLD.id) THEN
   RAISE EXCEPTION 'Pause this schedule and create a new one to change its timing or account' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.bf6_guard_occurrence()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE s public.bf6_recurring_schedules%ROWTYPE;
BEGIN
 IF NEW.schedule_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO s FROM public.bf6_recurring_schedules WHERE id=NEW.schedule_id FOR SHARE;
 IF NOT FOUND OR NEW.kind<>s.kind OR coalesce(NEW.from_account_id,NEW.to_account_id)<>s.account_id
 OR NOT public.bf6_occurs(s,NEW.scheduled_date) THEN
   RAISE EXCEPTION 'Transaction does not match its recurring occurrence' USING ERRCODE='23514';
 END IF;
 IF NOT s.is_active THEN
   IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Recurring schedule is paused' USING ERRCODE='23514';
   ELSIF (NEW.schedule_id,NEW.scheduled_date) IS DISTINCT FROM (OLD.schedule_id,OLD.scheduled_date) THEN
     RAISE EXCEPTION 'Recurring schedule is paused' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.bf6_guard_schedule_account()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF NEW.is_archived AND NOT OLD.is_archived AND EXISTS(
 SELECT 1 FROM public.bf6_recurring_schedules WHERE account_id=OLD.id AND is_active) THEN
   RAISE EXCEPTION 'Pause recurring bills and income before archiving this account' USING ERRCODE='23514';
 END IF;
 IF NEW.opening_date IS DISTINCT FROM OLD.opening_date AND EXISTS(
 SELECT 1 FROM public.bf6_recurring_schedules WHERE account_id=OLD.id AND first_due_date<NEW.opening_date) THEN
   RAISE EXCEPTION 'Opening date cannot be later than a recurring schedule' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bf6_schedules_guard BEFORE INSERT OR UPDATE ON public.bf6_recurring_schedules
 FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_schedule();
CREATE TRIGGER bf6_schedules_stamp BEFORE INSERT OR UPDATE ON public.bf6_recurring_schedules
 FOR EACH ROW EXECUTE FUNCTION public.bf6_stamp();
CREATE TRIGGER bf6_transactions_occurrence BEFORE INSERT OR UPDATE ON public.bf6_transactions
 FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_occurrence();
CREATE TRIGGER bf6_accounts_schedule_guard BEFORE UPDATE ON public.bf6_accounts
 FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_schedule_account();
ALTER TABLE public.bf6_recurring_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bf6_recurring_schedules FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.bf6_recurring_schedules TO authenticated;
CREATE POLICY bf6_recurring_family ON public.bf6_recurring_schedules FOR ALL TO authenticated
 USING (EXISTS(SELECT 1 FROM public.family_members m WHERE m.user_id=(SELECT auth.uid())))
 WITH CHECK (EXISTS(SELECT 1 FROM public.family_members m WHERE m.user_id=(SELECT auth.uid())));
REVOKE ALL ON FUNCTION public.bf6_occurs(public.bf6_recurring_schedules,date),public.bf6_guard_schedule(),public.bf6_guard_occurrence(),public.bf6_guard_schedule_account() FROM PUBLIC,anon,authenticated;
-- The security-invoker triggers need to call the pure, non-querying date helper.
GRANT EXECUTE ON FUNCTION public.bf6_occurs(public.bf6_recurring_schedules,date) TO authenticated;
COMMIT;
