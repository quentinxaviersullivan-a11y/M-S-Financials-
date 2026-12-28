# M&S Financials

A financial operating platform for a multinational CFO: reporting, variance analysis, planning, scenarios, approvals, ledger, treasury and audit in one interface.

**All data is demonstration data.** "Halvern Group", its people, balances, exchange rates and transactions are fictional. No live system is connected.

## Run it

```sh
cd platform
npm install
npm run dev        # development server
npm run build      # type-check, then write one self-contained file: dist/index.html
npm test           # model tests
npm run e2e        # browser tests of the built app (needs Playwright; run build first)
```

`dist/index.html` has no external requests and can be opened directly or hosted as a static file.

## How it is organised

| Path | Contents |
| --- | --- |
| `src/model` | Entities, chart of accounts, seeded data, the three-statement engine and ledger |
| `src/store.ts` | State, roles, permission checks, approvals, audit log and undo |
| `src/lib` | Number formatting, cell entry parsing, CSV and Excel writers, SHA-256 |
| `src/ui` | Shell, command palette, charts, financial grid, drill-down, filters |
| `src/pages` | One file per page |
| `tests` | Model tests and browser tests |

## Accounting rules

- Each entity is modelled in its functional currency. Income and cash flow are translated at average rates, the balance sheet at closing rates; the difference goes to the translation reserve.
- The balance sheet is never plugged. Tests check that it balances for every entity, version and month, and that cash flow reconciles to cash.
- Variances are signed by effect on profit: favourable is positive, adverse is negative and in parentheses.
- Ledger entries add up exactly to the balance they explain.
- A preparer can't approve their own submission. Approval limits depend on role.

## Before production use

This is a client application without a server. These need server-side work first:

- **Sign-in and permissions.** The user switcher is a demonstration. Roles are checked in the browser, so they are not a security boundary.
- **Audit history.** Entries are hash-chained, so a casual edit is detected, but someone with access to the browser can rewrite the whole log.
- **Storage.** Changes are kept in this browser's local storage and aren't shared between people.
- **Integrations.** ERP, bank, payroll and market-rate feeds are represented by seeded data.
