# Budget Family 6.0 — Phase 1 (account foundation)

**Status:** development branch only. The current v5.7.0 live app and shared data remain untouched. Phase 1 is an additive schema proposal for the same Supabase project, not a new paid project or a reset of the old data.

## Approved model

- One existing shared family login; access is restricted using the existing `public.family_members` membership rule. Alen, Feba and Joint are display/ownership labels, not separate logins.
- Manually tracked CAD accounts: chequing, savings, credit card, line of credit, cash, investment and other.
- Signed balances derived from opening balance plus recorded movements. An amount owed on a credit account is a negative balance; overpayments can create positive credit balances. Opening balances are not income.
- Three manual transaction types: income, expense, transfer. An actual transfer uses **one** record with two account IDs and one positive amount. Opening dates are before the day's recorded activity. Actual transactions cannot be future-dated; future scheduled items will remain proposals until manually confirmed.
- Optional preferred payment account on a credit card or line of credit. Statement tracking: stated balance, minimum and due date. A single payment transfer may link to its receiving account's statement. Actual card balance and remaining statement balance are intentionally separate. A statement is keyed by its due month, not the month it was entered.
- Categories are attached only to income and expenses; transfers do not appear in spending reports. No receipt, baby, leave, bank-import or repayment-strategy tables are introduced.
- All amounts are integer cents. The date default uses America/Moncton; a future recurring schedule does not affect balances.

## Schema at a glance

| Object | Purpose |
| --- | --- |
| `bf6_accounts` | Name, owner, type, opening date/balance, credit limit, preferred payment source |
| `bf6_transactions` | Income, expenses and transfers, including optional credit-statement link |
| `bf6_credit_statements` | One credit statement per account and due month |
| `bf6_account_postings` | Signed movement lines derived from the single transaction |
| `bf6_account_balances` | Current balance, outstanding debt, estimated available credit |
| `bf6_credit_statement_status` | Recorded payments, minimum remaining, statement remaining and status |
| `bf6_reportable_activity` | Income and expense rows only, with account owner |

Account opening balances can be corrected explicitly; such corrections do not create false income or spending. Existing transactions can be edited/deleted, and both account balances are recalculated. Archive accounts rather than deleting history; foreign keys protect linked statements and transactions. Writes should use the revision field for optimistic concurrency (filter `id` and `revision`, check that precisely one row changed). Transaction creation should use a client-generated UUID reused for retries and sync before retrying an uncertain save.

## Example (synthetic figures)

A starting $1,000 chequing balance and $200 outstanding credit card debt are stored as +100,000 and -20,000 cents. A $40 credit card payment is a single transfer:

- Chequing: $960
- Credit card: $160 owing
- Family net balance: $800 (unchanged)
- Additional expense: $0

A $75 credit card purchase is an expense, reduces the card's signed balance, and is counted once in spending. A savings transfer simply moves money between accounts. In Phase 5 a goal allocation will be a designation of actual savings, not another deposit.

## Verification and rollout

1. Review the additive migration `database/001-accounts.sql`. It requires PostgreSQL 15+ (security-invoker views) and the existing Supabase roles/auth dependency and family-membership table. It does not change any v5.7 tables or authentication.
2. Apply in a test database or the intended existing project's empty v6 namespace only when authorized. Do not create a paid database branch without approval.
3. Run `database/001-accounts-test.sql` in a test environment. It uses synthetic fixtures and rolls the transaction back; exercises balance calculation, edited/deleted payments, statements, constraints, revisions and nonmember RLS.
4. Run `node --test v6/tests/ledger.test.mjs` for independent ledger/UI-form contract tests. The JS preview helpers are not an alternative to the database's validation or security.
5. Verify the v6 tables are empty and the authorized shared login is able to read the new views, while a nonmember/anonymous session cannot see them. No real financial records should be added during validation.
6. Only after Phase 1 approval, start the v6 interface. Recurring schedules (manual confirmation), optional savings goal allocations, monthly/category budgets, reporting UI and profile/settings are later phases. Reset existing financial data only after v6 passes acceptance testing and the reset scope is approved.

**Local validation limitation:** the six JavaScript tests run locally, but this environment does not have a PostgreSQL server. Migration/integration execution and authorized-login verification are still required; do not treat the migration as deployed just because it is committed.
