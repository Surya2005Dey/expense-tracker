# Expense Tracker

**Live app: https://expense-tracker-five-sooty-83.vercel.app**

Log spending in a few taps, set monthly budgets, and see where the money goes. Built with Next.js.

- **Add fast**, or **scan a receipt** (read on your device).
- **Dashboard and insights**: budgets, month-end forecast, unusual spend, subscriptions, small leaks.
- **Import** bank statements (CSV) and **export** your data.
- **Installable** and works offline. Light or dark follows your device.
- Optional: **sync** between devices and an **AI monthly summary**.

How the code works: [CODE_GUIDE.md](CODE_GUIDE.md).

## Run it

Needs Node.js 22.12 or newer (the 22 or 24 LTS releases).

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:3210. **Try it with sample data** fills the app; remove it in Settings.

| Command | What it does |
|---|---|
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |
| `npm run build`, then `npm start` | Production version, with offline mode |

Both servers listen on this computer only. On your own server run `npm run build` (not `next build`, which skips the receipt-scanning files), then `npx next start -p 3210`, behind HTTPS so that offline mode and installing work.

## Sync (optional, Supabase)

1. Create a project at supabase.com (the free plan limits how many can be active).
2. In its **SQL Editor**, run `supabase/migrations/20261224000000_expense_tracker.sql`.
3. Copy `.env.example` to `.env.local`. Fill in the project URL and publishable key (from **Connect**).
4. In **Authentication → URL Configuration**, set the Site URL to `http://localhost:3210` and allow `http://localhost:3210/**`.
5. Restart `npm run dev` (for `npm start`, run `npm run build` again first), then **Settings → Sync across devices → I need an account**.

- The built-in email only reaches your Supabase team's addresses. Sign up with your Supabase account's email, or turn **Confirm email** off while you create the account and back on afterwards.
- Then turn off **Allow new users to sign up**, so nobody else can register.
- Free projects pause after a week without use. Restore it in the dashboard.

## AI summary and receipt reading (optional)

These call Claude (`claude-opus-5-6`). Each use is a paid API call, and the model needs 30-day data retention. The summary sends the month's totals, budgets, insights and five largest expenses with their notes. "Read with Claude" sends the receipt photo.

On your own computer:

```powershell
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

On Windows, use the zip from https://github.com/anthropics/anthropic-cli/releases (the linked steps assume WSL), or set the key. A key can go in `.env.local`. Restart the app afterwards.

With `npm run dev`, anyone using the app at `localhost` on this computer can use AI. With `npm start` or a hosted site, only signed-in emails in `AI_ALLOWED_EMAILS` can (this needs sync). Create those accounts first and turn off new sign-ups, so nobody else can register one of the addresses. `AI_ALLOW_ANONYMOUS=true` is for `npm start` on your own computer only.

## Put it online

Installing on a phone needs HTTPS, so deploy it. With Vercel:

1. Run `npx vercel` and sign in. A new project's first run already publishes the site.
2. In the project's **Environment Variables**, add your `.env.local` values. For AI use `ANTHROPIC_API_KEY` and `AI_ALLOWED_EMAILS`, never `AI_ALLOW_ANONYMOUS`.
3. Run `npx vercel --prod` to rebuild with those values.
4. Use the production domain (**Settings → Domains**), not the long deployment address. In Supabase, set it as the Site URL and add `https://<domain>/**` to Redirect URLs. Install the app from that address.

**Install:** Android Chrome, menu → *Add to Home screen*. iPhone Safari, *Share → Add to Home Screen* (do this before logging: the installed app keeps its own data).

Receipt scanning works offline after one scan made online (about 7 MB is downloaded).

## Your data

It is kept in the browser you use. Clearing that site's data erases it, so export your expenses as CSV now and then, or turn on sync.
