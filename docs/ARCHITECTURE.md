# Architecture

ZestOrder is one Next.js application (App Router) backed by PostgreSQL through Prisma. The host dashboard and the guest pages are part of the same app. There is no separate API server: pages are React Server Components that read the database directly, and changes go through **Server Actions**. The only API routes are the Auth.js handler and the AI menu reader.

```mermaid
flowchart LR
    subgraph Browser
        H[Host dashboard<br/>/admin]
        G[Guest page<br/>/e/slug]
        OCR[Tesseract.js<br/>photo text]
        PDF[react-pdf<br/>kitchen PDF]
    end
    subgraph "Next.js server"
        MW[middleware.ts<br/>protects /admin]
        RSC[Server Components<br/>pages]
        SA[Server Actions<br/>src/app/actions]
        AI["/api/menu-ai"]
        AUTH["/api/auth"]
    end
    DB[(PostgreSQL)]
    GEM[Google Gemini]

    H --> MW --> RSC
    H --> SA
    H --> AI --> GEM
    H -.fallback.-> OCR
    H --> PDF
    G --> RSC
    G --> SA
    RSC --> DB
    SA --> DB
    AUTH --> DB
```

---

## Routes

| Route | Who | What it is |
|---|---|---|
| `/` | anyone | Short welcome page with *Start hosting* and *Log in* |
| `/signup`, `/login` | anyone | Create an account / sign in |
| `/admin` | signed-in host | List of the host's events, *New event* |
| `/admin/e/[slug]` | the event's owner | Event workspace with **Orders**, **Menu** and **Settings** tabs |
| `/e/[slug]` | guests | Public ordering page. A `DRAFT` event is only visible to its owner (others get a 404) |
| `/api/auth/[...nextauth]` | Auth.js | Sign-in, sign-out, session |
| `/api/menu-ai` | signed-in host | Sends menu files to Gemini and returns menu JSON ([MENU_IMPORT.md](MENU_IMPORT.md)) |

Icons (`icon.svg`, `apple-icon.png`, `favicon.ico`) sit in `src/app/` and are picked up by Next.js automatically.

---

## Authentication

- **Auth.js (NextAuth v5)** with the *Credentials* provider: email and password, checked against a bcrypt hash in `User.passwordHash`. Sessions are JWTs; the user id is copied into `session.user.id`.
- `src/auth.config.ts` holds the edge-safe part (pages, callbacks, `trustHost: true` because the app runs behind Caddy). `src/auth.ts` adds the Credentials provider, which needs Prisma and bcrypt.
- `src/middleware.ts` runs on `/admin/:path*` only and sends signed-out visitors to `/login`.
- **Ownership checks happen in every server action and page**, not just in the middleware: each action loads the event and compares its `userId` with the session's user before changing anything.
- Guests never sign in. They identify themselves with a name when ordering.

---

## Server actions

All writes go through `src/app/actions/`:

| File | Actions |
|---|---|
| `auth.ts` | `signUp` (Zod-validated, bcrypt hash) |
| `events.ts` | `createEvent`, `updateEventStatus`, `updateEventSettings`, `deleteEvent` |
| `menu.ts` | `importMenuFromJson` (replace or add), `addMenuItem`, `updateMenuItem`, `deleteMenuItem`, `updateBundle`, `deleteBundle`, `deleteAllMenuItems`, `saveMenuJson`, `getMenuJson` |
| `category.ts` | `getCategories`, `createCategory`, `updateCategory`, `deleteCategory` |
| `orders.ts` | `submitGuestOrder` (public), `deleteGuestOrder` (owner) |
| `pdf.ts` | `extractTextFromPDF`: reads the text layer of an uploaded PDF on the server (`pdf-parse`) |

After a change, the client calls `router.refresh()` so the Server Components re-read the database. The Orders tab also refreshes itself every 30 seconds while the browser tab is visible.

---

## Data model

Defined in [`prisma/schema.prisma`](../prisma/schema.prisma). Every event-owned table cascades on delete, so deleting an event removes its menu and orders.

```mermaid
erDiagram
    User ||--o{ Event : owns
    Event ||--o{ Category : has
    Event ||--o{ MenuItem : has
    Event ||--o{ Bundle : has
    Event ||--o{ GuestOrder : receives
    Category ||--o{ Category : "sub-categories"
    Category ||--o{ MenuItem : contains
    MenuItem ||--o{ MenuItemOption : "sizes / variants"
    MenuItem ||--o{ MenuItemImage : images
    Bundle ||--o{ BundleLine : courses
    GuestOrder ||--o{ OrderItem : lines
    OrderItem }o--o| MenuItem : "dish (ITEM)"
    OrderItem }o--o| Bundle : "set menu (BUNDLE)"
```

| Model | Notes |
|---|---|
| `User` | Email (unique) and bcrypt password hash |
| `Event` | Unique public `slug`, `status` (`DRAFT` / `PUBLISHED` / `LOCKED`), restaurant name, `showPrices`, `spiceScale` (`GERMAN` / `INDIAN`), PDF header texts, optional VIP name and message |
| `Category` | Self-referencing `parentId` for sub-categories, `type` `FOOD` or `DRINK`, `isHidden`, a stable `key` unique per event |
| `MenuItem` | `code` unique per event, name, description, `price` (nullable), veg / vegan / drink flags, `tags`, `isHidden`, sort order |
| `MenuItemOption` | A size or variant with its own price (for example *0,3 l* / *0,5 l*) |
| `Bundle` + `BundleLine` | A set menu: code, name, one price, and the courses it includes |
| `GuestOrder` | One per guest per event: unique on `(eventId, guestName)`, plus a note |
| `OrderItem` | `kind` `ITEM` or `BUNDLE`; **snapshots** of code, name, option and unit price, plus quantity, spice level and a note |

**Why snapshots:** order lines copy the dish's code, name and price at the moment of ordering. Editing or deleting a dish later doesn't rewrite orders that were already placed.

---

## Main flows

### Host sets up an event

1. *New event* → `createEvent` makes a `DRAFT` event with a unique slug.
2. **Menu** tab → *Import menu*: read with AI, paste text, or paste JSON. The dialog shows a preview; *Import* calls `importMenuFromJson` (see [MENU_IMPORT.md](MENU_IMPORT.md)). Dishes can also be added and edited by hand.
3. **Settings** tab → restaurant name, prices on or off, spice scale, PDF texts, VIP.
4. Status → `PUBLISHED`, then *Copy guest link*.

### Guest orders

1. `/e/[slug]` loads the event, its visible categories, dishes and set menus in one Prisma query.
2. The guest builds a basket in the browser (`components/guest/guest-menu-client.tsx`) and enters their name.
3. `submitGuestOrder` validates the order with Zod and, in one transaction, creates the guest's order or replaces their earlier one (same name, same event). A `LOCKED` event rejects new orders.
4. If the name matches the event's VIP name, the guest sees the celebration message.

### Host collects the orders

- **Orders** tab: every guest's lines, totals, a search, and a refresh every 30 seconds.
- **Kitchen summary**: every dish counted across all guests, with options, spice levels and notes.
- **Export PDF**: built **in the browser** with `@react-pdf/renderer` (`components/admin/pdf-report.tsx`), using the Liberation Sans fonts in `public/fonts` so German characters and € render correctly.
- Status → `LOCKED` when ordering should stop.

---

## Code map

| Path | Purpose |
|---|---|
| `src/components/admin/admin-shell.tsx` | Dashboard layout: sidebar with recent events (desktop), top bar (mobile), centered content column |
| `src/components/admin/menu-tab.tsx` | Menu editing and the import dialog |
| `src/components/admin/orders-tab.tsx` | Orders list, totals, auto-refresh |
| `src/components/admin/kitchen-summary.tsx` | Per-dish counts for the kitchen |
| `src/components/admin/settings-tab.tsx` | Event settings |
| `src/components/admin/pdf-report.tsx` | The kitchen PDF document |
| `src/components/guest/guest-menu-client.tsx` | Guest menu, basket and order form |
| `src/lib/menu-import.ts` | Menu JSON normalising, the text-to-menu parser, the prompt for outside AI assistants |
| `src/lib/menu-ai-client.ts` | Browser side of AI reading: shrinks photos, uploads, reports progress |
| `src/lib/ocr.ts` | Tesseract.js photo reading in the browser (German + English) |
| `src/lib/validations.ts` | Zod schemas for events, menu JSON and guest orders |
| `src/lib/prisma.ts` | Shared Prisma client |

---

## Production build

The [`Dockerfile`](../Dockerfile) has four stages: `base` (Node 22, OpenSSL), `deps` (`npm ci` + `prisma generate`, also used to run migrations), `builder` (`next build` with `output: "standalone"`) and `runner` (only the standalone server, static files and `public/`, running as a non-root user). `next.config.ts` keeps `pdf-parse`, `pdfjs-dist` and `@napi-rs/canvas` out of the bundle so their native files ship with the standalone server.

How the image runs on the server is in [DEPLOYMENT.md](DEPLOYMENT.md).
