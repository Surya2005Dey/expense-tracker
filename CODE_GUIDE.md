# Code guide

## The idea

The screens read from the browser's database (IndexedDB, through Dexie), so they work offline. With accounts on, Neon Auth signs people in and the server keeps each account's copy in Neon Postgres. The browser never talks to the database: it goes through `api/data`, which only ever touches the signed-in account's rows.

**One expense, start to finish:** `ExpenseForm` → `addExpense` (`lib/data.ts`) → IndexedDB → `AppShell` re-reads it live → insights are recalculated → screens update → if signed in, `AccountProvider` uploads it about 1.5 seconds later → `api/data/expenses` saves it for that account.

## Where things are

| Path | What it holds |
|---|---|
| `src/app/` | One folder per page, plus `api/` routes, icons and the manifest |
| `src/components/` | Screens, forms and charts |
| `src/db.ts` | The local database |
| `src/lib/data.ts` | Every change you make to the data |
| `src/lib/insights.ts` | The five insight rules |
| `src/lib/csv-import.ts` | Reading bank statements |
| `src/lib/ocr.ts`, `receipt.ts` | Photo to text, then text to amount, date and shop |
| `src/lib/sync/` | Keeping the device and the account in step |
| `src/lib/auth/` | Neon Auth, in the browser and on the server |
| `src/lib/server/` | The database queries and checks behind `api/data` and `api/account` |
| `src/components/auth/` | Sign-up, sign-in and password reset |
| `src/lib/ai/` | Claude calls and who may make them |
| `public/sw.js` | Offline support (production only) |
| `db/migrations/` | Database tables (`npm run db:migrate`) |

## Rules the code follows

- Money is stored as whole hundredths (₹12.50 is `1250`), so sums never drift.
- Dates are plain `YYYY-MM-DD` text in your local time.
- Deleting only marks a row `deleted`, so undo works and other devices hear about it.
- `updatedAt` and `dirty` tell sync what changed. When two devices change the same thing, the newer change wins, judged by each device's own clock.
- Sample data, demo budgets included, is never uploaded.
- The account id always comes from the session, never from the request.

## Changing things

| To change | Edit |
|---|---|
| Starting categories | `src/lib/categories.ts` |
| Currencies | `CURRENCIES` in `src/lib/money.ts` |
| When an insight appears | `src/lib/insights.ts` |
| Bank column names it recognises | `PATTERNS` in `src/lib/csv-import.ts` |
| Words that suggest a category | `RULES` in `src/lib/categorize.ts` |
| AI instructions | `src/lib/ai/claude.ts` |

Run `npm test` after a change. Tests sit next to the code they check (`*.test.ts`); `lib/server/accounts.test.ts` runs sync, the API routes and the SQL together on an in-memory Postgres. GitHub runs the tests, build and type check on every push to `main` and on pull requests (`.github/workflows/checks.yml`).
