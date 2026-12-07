# Roadmap

Ideas and planned work for ZestOrder. This is a working list, not a promise: priorities change as real parties show what gets in the way. What has already shipped is in the [changelog](https://zestorder.bhimesh.de/changelog).

Want to pick something up? See [CONTRIBUTING.md](../CONTRIBUTING.md).

---

## Next: gaps worth closing soon

These come from reading the current code. They are the first things to fix before more people rely on the app.

| Area | Today | Plan |
|---|---|---|
| **Password reset** | There is no "Forgot password?" flow. A host who forgets their password is locked out | Reset by email link (needs an email service) |
| **Guest identity** | A guest's order is stored under their name. Anyone who types the same name at the same event replaces that order | Give each guest a private edit link (a token in the URL or a cookie), and warn when a name is already taken |
| **Order prices** | The unit price saved with an order line is sent by the guest's browser | Look prices up on the server from the menu when the order is saved |
| **Draft events** | The guest page of a `DRAFT` event is hidden, but the order action itself only rejects `LOCKED` events | Reject orders unless the event is `PUBLISHED` |
| **Abuse limits** | No rate limits on sign-in, sign-up, orders or AI reading | Per-IP limits, starting with sign-in and `/api/menu-ai` |
| **Backups** | Nightly database dumps are kept on the same server | Copy them off the server automatically |
| **Automated tests** | None yet; changes are checked by hand on a test copy | Unit tests for the menu text parser and JSON normaliser first (pure functions with real menus as fixtures), then an end-to-end order test |
| **Time zones** | Some dates are formatted differently on the server and in the browser, which React reports as a hydration warning | Format dates in one fixed time zone |
| **Import preview** | After *Add to menu*, the host learns how many dishes were added and updated only after importing | Mark each dish as *New* or *Updated* in the preview, before importing |
| **Clean-up** | The `backend/` folder (only compiled Python files from an early prototype) and the unused `mammoth` package are still in the repo | Remove them |

---

## Later: product ideas

### For hosts

- **German interface** for the app and the website, so hosts and guests can use their own language.
- **Order deadline**: lock the event automatically at a set time, and show guests the countdown.
- **Reuse a menu**: duplicate an event, or start a new one from a restaurant's saved menu.
- **Send to the restaurant**: email or WhatsApp the kitchen summary and PDF in one click.
- **Who owes what**: per-guest totals ready to share for splitting the bill.
- **Co-hosts**: let a second person see the orders and manage the event.
- **Dish photos**: add photos to dishes in the menu editor. Today images can only come in through imported JSON, as image addresses.

### For guests

- **Filters**: vegetarian, vegan, and spicy or not.
- **Allergens**: show the EU's 14 allergen labels, which German menus print as letters or numbers next to each dish.
- **Order confirmation**: a link to come back to, and an optional email copy.

### Menu reading

- Read **allergen and additive footnotes** into dish labels instead of dropping them.
- Better results from **angled or curved phone photos** (straighten the page before reading).
- Keep the **original menu file** with the event, to check against later.

### Running it

- Error tracking and uptime alerts, without third-party analytics.
- A staging address for test copies instead of an SSH tunnel.
- An *Impressum* page on the website (required for German sites).
