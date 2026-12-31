-- Phase 1 follow-up: cover both parts of the credit-statement foreign key.
-- Only v6 indexes are affected; no financial records are changed.
BEGIN;
CREATE INDEX bf6_transaction_statement_account_idx
  ON public.bf6_transactions(statement_id, to_account_id);
DROP INDEX public.bf6_transaction_statement_idx;
COMMIT;
