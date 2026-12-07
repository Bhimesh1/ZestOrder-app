# ZestOrder

**Group food orders for parties and events, sorted.** A host creates an event, brings in the restaurant's menu, and shares one link. Every guest picks their own dishes on their phone, with no app and no account. The host gets a live order list, a kitchen summary with every dish counted, and a PDF to send to the restaurant.

| | |
|---|---|
| **App** | https://app-zestorder.bhimesh.de |
| **Website** | https://zestorder.bhimesh.de ([landing page repo](https://github.com/Bhimesh1/ZestOrder)) |
| **This repo** | https://github.com/Bhimesh1/app-ZestOrder |

---

## Features

### For the host

- **Events with one public link.** Each event gets its own address (`/e/<slug>`) and moves through `DRAFT → PUBLISHED → LOCKED`. A locked event stops taking orders.
- **Menu reading.** Upload a menu PDF or photos and Google Gemini turns it into dishes, categories and set menus. If the AI is busy or out of free quota, the menu is read without it: photos with text recognition in the browser, PDFs from their text layer. The host checks everything before guests see it. See [docs/MENU_IMPORT.md](docs/MENU_IMPORT.md).
- **Add to a menu, or replace it.** Import a second page of a menu later. Dishes already on the menu (same code and name) are updated, new ones are added, and the host is told how many of each.
- **Real menus.** Categories and sub-categories, dish codes, prices, descriptions, images, vegetarian and vegan labels, tags, sizes and options with their own prices, and set menus (several courses for one price).
- **Hide without deleting.** Any dish, category or set menu can be hidden from guests.
- **Orders tab.** Every guest's order, updated every 30 seconds, a search, and a kitchen summary that counts each dish across all guests.
- **Kitchen PDF.** One click turns all orders into a PDF for the restaurant, with a custom header, address and titles.
- **Event settings.** Restaurant name, show or hide prices, spice scale (German or Indian), and a "VIP" guest who gets a celebration message when ordering.

### For guests

- Open the link, browse the menu, choose quantity, option, spice level and a note.
- Orders are saved under the guest's name, so a guest can come back and change their order.
- Prices are copied into the order when it's placed, so later menu edits don't change past orders.

---

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Server Actions), React 19 |
| Language | TypeScript |
| Database | PostgreSQL (16 in production, 15 for local development) |
| ORM | Prisma 6 |
| Auth | Auth.js / NextAuth v5, email and password (bcrypt hashes) |
| UI | Tailwind CSS 4, shadcn/ui on Radix UI, lucide-react, Framer Motion, Sonner toasts |
| Validation | Zod |
| Menu reading | Google Gemini (`@google/genai`), Tesseract.js (in-browser OCR), `pdf-parse` (PDF text) |
| PDF output | `@react-pdf/renderer` |
| Hosting | Docker on a Linux VPS, Caddy for HTTPS, shared PostgreSQL |

---

## Documentation

| Document | What's in it |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the app is put together: routes, server actions, auth, data model, request flows |
| [docs/MENU_IMPORT.md](docs/MENU_IMPORT.md) | How menu reading works: the AI, the fallback without AI, the text parser, add vs replace |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | How it runs on the VPS: the shared platform, Caddy, releases, backups, test copies |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Running it locally, environment variables, Prisma commands |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Ideas and planned work |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to help |

---

## Quick start

Needs Node.js 20 or newer and Docker.

```bash
npm install
docker compose up -d          # PostgreSQL 15 on port 5433
```

Create `.env` in the project root:

```bash
DATABASE_URL="postgresql://partyuser:partypassword@localhost:5433/partyorder"
AUTH_SECRET="replace-me"      # openssl rand -base64 32
NEXTAUTH_URL="http://localhost:3000"
GEMINI_API_KEY=""             # optional, free key from https://aistudio.google.com/apikey
```

Then:

```bash
npx prisma migrate dev        # create the tables
npx prisma db seed            # optional: a demo admin account
npm run dev
```

Open http://localhost:3000, sign up, and create your first event. Full details are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

---

## Project structure

```
prisma/
  schema.prisma          data model
  migrations/            migration history (applied on every deploy)
  seed.ts                demo admin account for local development
src/
  app/
    page.tsx             small welcome page with Start hosting / Log in
    login/ signup/       sign-in pages
    admin/               host dashboard and the event workspace (/admin/e/[slug])
    e/[slug]/            the public guest ordering page
    actions/             server actions: auth, events, menu, categories, orders, PDF text
    api/auth/            Auth.js route handler
    api/menu-ai/         uploads a menu to Gemini and returns menu JSON
  components/
    admin/               dashboard shell, menu, orders and settings tabs, kitchen summary, PDF
    guest/               the guest menu and order flow
    brand/               ZestOrder logo
    ui/                  shadcn/ui components
  lib/                   Prisma client, Zod schemas, menu import and parsing, OCR, helpers
  auth.ts auth.config.ts middleware.ts
deploy/platform/         the VPS's shared Postgres and Caddy setup
Dockerfile               production image (Next.js standalone server)
docker-compose.prod.yml  production: migrate + app on the VPS
docker-compose.yml       local PostgreSQL for development
```

The marketing website lives in its own repository: [Bhimesh1/ZestOrder](https://github.com/Bhimesh1/ZestOrder).

---

## npm scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development server on http://localhost:3000 |
| `npm run build` | Production build |
| `npm start` | Production server on `$PORT` |
| `npm run lint` | ESLint |

---

Built by [Bhimesh Patil](https://www.linkedin.com/in/bhimesh-patil/).
