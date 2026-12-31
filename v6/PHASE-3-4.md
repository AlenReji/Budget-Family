# Budget Family v6 — Phases 3 and 4

## Build and data separation

- The v5.7 production site and legacy financial records are unchanged. The v6 development client is `v6/live.html`, with the existing root `config.js` and pinned Supabase client. It has the original shared family sign-in, independent Alen/Feba/Joint account ownership, membership verification, local-session sign-out, no persisted credentials or ledger, and read/write access to `bf6_*` records only.
- `v6/index.html` is the independent sample preview. The same UI operates on fabricated in-memory records; its CSP prohibits connections and it does not load the Supabase SDK or the config. Refresh restores the samples. Do not use the sample preview for real financial entries.
- No production release, data reset, separate paid Supabase project, bank connections, receipts, baby or leave features. Savings goals, budget limits, full reports and PDF exports remain Phase 5. Device acceptance and security settings review remain Phase 6.

## Phase 3: Accounts and transactions

- Add/edit/restore/archive accounts, with CAD opening balance, date and ownership. Credit limits and preferred paying account can be configured. Active schedules or references to a preferred account prevent archive; archived account history and balances remain included in totals.
- Record, edit and delete income, expenses and transfers, with category choices and optional note. An actual transfer moves money once, changing both balances but never spending or income. Opening balances do not count as income.
- Date and account validation uses the existing DB guards. Edits/deletes use expected record revision; inserts use a stable client-generated ID per form. If a response is lost, refresh to check existing records rather than blindly creating a replacement.

## Phase 4: Credit and recurring entries

- Credit-card/LOC details show estimated available credit, current account balance and separate statements; enter statement balance, minimum and due date. One statement per account and due month. The latest statement provides the card's single current reminder; historical statement balances are not additive. Payment defaults to the preferred bank account, actual date and minimum remaining (or statement remaining), with minimum, statement and custom amount options. Linked payment transfers reduce both balances and update statement status.
- New statement dates use the preceding due date plus one month, clamped when needed; minimum is suggested from prior statement and balance from current account. Confirm the actual values.
- Recurring templates include bill/income name, account, amount, category, start date, frequency and optional two days of month. Weekly, biweekly, twice monthly, monthly, quarterly and yearly frequencies use calendar dates anchored to the original schedule; month-end dates clamp when necessary.
- Each active schedule shows its earliest unconfirmed occurrence; an actual amount and date can be edited. Confirmation inserts exactly one income/expense with a unique schedule/date key; no scheduled job creates transactions. Deleting a confirmation reopens that occurrence. Pause/resume schedules; after confirmations exist, change timing/account by pausing and adding a new template. Earlier missed occurrences remain pending rather than being silently discarded.
- The additive `database/003-recurring.sql` migration is applied to the existing Supabase project. RLS uses the existing shared family membership, and all v6 views retain security-invoker behavior.

## Verification

- `node --test v6/tests/*.test.mjs`: 21 passing automated tests (ledger, recurrence, sample UI/sign-out, mocked authenticated adapter and idempotency).
- `database/003-recurring-test.sql` passed in the hosted DB, including duplicate prevention, calendar edges, no balance change from reminders, edited confirmation and nonmember RLS. `database/003-recurring-access-test.sql` passed using the real membership role in a transaction with synthetic fixtures. Both rolled back. All four v6 tables remain empty.
- Supabase security advisor reports the pre-existing leaked-password protection setting disabled; no new RLS/advisor warning. Review it during Phase 6 instead of changing auth configuration now.
- Desktop browser sample tests passed for new account, minimum payment, next statement, recurring bill confirmation, recurring income creation, and sign-out. Browser end-to-end sign-in and real manual entry on iPhone still need acceptance. Do not switch GitHub Pages from the current app until Phase 7.
