# Expense Tracker

**Live app: https://expense-tracker-five-sooty-83.vercel.app**

Log spending in a few taps, set monthly budgets, and see where the money goes. Built with Next.js.

- **Add fast**, or **scan a receipt** (read on your device).
- **Dashboard and insights**: budgets, month-end forecast, unusual spend, subscriptions, small leaks.
- **Import** bank statements (CSV) and **export** your data.
- **Installable** and works offline. Light or dark follows your device.
- **Accounts** (Neon): sign up, confirm your email, and your expenses follow you to every device.
- Optional: an **AI monthly summary**.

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

## Accounts (Neon)

With the three Neon settings in `.env.local`, people sign up and their expenses are saved in your database. Without them the app keeps everything on the device.

1. Create a project at neon.com and turn on **Auth** for it (or `neon neon-auth enable`).
2. Fill in `.env.local` from `.env.example`.
3. Create the tables: `npm run db:migrate`.
4. In **Auth → Settings**, require email verification with a code and allow your site's address. Turn off "Allow localhost" on the branch your live site uses.

- Neon's built-in email sender is for testing and is rate-limited. Before real users, add your own email (SMTP) provider in Neon's Auth settings.
- Use a separate Neon branch (for example `dev`) on your computer, so tests never touch real accounts.

## AI summary and receipt reading (optional)

These call Claude (`claude-opus-5-6`). Each use is a paid API call, and the model needs 30-day data retention. The summary sends the month's totals, budgets, insights and five largest expenses with their notes. "Read with Claude" sends the receipt photo.

On your own computer:

```powershell
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

On Windows, use the zip from https://github.com/anthropics/anthropic-cli/releases (the linked steps assume WSL), or set the key. A key can go in `.env.local`. Restart the app afterwards.

With `npm run dev`, anyone using the app at `localhost` on this computer can use AI. With `npm start` or a hosted site, only signed-in emails in `AI_ALLOWED_EMAILS` can (this needs accounts). Email confirmation means nobody else can register one of your addresses. `AI_ALLOW_ANONYMOUS=true` is for `npm start` on your own computer only.

## Put it online

Installing on a phone needs HTTPS, so deploy it. With Vercel:

1. Run `npx vercel` and sign in. A new project's first run already publishes the site.
2. In the project's **Environment Variables**, add the Neon settings (from your live branch). For AI use `ANTHROPIC_API_KEY` and `AI_ALLOWED_EMAILS`, never `AI_ALLOW_ANONYMOUS`.
3. Run `npx vercel --prod` to rebuild with those values.
4. Use the production domain (**Settings → Domains**), not the long deployment address. Add it to Neon Auth's trusted domains, and install the app from that address. `vercel.json` runs the server in Singapore, next to the database; change `regions` if your database is elsewhere.

**Install:** Android Chrome, menu → *Add to Home screen*. iPhone Safari, *Share → Add to Home Screen* (do this before logging: the installed app keeps its own data).

Receipt scanning works offline after one scan made online (about 7 MB is downloaded).

## Your data

With accounts, it is saved in your account and copied to the device, so it works offline. Signing out removes it from the device. Without accounts it is kept only in the browser you use: clearing that site's data erases it, so export your expenses as CSV now and then.
