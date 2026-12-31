-- Budget Family 6.0 / Phase 1
-- Additive migration for the EXISTING Supabase project (PostgreSQL 15+).
-- Creates empty v6-only tables, policies, and invoker views. No old data is changed.
-- Run once as the project administrator. If anything fails, the whole migration rolls back.
BEGIN;

CREATE FUNCTION public.bf6_today()
RETURNS date LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT (pg_catalog.now() AT TIME ZONE 'America/Moncton')::date $$;

CREATE TABLE public.bf6_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  owner text NOT NULL CHECK (owner IN ('Alen', 'Feba', 'Shared')),
  account_type text NOT NULL CHECK (account_type IN
    ('chequing','savings','credit_card','line_of_credit','cash','investment','other')),
  opening_balance_cents bigint NOT NULL DEFAULT 0
    CHECK (opening_balance_cents BETWEEN -99999999999 AND 99999999999),
  opening_date date NOT NULL DEFAULT public.bf6_today()
    CHECK (opening_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  credit_limit_cents bigint CHECK (credit_limit_cents BETWEEN 0 AND 99999999999),
  preferred_payment_account_id uuid REFERENCES public.bf6_accounts(id) ON DELETE RESTRICT,
  is_archived boolean NOT NULL DEFAULT false,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (account_type IN ('credit_card','line_of_credit') AND credit_limit_cents IS NOT NULL)
    OR
    (account_type NOT IN ('credit_card','line_of_credit') AND credit_limit_cents IS NULL
      AND preferred_payment_account_id IS NULL)
  ),
  CHECK (preferred_payment_account_id IS NULL OR preferred_payment_account_id <> id)
);

CREATE TABLE public.bf6_credit_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.bf6_accounts(id) ON DELETE RESTRICT,
  statement_balance_cents bigint NOT NULL CHECK (statement_balance_cents BETWEEN 0 AND 99999999999),
  minimum_cents bigint NOT NULL CHECK (minimum_cents BETWEEN 0 AND statement_balance_cents),
  due_date date NOT NULL CHECK (due_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  due_month date GENERATED ALWAYS AS
     (make_date(extract(year FROM due_date)::integer, extract(month FROM due_date)::integer, 1)) STORED,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, due_month),
  UNIQUE (id, account_id)
);

-- Each movement is one record; there are never two independent transfer records to reconcile.
-- Positive amounts only; the from/to sides determine the signed movement.
-- category is an income source for income and an expense category for expenses.
CREATE TABLE public.bf6_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('income','expense','transfer')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  transaction_date date NOT NULL DEFAULT public.bf6_today()
    CHECK (transaction_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  from_account_id uuid REFERENCES public.bf6_accounts(id) ON DELETE RESTRICT,
  to_account_id uuid REFERENCES public.bf6_accounts(id) ON DELETE RESTRICT,
  category text CHECK (category IS NULL OR char_length(btrim(category)) BETWEEN 1 AND 80),
  note text CHECK (note IS NULL OR char_length(note) <= 240),
  statement_id uuid,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'income' AND from_account_id IS NULL AND to_account_id IS NOT NULL AND category IS NOT NULL)
    OR (kind = 'expense' AND from_account_id IS NOT NULL AND to_account_id IS NULL AND category IS NOT NULL)
    OR (kind = 'transfer' AND from_account_id IS NOT NULL AND to_account_id IS NOT NULL
      AND from_account_id <> to_account_id AND category IS NULL)
  ),
  CHECK (statement_id IS NULL OR kind = 'transfer'),
  -- Payment can only be linked to a statement on the receiving credit account.
  FOREIGN KEY (statement_id, to_account_id)
    REFERENCES public.bf6_credit_statements(id, account_id) ON DELETE RESTRICT
);

CREATE INDEX bf6_account_preferred_idx ON public.bf6_accounts(preferred_payment_account_id);
CREATE INDEX bf6_transaction_from_date_idx ON public.bf6_transactions(from_account_id, transaction_date);
CREATE INDEX bf6_transaction_to_date_idx ON public.bf6_transactions(to_account_id, transaction_date);
CREATE INDEX bf6_transaction_date_idx ON public.bf6_transactions(transaction_date);
CREATE INDEX bf6_transaction_statement_idx ON public.bf6_transactions(statement_id)
  WHERE statement_id IS NOT NULL;

-- Revision changes with each update, allowing future UI writes to use WHERE revision = expected.
CREATE FUNCTION public.bf6_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.revision := 1;
    NEW.created_at := pg_catalog.now();
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Record identity cannot change' USING ERRCODE = '23514';
    END IF;
    NEW.revision := OLD.revision + 1;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END $$;

CREATE FUNCTION public.bf6_guard_account()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE source_type text; source_archived boolean;
BEGIN
  IF NEW.opening_date > public.bf6_today() THEN
    RAISE EXCEPTION 'Opening balance date cannot be in the future' USING ERRCODE = '23514';
  END IF;
  IF NEW.preferred_payment_account_id IS NOT NULL THEN
    SELECT a.account_type, a.is_archived INTO source_type, source_archived
    FROM public.bf6_accounts a WHERE a.id = NEW.preferred_payment_account_id FOR SHARE;
    IF NOT FOUND OR source_type IN ('credit_card','line_of_credit') OR source_archived THEN
      RAISE EXCEPTION 'Preferred payment account must be an active non-credit account' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.account_type IS DISTINCT FROM OLD.account_type AND (
      EXISTS (SELECT 1 FROM public.bf6_transactions t WHERE t.from_account_id = OLD.id OR t.to_account_id = OLD.id)
      OR EXISTS (SELECT 1 FROM public.bf6_credit_statements s WHERE s.account_id = OLD.id)
      OR EXISTS (SELECT 1 FROM public.bf6_accounts a WHERE a.preferred_payment_account_id = OLD.id)
    ) THEN
      RAISE EXCEPTION 'Account type is locked once the account is used' USING ERRCODE = '23514';
    END IF;
    IF NEW.opening_date IS DISTINCT FROM OLD.opening_date AND EXISTS (
      SELECT 1 FROM public.bf6_transactions t
      WHERE (t.from_account_id = OLD.id OR t.to_account_id = OLD.id) AND t.transaction_date < NEW.opening_date
    ) THEN
      RAISE EXCEPTION 'Opening date cannot be later than recorded activity' USING ERRCODE = '23514';
    END IF;
    IF NEW.is_archived AND NOT OLD.is_archived AND EXISTS (
      SELECT 1 FROM public.bf6_accounts a WHERE a.preferred_payment_account_id = OLD.id
    ) THEN
      RAISE EXCEPTION 'Clear this account from preferred payment settings before archiving' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.bf6_guard_statement()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE a public.bf6_accounts%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.account_id IS DISTINCT FROM OLD.account_id THEN
    RAISE EXCEPTION 'A statement belongs to its original credit account' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO a FROM public.bf6_accounts WHERE id = NEW.account_id FOR SHARE;
  IF NOT FOUND OR a.account_type NOT IN ('credit_card','line_of_credit') THEN
    RAISE EXCEPTION 'Statements are for credit cards or lines of credit only' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' AND a.is_archived THEN
    RAISE EXCEPTION 'Cannot add a statement to an archived account' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.bf6_guard_transaction()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE a public.bf6_accounts%ROWTYPE;
BEGIN
  IF NEW.transaction_date > public.bf6_today() THEN
    RAISE EXCEPTION 'Record actual transactions when they occur, not future payments' USING ERRCODE = '23514';
  END IF;
  -- Lock account rows while validating the date and archival state. Stable order
  -- avoids taking the two accounts in opposite order for simultaneous transfers.
  FOR a IN SELECT * FROM public.bf6_accounts
    WHERE id IN (NEW.from_account_id, NEW.to_account_id) ORDER BY id FOR SHARE
  LOOP
    IF NEW.transaction_date < a.opening_date THEN
      RAISE EXCEPTION 'Transaction date precedes the account opening balance date' USING ERRCODE = '23514';
    END IF;
    IF a.is_archived THEN
      IF TG_OP = 'INSERT' THEN
        RAISE EXCEPTION 'Cannot use an archived account for new activity' USING ERRCODE = '23514';
      ELSIF a.id IS DISTINCT FROM OLD.from_account_id AND a.id IS DISTINCT FROM OLD.to_account_id THEN
        RAISE EXCEPTION 'Cannot move activity to an archived account' USING ERRCODE = '23514';
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

CREATE TRIGGER bf6_accounts_guard BEFORE INSERT OR UPDATE ON public.bf6_accounts
FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_account();
CREATE TRIGGER bf6_accounts_stamp BEFORE INSERT OR UPDATE ON public.bf6_accounts
FOR EACH ROW EXECUTE FUNCTION public.bf6_stamp();
CREATE TRIGGER bf6_credit_statements_guard BEFORE INSERT OR UPDATE ON public.bf6_credit_statements
FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_statement();
CREATE TRIGGER bf6_credit_statements_stamp BEFORE INSERT OR UPDATE ON public.bf6_credit_statements
FOR EACH ROW EXECUTE FUNCTION public.bf6_stamp();
CREATE TRIGGER bf6_transactions_guard BEFORE INSERT OR UPDATE ON public.bf6_transactions
FOR EACH ROW EXECUTE FUNCTION public.bf6_guard_transaction();
CREATE TRIGGER bf6_transactions_stamp BEFORE INSERT OR UPDATE ON public.bf6_transactions
FOR EACH ROW EXECUTE FUNCTION public.bf6_stamp();

-- Reuse the existing membership rule. Owners are display filters, not separate
-- access controls: Alen and Feba have the same authenticated family access.
ALTER TABLE public.bf6_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bf6_credit_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bf6_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bf6_accounts, public.bf6_credit_statements, public.bf6_transactions
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.bf6_accounts, public.bf6_credit_statements, public.bf6_transactions TO authenticated;

CREATE POLICY bf6_accounts_family ON public.bf6_accounts FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.family_members m WHERE m.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.family_members m WHERE m.user_id = (SELECT auth.uid())));
CREATE POLICY bf6_credit_statements_family ON public.bf6_credit_statements FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.family_members m WHERE m.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.family_members m WHERE m.user_id = (SELECT auth.uid())));
CREATE POLICY bf6_transactions_family ON public.bf6_transactions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.family_members m WHERE m.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.family_members m WHERE m.user_id = (SELECT auth.uid())));

-- Views use the caller's permissions and RLS, never the view owner's.
CREATE VIEW public.bf6_account_postings WITH (security_invoker = true) AS
  SELECT id AS transaction_id, from_account_id AS account_id, transaction_date,
    -amount_cents AS delta_cents FROM public.bf6_transactions WHERE from_account_id IS NOT NULL
  UNION ALL
  SELECT id AS transaction_id, to_account_id AS account_id, transaction_date,
    amount_cents AS delta_cents FROM public.bf6_transactions WHERE to_account_id IS NOT NULL;

CREATE VIEW public.bf6_account_balances WITH (security_invoker = true) AS
  WITH movements AS (
    SELECT account_id, sum(delta_cents) AS movement_cents
    FROM public.bf6_account_postings GROUP BY account_id
  ), balances AS (
    SELECT a.*, a.opening_balance_cents + coalesce(m.movement_cents, 0) AS balance_cents
    FROM public.bf6_accounts a LEFT JOIN movements m ON m.account_id = a.id
  )
  SELECT b.*,
    CASE WHEN account_type IN ('credit_card','line_of_credit')
      THEN greatest(0, -balance_cents) ELSE NULL END AS outstanding_cents,
    CASE WHEN account_type IN ('credit_card','line_of_credit')
      THEN greatest(0, credit_limit_cents - greatest(0, -balance_cents)) ELSE NULL END AS available_credit_cents
  FROM balances b;

CREATE VIEW public.bf6_credit_statement_status WITH (security_invoker = true) AS
  WITH payments AS (
    SELECT statement_id, sum(amount_cents) AS paid_cents
    FROM public.bf6_transactions WHERE statement_id IS NOT NULL AND kind = 'transfer'
    GROUP BY statement_id
  ), totals AS (
    SELECT s.*, coalesce(p.paid_cents, 0) AS paid_cents
    FROM public.bf6_credit_statements s LEFT JOIN payments p ON p.statement_id = s.id
  )
  SELECT t.*,
    greatest(0, minimum_cents - paid_cents) AS minimum_remaining_cents,
    greatest(0, statement_balance_cents - paid_cents) AS statement_remaining_cents,
    CASE
      WHEN paid_cents >= statement_balance_cents THEN 'paid'
      WHEN paid_cents >= minimum_cents THEN 'minimum_met'
      WHEN due_date < public.bf6_today() THEN 'overdue'
      ELSE 'upcoming'
    END AS payment_status
  FROM totals t;

-- Reports can aggregate these rows without treating transfers as expenses.
CREATE VIEW public.bf6_reportable_activity WITH (security_invoker = true) AS
  SELECT t.id, t.transaction_date, t.kind, t.amount_cents, t.category, t.note,
    a.id AS account_id, a.owner, a.account_type
  FROM public.bf6_transactions t JOIN public.bf6_accounts a
    ON a.id = coalesce(t.from_account_id, t.to_account_id)
  WHERE t.kind IN ('income','expense');

REVOKE ALL ON public.bf6_account_postings, public.bf6_account_balances,
  public.bf6_credit_statement_status, public.bf6_reportable_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bf6_account_postings, public.bf6_account_balances,
  public.bf6_credit_statement_status, public.bf6_reportable_activity TO authenticated;
REVOKE ALL ON FUNCTION public.bf6_today() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bf6_today() TO authenticated;
REVOKE ALL ON FUNCTION public.bf6_stamp(), public.bf6_guard_account(),
  public.bf6_guard_statement(), public.bf6_guard_transaction() FROM PUBLIC, anon, authenticated;

COMMIT;
