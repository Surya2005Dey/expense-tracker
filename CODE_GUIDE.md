# Code guide

## The idea

Your data lives in the browser (IndexedDB, through Dexie), so the screens work without a server. The only server code is three small routes for AI. Sync, when on, keeps a copy in Supabase.

**One expense, start to finish:** `ExpenseForm` → `addExpense` (`lib/data.ts`) → IndexedDB → `AppShell` re-reads it live → insights are recalculated → screens update → if signed in, it uploads about 1.5 seconds later.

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
| `src/lib/sync/` | Sync with Supabase |
| `src/lib/ai/` | Claude calls and who may make them |
| `public/sw.js` | Offline support (production only) |
| `supabase/` | Database tables and their security rules |

## Rules the code follows

- Money is stored as whole hundredths (₹12.50 is `1250`), so sums never drift.
- Dates are plain `YYYY-MM-DD` text in your local time.
- Deleting only marks a row `deleted`, so undo works and other devices hear about it.
- `updatedAt` and `dirty` tell sync what changed. When two devices change the same thing, the newer change wins, judged by each device's own clock.
- Sample data, demo budgets included, is never uploaded.

## Changing things

| To change | Edit |
|---|---|
| Starting categories | `src/lib/categories.ts` |
| Currencies | `CURRENCIES` in `src/lib/money.ts` |
| When an insight appears | `src/lib/insights.ts` |
| Bank column names it recognises | `PATTERNS` in `src/lib/csv-import.ts` |
| Words that suggest a category | `RULES` in `src/lib/categorize.ts` |
| AI instructions | `src/lib/ai/claude.ts` |

Run `npm test` after a change. Tests sit next to the code they check (`*.test.ts`), and `supabase/migration.test.ts` runs the SQL on an in-memory Postgres. GitHub runs the tests, build and type check on every push to `main` and on pull requests (`.github/workflows/checks.yml`).
