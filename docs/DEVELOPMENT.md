# Development

How to run ZestOrder on your own machine.

## Prerequisites

- **Node.js 20 or newer** (production uses Node 22)
- **Docker**, for the local PostgreSQL. Any PostgreSQL 15+ works if you'd rather use your own.

## First run

```bash
npm install
docker compose up -d
```

`docker-compose.yml` starts PostgreSQL 15 on **port 5433** (so it doesn't clash with a Postgres you may already run on 5432), with user `partyuser`, password `partypassword` and database `partyorder`. These are local-only development values.

Create `.env` in the project root. It is gitignored, so a fresh clone has none:

```bash
DATABASE_URL="postgresql://partyuser:partypassword@localhost:5433/partyorder"
AUTH_SECRET="replace-me"
NEXTAUTH_URL="http://localhost:3000"
GEMINI_API_KEY=""
```

Then create the tables, optionally add the demo account, and start the app:

```bash
npx prisma migrate dev
npx prisma db seed
npm run dev
```

- Host dashboard: http://localhost:3000/admin
- Guest page: http://localhost:3000/e/&lt;event-slug&gt; (publish the event first, or stay signed in as its owner)

`npx prisma db seed` creates or updates `admin@example.com` with the password `adminpassword` (see `prisma/seed.ts`). It is for local development only; you can also just sign up.

## Environment variables

| Variable | Needed | What it is |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `AUTH_SECRET` | yes | Secret that signs session tokens. `openssl rand -base64 32` (or `npx auth secret`). Production also passes it as `NEXTAUTH_SECRET` |
| `NEXTAUTH_URL` | yes | The app's public address (`http://localhost:3000` locally) |
| `GEMINI_API_KEY` | no | Free key from https://aistudio.google.com/apikey. Without it, *Read with AI* explains how to set it up and the import reads menus without AI |
| `PORT` | no | Port for `npm start` |

Production values live in `.env.production` on the server; see [`.env.production.example`](../.env.production.example) and [DEPLOYMENT.md](DEPLOYMENT.md).

## Trying menu reading locally

- **With AI:** add a `GEMINI_API_KEY`, restart `npm run dev`, then *Menu → Import menu → Choose PDF or photos*.
- **Without AI:** leave the key empty. The same button then reads photos in the browser with Tesseract.js and PDFs from their text layer. The first photo takes longer while the browser downloads the OCR engine and the German and English language data.

How all of it works is in [MENU_IMPORT.md](MENU_IMPORT.md).

## Checks before you push

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Then click through the change in the browser: create an event, import a menu, place an order as a guest on a phone-sized window, and export the PDF.

## Prisma commands

### Fresh start — new machine or empty database

Run these in order after `npm install` and creating `.env`:

```bash
docker compose up -d
```

```bash
npx prisma migrate dev
```

```bash
npx prisma db seed
```

`migrate dev` on an empty database applies every migration in `prisma/migrations/` and runs `prisma generate` for you, so no separate generate step is needed.

If the Prisma Client types look stale after a clone or a dependency install, regenerate them explicitly:

```bash
npx prisma generate
```

### After changing `schema.prisma`

Create and apply a new migration (this also regenerates the client):

```bash
npx prisma migrate dev --name describe_your_change
```

### After pulling someone else's migrations

```bash
npx prisma migrate deploy
```

```bash
npx prisma generate
```

### Wipe and rebuild the local database

Drops the database, replays all migrations and re-runs the seed. **Deletes all local data.**

```bash
npx prisma migrate reset
```

### Check migration state

```bash
npx prisma migrate status
```

### Browse the data

```bash
npx prisma studio
```

### Production / deployed database

Never run `migrate dev` or `migrate reset` against production. With `DATABASE_URL` pointing at the production database:

```bash
npx prisma migrate deploy
```

### Quick reference

| Situation | Command |
|---|---|
| Fresh clone, empty DB | `npx prisma migrate dev` then `npx prisma db seed` |
| Edited `schema.prisma` | `npx prisma migrate dev --name <change>` |
| Pulled new migrations | `npx prisma migrate deploy` + `npx prisma generate` |
| Client types out of sync | `npx prisma generate` |
| Start local DB over | `npx prisma migrate reset` |
| Inspect data | `npx prisma studio` |
| Deploy to prod | `npx prisma migrate deploy` |
