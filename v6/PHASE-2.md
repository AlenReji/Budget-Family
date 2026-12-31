# Budget Family 6.0 — Phase 2 design preview

This is the source of the private Phase 2 preview, separate from the live v5.7.0 application. Serve the `v6/` folder through an HTTP static host (ES modules require an HTTP origin), or open the separately published owner-private preview. No connection to Supabase is permitted by the preview's Content Security Policy.

## Design decisions

- Obsidian & Gold Minimal, with an accessible light theme and fixed Home / Activity / Accounts / Bills / Reports navigation. Settings is in the header.
- Home shows current cash plus savings (chequing, savings and cash; excludes credit limits and investments), monthly income/expenses, one add-transaction action and up to three upcoming payments. Net account balance, including liabilities, lives on Accounts.
- Family / Alen / Feba filters appear on financial pages. Joint accounts only appear in the combined view. Owner selection applies to the display, not permissions.
- Accounts are grouped by owner. Credit cards and lines of credit are accounts, not a separate debt centre.
- Sample transaction and account forms, statement payment shortcuts, schedule confirmations and report views demonstrate the intended experience; they update only in-memory synthetic records. They are not the implemented production write flows for Phases 3–5. Reload restores the original sample dataset; only the local theme preference persists.

## Validation

- Run `node --test v6/tests/ledger.test.mjs v6/tests/ui-model.test.mjs`: ten passing tests for the ledger and dashboard/sample-data model.
- Syntax and HTML asset checks pass. No real financial data, authentication credentials, third-party API, receipt or tracking integrations are present in the preview.
- The owner-private sample preview was published separately for design feedback. The actual authenticated client, complete production transaction editing, statement/schedule management, savings goals, report exports, and iPhone browser acceptance testing remain for later phases.
- Do not merge the demo into the live root or delete legacy data. Production integration must replace the demo model before release.

## Phase 2 refinement

Added a visible Sign out action in the header and Settings, with a preview-only signed-out screen. It clears the in-memory sample ledger and stores only a tab-session flag; reopening starts with fresh sample records. Actual Supabase authentication and sign-out are still pending production integration. Refined the mobile spacing, balance hierarchy and navigation, reduced repetitive payment metadata, and made entry sheets open from the bottom on phones. Session-state and UI-event smoke tests bring the total to thirteen passing tests.
