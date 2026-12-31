# Budget Family 6.0

[Open Budget Family](https://alenreji.github.io/Budget-Family/)

Simple family budgeting with the existing shared Supabase sign-in. Alen, Feba and Joint account ownership views are display filters, not separate permissions. The production entry is the root `index.html`; never publish the sample preview as the production entry.

- Account ledger: chequing, savings, credit card, line of credit, cash, investment and other. Income, expenses and single-record transfers. Credit-card payment is not a second expense.
- Credit statements and recurring bill/salary confirmations. No automatic payments or bank connections.
- Family monthly and optional category budgets, savings allocations from actual savings, monthly/annual reports and local PDF export.
- Settings and sign-out, mobile-first interface, network-only service worker, no persisted auth session or cached financial ledger.

Storage and schemas: the original Supabase project, six `bf6_*` tables with RLS and security-invoker views. Existing family membership and login are retained. The retired legacy financial tables are not used by the new UI. No receipts, baby or leave features. Do not use a service-role/secret key in `config.js`.

Test: `node --test v6/tests/*.test.mjs`. See the phase documents and additive database migrations in `v6/`. See `v6/PHASE-7.md` for release and reset scope.
