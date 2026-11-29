# Sajilo (सजिलो)

A ledger you talk to, for the daily-savings collector who walks shop to shop every evening (in India: pigmy agents, bank mitras, every kirana with an udhaar book). He says the name and the amount in Hindi, Nepali, Maithili or English, hears it back, says "haan", and it is saved, even with no network.

## Quick start (one command, no keys)

```bash
git clone https://github.com/jha-niraj/sajilo.git && cd sajilo
docker compose up --build        # first build takes a few minutes
```

Then open **http://localhost:3100/login** and sign in with phone **`9503517330`**, PIN **`3110`** (a demo book: 12 customers, a month of history, two udharo people).

- Docker runs Postgres, a local Neon HTTP proxy (the app uses Neon's HTTP driver) and the app, creates the tables and loads the demo book. No secret keys are needed.
- **Works without keys:** landing page, sign-in, Today's tick list, finish day, month register and print, customers, loans and the interest calculator, recharge.
- **Voice and the AI bookkeeper need keys:** without them Munshi says "key not set". To try them, put your keys in a `.env` file next to `docker-compose.yml`:
  ```bash
  cp .env.example .env      # fill SARVAM_API_KEY and/or ANTHROPIC_API_KEY
  docker compose up --build
  ```
  (`ls -a` shows the file; Finder hides names that start with a dot.) Voice needs Chrome and microphone access (localhost counts as secure).
- **Reset the demo:** `docker compose down -v && docker compose up`.

**Live:** https://sajilo.gurukulhq.com (same demo sign-in, voice on).

## What it does

- **Munshi, the voice bookkeeper.** Tap once and talk: "Ram Bahadur paanch sau, Sita do sau" makes two cards, look-alike names are asked, repeats and odd amounts are flagged, "haan" saves, "galti" undoes, "agla" opens the next shop. Questions ("who owes the most?", "kitne log bache hain?") are answered out loud. Common sentences are understood on the phone itself (also offline); everything else goes to Claude with 36 tools, and every change shows a Confirm card first.
- **Daily collection.** Customers in route order, one tap per shop, missed days that become dues, catch-up payments that settle the oldest days first, a finish-day cash match, and monthly Bikram Sambat registers (print/PDF, share, CSV).
- **Lending.** Loans at "Rs X per 100 per month" on real BS month lengths, optional compounding, interest-first repayments, a "how much to take?" calculator and cash in hand.
- **Recharge.** NTC/Ncell e-load and cards as a separate book: stock, profit, udharo.
- **Photo import.** Snap a notebook page: Sarvam reads it (Nepali, handwritten), he checks and saves.
- **Offline first.** Every tap and voice entry is queued on the phone and synced when the signal returns.

Speech: Sarvam Saaras v4 (speech to text) and Bulbul v3 (voice). AI: Claude Sonnet 5.5 for chat, Haiku 5.5 for spoken turns. App: Next.js on Cloudflare Workers, Neon Postgres.

## Monorepo

```
apps/
  main/    Sajilo PWA (port 3100)
  admin/   Admin dashboard (port 3001)
packages/
  auth/      @repo/auth      Better Auth (phone + PIN for collectors, email for admins)
  db/        @repo/db        Drizzle schema + Neon HTTP client
  calendar/  @repo/calendar  Bikram Sambat helpers (tested)
  ui/        @repo/ui        shadcn/ui component library
  ai/        @repo/ai        OpenAI client + usage logging
  sarvamai/  @repo/sarvamai  Sarvam Doc AI client
  storage/   @repo/storage   Cloudflare R2 helpers
  core, errors, pdf, guides  shared utilities
plan/
  phase-1-daily-collection.md, phase-2-lending.md    decisions + task lists
  database-hyperdrive-vs-neon.pdf                    why Neon HTTP (no Hyperdrive yet)
```

## Stack

Next.js 16.3 (App Router, React 19) · Drizzle ORM on Neon (HTTP driver) · Better Auth · Tailwind CSS v4 + shadcn/ui · Dexie (IndexedDB) for offline · Cloudflare Workers via OpenNext · Turborepo + pnpm · TypeScript 5.9 · Vitest

## Develop locally (without Docker)

```bash
pnpm install

cp apps/main/.env.example apps/main/.env      # fill DATABASE_URL, BETTER_AUTH_SECRET, SARVAM_API_KEY
cp apps/admin/.env.example apps/admin/.env

pnpm --filter @repo/db db:push                # create tables
pnpm --filter @repo/db db:seed                # admin: superadmin@admin.com / Admin@1234

pnpm dev                                      # main :3100, admin :3001
```

Open http://localhost:3100, create an account with a phone number and a 4-digit PIN, then add customers (type, paste a list, or scan a photo).

## Tests

```bash
pnpm test        # BS calendar, collection ledger, interest engine, paste parser
```

## Deploy (Cloudflare Workers)

```bash
cd apps/main
# set your domain in wrangler.jsonc "vars"
npx wrangler secret put DATABASE_URL          # also BETTER_AUTH_SECRET, SARVAM_API_KEY, OPENAI_API_KEY, R2_*
pnpm deploy                                   # opennextjs-cloudflare build && deploy
```

Check a production build in the real Workers runtime first with `pnpm deploy:build && npx wrangler dev --local` (reads `apps/main/.dev.vars`).

## Notes

- `middleware.ts` keeps its name on purpose: OpenNext on Workers runs edge middleware, not Node "proxy".
- Next is pinned to 16.3.x until OpenNext supports 16.4.
- All money and calendar logic is pure and unit-tested in `apps/main/lib/money` and `packages/calendar`.
