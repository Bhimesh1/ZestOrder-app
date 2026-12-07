# Menu import

Typing a 120-dish menu by hand is the slowest part of setting up an event, so ZestOrder reads it for you. Everything ends in the same place: a **preview the host checks**, then one `importMenuFromJson` call that saves the menu in a single database transaction. Nothing reaches guests until the host clicks *Import*.

```mermaid
flowchart TD
    U[Host uploads PDF or photos] --> AI["/api/menu-ai<br/>Google Gemini"]
    AI -- menu JSON --> P[Preview in the import dialog]
    AI -- "busy, out of quota,<br/>not set up" --> FB[Read without AI]
    FB --> PDFT["PDF: text layer<br/>(pdf-parse, on the server)"]
    FB --> OCR["Photos: Tesseract.js<br/>(in the browser)"]
    PDFT --> TXT[Menu text]
    OCR --> TXT
    TXT --> PARSER["menuTextToJson<br/>(text → dishes and set menus)"]
    PARSER --> P
    J[Host pastes JSON or text<br/>e.g. from their own AI assistant] --> P
    P --> N[normalizeMenuJson + Zod check]
    N --> IMP{"importMenuFromJson<br/>replace or add"}
    IMP --> DB[(PostgreSQL)]
```

---

## 1. Reading with AI

**Files:** `src/lib/menu-ai-client.ts` (browser), `src/app/api/menu-ai/route.ts` (server).

1. **In the browser**, photos larger than 2000 px or 1.5 MB are scaled down to 2000 px and re-encoded as JPEG. That is plenty for reading a menu and keeps uploads small. PDFs and HEIC photos are sent as they are.
2. **The server** checks the session, then the upload: up to 10 files, 18 MB together, PDF / JPG / PNG / WebP / HEIC.
3. It sends the files to **Google Gemini** with instructions (keep the menu's own dish numbers, don't invent prices, put sizes into options, put set menus into bundles, and so on) and a **JSON schema** generated from a Zod model, so the answer comes back as structured JSON.
4. **Several free-tier models are tried in order** (the list is `MODELS` in the route). Each model has its own free quota, so:
   - a **timeout** (75 s), **429** (quota used up), **500/503** (overloaded) or **404** (model retired) moves on to the next model;
   - if *every* model answered "busy", the two fastest are tried once more after 3 seconds;
   - if a model refuses the schema, the same model is retried in plain JSON mode with the prompt spelling out the shape.
5. The JSON is checked against the schema. Even if a field is off, it is sent on: the import dialog's own check repairs what it can and explains the rest.
6. Errors come back as plain sentences the host can act on ("Upload it in parts", "Try again tomorrow", …).

Without a `GEMINI_API_KEY`, the route answers with a setup message and the dialog reads the menu without AI instead.

**Privacy:** files sent to the AI go to Google. The free Gemini tier may use them to improve Google's models; the website's privacy policy says so.

---

## 2. Reading without AI (the fallback)

When the AI answer is *busy*, *out of quota*, *not set up* or *unreachable*, the dialog doesn't give up. It reads the same files another way and says so ("The AI is busy, reading the menu on this device instead…"). Problems that another reader wouldn't fix (signed out, wrong file type, too large) are shown as errors instead.

- **Photos** are read **in the browser** with **Tesseract.js** (`src/lib/ocr.ts`), using German and English language data. The photos don't leave the device; only the OCR engine and its language files are downloaded, and the browser caches them after the first use. HEIC photos can't be decoded in the browser, so the host is asked for JPG.
- **PDFs** are read on the ZestOrder server with `pdf-parse` (`src/app/actions/pdf.ts`). This only works for PDFs that contain text. A scanned PDF is a picture of text, so it is reported as such.

The text then goes through the **menu text parser**.

---

## 3. The menu text parser

`menuTextToJson` in `src/lib/menu-import.ts` turns plain menu text (from OCR, a PDF, or pasted by the host) into dishes, categories and set menus. It is built for how printed menus actually look, in German and English:

- **Prices** at the end of a line: `12,50`, `12.50 €`, `9 EUR`.
- **Dish codes** at the start: `12`, `A3`, `12a`, `M1.`, followed by the name.
- **Categories:** headings in capitals, or a line ending in a colon (`Vorspeisen:`).
- **Descriptions:** a line starting with a dash, or the text under a dish name.
- **Set menus:** headings such as *Menü*, *Set*, *Combo*, *Thali*, *Angebot*, "für 2 Personen" / "for 2 people", with the courses listed below (`I.`, `II.`, `1`, `2` …).
- **OCR clean-up:** dot leaders (`Schnitzel ........ 14,50`), stray marks and footnote symbols (`*`, `¹`, `®`), and junk tokens are removed from dish names.

The same file has `menuJsonToText`, which goes the other way, so the dialog can switch between a JSON view and a readable text view of the same menu.

---

## 4. Pasting JSON or text

The import dialog also takes:

- **Text**, typed or pasted, in the format the parser above understands.
- **JSON**, for example from the host's own AI assistant. The dialog shows the prompt (`AI_MENU_PROMPT`) to copy into ChatGPT, Claude or Gemini together with the menu.

`normalizeMenuJson` is forgiving about the JSON it receives: number codes, prices like `"14,50 €"`, category names instead of ids, `dishes` instead of `items`, duplicates, missing codes. It fixes what it can, lists warnings, and then `menuJsonSchema` (Zod) does the strict check. Problems are shown with the line they are on.

---

## 5. Saving: replace or add

`importMenuFromJson(eventId, json, mode)` in `src/app/actions/menu.ts` runs inside **one transaction**, so a failed import changes nothing.

| | **Replace** | **Add** |
|---|---|---|
| Use it for | A whole new menu | A second page, desserts, a drinks card… |
| Existing menu | Deleted first (dishes, options, images, set menus, categories) | Kept |
| Categories | Created from the import | Reused when the name (or id) matches, otherwise created after the existing ones |
| Dishes and set menus | Created | **Same code and same name → updated**. Same code but a different dish → the new one gets a free code (`12` → `12-2`) and the host is told. Otherwise created |
| Result shown | Number imported | "Added *n*, updated *m*", plus any renumbered codes |

After an *add*, the host sees how many dishes were added and updated, and which ones got new codes. On *Replace*, the imported JSON is also kept on the event (`Event.menuJson`) as a backup, and the restaurant name is filled in if the menu shows one.

---

## Changing the prompt or the models

- The **AI instructions** are `INSTRUCTIONS` in `src/app/api/menu-ai/route.ts`. The **schema** is the `AiMenu` Zod object in the same file.
- The **model list** is `MODELS`, best first. Google renames and retires free models; a retired one returns 404 and is skipped, but keep the list current.
- The **prompt for outside assistants** is `AI_MENU_PROMPT` in `src/lib/menu-import.ts`.
- Test changes with real menus: a clean PDF, a scanned PDF, phone photos at an angle, and a menu with set menus.
