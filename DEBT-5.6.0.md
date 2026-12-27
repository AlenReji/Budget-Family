# Budget Family 5.6.0 – Debt & repayment

## Deployment gate
1. Keep main / the live 5.5.5 app unchanged until the Supabase upgrade is applied.
2. In the existing project SQL Editor, review and run `debt-migration-5.6.0.sql`.
   It creates a debt-only table, validation function, family-membership RLS and
   optimistic revision trigger. It does not change existing financial rows.
3. Verify that `family_debts` exists, RLS is enabled, and the family account can
   read it. Anonymous and non-member sessions must not be able to read/write it.
4. Deploy the reviewed app. Verify both phones show 5.6.0 before adding debt
   records: 5.5.5 does not know about debt transactions and would show an
   incorrect cash balance once debt repayments exist.
5. Run the live smoke tests below with fictional data, then remove it.

## Accounting
- Starting debt is a liability, not a historical expense or cash outflow.
- New credit purchases and recorded interest/fees are categorized expenses,
  included in Activity, analytics and budget limits, but do not immediately
  reduce available cash.
- Actual repayments reduce available cash and the debt balance, but are not
  counted again in spending. Repayments appear in Activity, debt history and PDF.
- Do not record the same purchase as a normal cash expense and as a credit
  purchase. Existing records are never converted automatically.
- Assign a payment to its actual statement to satisfy that statement minimum.
  Future-dated payments don't satisfy minimums until their date.
- Each account stores its month-specific statement minimum, due date and optional
  extra amount/date. Skipping an extra never changes the minimum or creates a
  transaction. Optional plans can be edited/rescheduled.
- Smart extra recommendations use recorded cash as of today, reserve for unpaid
  statement minimums, scheduled unpaid bills, remaining budget limits,
  future-dated outflows, optional baby checklist, other entered spending/savings
  and user-entered reserve. Expected income is separate. The estimate may
  conservatively double-reserve overlapping items. Review unbudgeted costs.
- Payoff forecast assumes a constant total payment, approximate monthly interest
  and no new purchases or fees; it is not a bank statement or a promise.
- Strategy and calculator inputs are device-session settings, not shared saved
  plans. Accounts, transactions and statement plans/skip choices are shared.
- Transaction backups intentionally exclude the new debt ledger. PDF includes a
  debt summary; this is not a restorable backup.

## Local tests
Run `node tests/debt.test.cjs` and `node --check app.js`, `node --check debt.js`.
The test exercises original 5.5.5 arithmetic, opening balances, credit purchases,
interest, repayments, carryover, reversal, minimums, future payment handling,
skip, priority, payoff model, missing statements and cash reserve guard.

## Live smoke test (after migration and deployment)
Use fictional account named TEST CARD and a date in the current selected month.
- Set outstanding balance $1,000, APR 20%, statement minimum $30, optional extra $50.
  No opening cash or expense should change.
- Record a credit purchase $40 under Groceries: debt $1,040, Groceries spending
  +$40, unchanged cash. Do not add a cash expense for the same purchase.
- Record interest $10: debt $1,050, interest spending +$10, unchanged cash.
- Record payment $30 associated with current statement: debt $1,020, cash -$30,
  spending still $50. Required minimum is paid if payment date is today or earlier.
- Skip extra: no ledger or cash change; minimum remains paid. Resume extra and
  change date; calendar optional marker changes.
- Review Activity (filter Debt payment / expense), PDF, Home and next month carry.
- Test current-month planner with a reserve exceeding actual cash: no extra
  recommendation. If income is expected but not received, it must not increase
  the recorded cash figure. Missing statement must block suggestions.
- Sync both devices. Confirm a stale conflicting edit cannot overwrite a newer
  account revision. Confirm privacy mode hides debt information.
- Remove test payment, interest and purchase; remove statement; delete TEST CARD.
  Verify previous balances, limits and schedules are unchanged.
