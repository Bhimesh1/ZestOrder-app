// Helpers that make menu JSON from AI assistants importable.
// AI output is often wrapped in prose or ``` fences, uses numbers for codes,
// "14,90 €" for prices, category names instead of ids, and so on.
// Used by the import dialog (live check) and by the server action.

export const AI_MENU_PROMPT = `Convert the attached restaurant menu (PDF or photos) into JSON for ZestOrder. Reply with only the JSON, no explanation.

Use exactly this shape:
{
  "restaurant": "Restaurant name",
  "currency": "EUR",
  "categories": [
    { "id": "starters", "name": "Starters", "type": "FOOD" },
    { "id": "drinks", "name": "Drinks", "type": "DRINK" }
  ],
  "items": [
    {
      "code": "101",
      "name": "Butter Chicken",
      "description": "Chicken in a creamy tomato sauce",
      "categoryId": "starters",
      "subCategory": null,
      "price": 14.5,
      "diet": { "veg": false, "vegan": false },
      "options": [{ "label": "Large", "price": 16.5 }]
    }
  ],
  "bundles": [
    { "code": "M1", "name": "Menu for two", "price": 39.9, "lines": ["2x Samosa", "1x Butter Chicken"] }
  ]
}

Rules:
- Include every dish on the menu. Keep the menu's own dish numbers as "code" (as text). If a dish has no number, make up a short unique code.
- "categoryId" must match an "id" in "categories". Use "type": "DRINK" for drink categories.
- Prices are plain numbers with a dot (14.5, not "14,50 €"). If a dish comes in sizes, put each size in "options" and set "price" to the smallest.
- Set "veg" or "vegan" to true only when the menu marks the dish that way.
- Use empty lists for "options" and "bundles" when there are none.`

type AnyObj = Record<string, any>

export type ParseResult =
    | { ok: true; data: unknown; repaired: boolean }
    | { ok: false; error: string }

/** Pull the JSON out of an AI reply: drop ``` fences and any text around it. */
export function extractJsonText(input: string): string {
    let text = input.trim().replace(/^﻿/, "")
    const fence = text.match(/```[a-zA-Z]*\s*([\s\S]*?)```/)
    if (fence) text = fence[1].trim()

    const firstObj = text.indexOf("{")
    const firstArr = text.indexOf("[")
    const starts = [firstObj, firstArr].filter((i) => i >= 0)
    if (starts.length === 0) return text
    const start = Math.min(...starts)
    const closer = text[start] === "{" ? "}" : "]"
    const end = text.lastIndexOf(closer)
    return end > start ? text.slice(start, end + 1) : text.slice(start)
}

function lineOf(text: string, message: string) {
    const m = message.match(/position (\d+)/)
    if (!m) return null
    return text.slice(0, Number(m[1])).split("\n").length
}

/** Parse menu JSON, repairing the mistakes AI assistants usually make. */
export function parseMenuJson(input: string): ParseResult {
    if (!input.trim()) return { ok: false, error: "Paste the menu JSON first." }
    const text = extractJsonText(input)
    try {
        return { ok: true, data: JSON.parse(text), repaired: text !== input.trim() }
    } catch (first: any) {
        const repaired = text
            .replace(/[“”„‟″]/g, '"') // smart double quotes
            .replace(/^\s*\/\/.*$/gm, "") // whole-line comments
            .replace(/,(\s*[}\]])/g, "$1") // trailing commas
        try {
            return { ok: true, data: JSON.parse(repaired), repaired: true }
        } catch {
            const line = lineOf(text, String(first?.message ?? ""))
            const reason = String(first?.message ?? "Invalid JSON").replace(/^JSON\.parse: /, "")
            return { ok: false, error: line && !/line \d+/.test(reason) ? `${reason} (around line ${line})` : reason }
        }
    }
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim())

function bool(v: unknown) {
    if (typeof v === "boolean") return v
    if (typeof v === "number") return v !== 0
    const s = str(v).toLowerCase()
    return s === "true" || s === "yes" || s === "y" || s === "1"
}

/** 14.5, "14,50 €", "EUR 14.50", "1.234,50" → number, or null when there is none. */
export function toPrice(v: unknown): number | null {
    if (typeof v === "number") return Number.isFinite(v) ? v : null
    let s = str(v).replace(/[^\d.,-]/g, "")
    if (!s) return null
    if (s.includes(",") && s.includes(".")) {
        // whichever comes last is the decimal separator
        s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")
    } else if (s.includes(",")) {
        s = s.replace(",", ".")
    }
    const n = parseFloat(s)
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

export function slugify(s: string) {
    return (
        s
            .toLowerCase()
            .normalize("NFKD")
            .replace(/[̀-ͯ]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "category"
    )
}

const asArray = (v: unknown): any[] => (Array.isArray(v) ? v : [])

export interface NormalizedMenu {
    restaurant: string | null
    sourcePdf: string | null
    currency: string
    categories: { id: string; name: string; sort: number; type: "FOOD" | "DRINK" }[]
    items: {
        code: string
        name: string
        description: string | null
        categoryId: string
        subCategory: string | null
        price: number | null
        diet: { veg: boolean; vegan: boolean }
        images: string[]
        tags: string[]
        options: { label: string; metaQty: string | null; price: number }[]
    }[]
    bundles: { code: string; name: string; description: string | null; price: number; images: string[]; lines: string[] }[]
}

/** Coerce loosely shaped menu JSON into the shape menuJsonSchema expects. */
export function normalizeMenuJson(raw: unknown): { menu: NormalizedMenu; warnings: string[] } {
    const warnings: string[] = []
    let src: AnyObj = Array.isArray(raw) ? { items: raw } : raw && typeof raw === "object" ? (raw as AnyObj) : {}
    if (!src.items && src.menu && typeof src.menu === "object") src = { ...src.menu, ...src, items: src.menu.items }

    const rawItems = asArray(src.items ?? src.dishes ?? src.menuItems)
    const rawBundles = asArray(src.bundles ?? src.setMenus ?? src.sets)

    // Categories
    const categories: NormalizedMenu["categories"] = []
    const lookup = new Map<string, string>() // lower-case id or name → id

    const addCategory = (id: string, name: string, type: unknown) => {
        const t = str(type).toUpperCase()
        categories.push({
            id,
            name,
            sort: categories.length,
            type: t.startsWith("DRINK") || t.startsWith("BEVERAGE") || t === "GETRÄNKE" ? "DRINK" : "FOOD",
        })
        lookup.set(id.toLowerCase(), id)
        lookup.set(name.toLowerCase(), id)
    }

    asArray(src.categories).forEach((c) => {
        const cat = typeof c === "string" ? { name: c } : (c ?? {})
        const name = str(cat.name ?? cat.title) || str(cat.id)
        if (!name) return
        const id = str(cat.id ?? cat.key) || slugify(name)
        if (lookup.has(id.toLowerCase())) {
            warnings.push(`Category “${name}” appears twice; merged into one.`)
            return
        }
        addCategory(id, name, cat.type)
    })

    const resolveCategory = (ref: unknown): string => {
        const r = str(ref)
        if (!r) {
            if (!lookup.has("general")) addCategory("general", "General", "FOOD")
            return lookup.get("general")!
        }
        const found = lookup.get(r.toLowerCase())
        if (found) return found
        let id = slugify(r)
        while (lookup.has(id)) id = `${id}-x`
        addCategory(id, r, /drink|getränk|beverage/i.test(r) ? "DRINK" : "FOOD")
        return id
    }

    // Items
    const seenCodes = new Set<string>()
    const uniqueCode = (code: string, label: string, kind: string) => {
        if (!seenCodes.has(code.toLowerCase())) {
            seenCodes.add(code.toLowerCase())
            return code
        }
        let n = 2
        while (seenCodes.has(`${code}-${n}`.toLowerCase())) n++
        const next = `${code}-${n}`
        seenCodes.add(next.toLowerCase())
        warnings.push(`Code ${code} is used twice; ${kind} “${label}” was saved as ${next}.`)
        return next
    }

    const items: NormalizedMenu["items"] = []
    let missingCodes = 0
    rawItems.forEach((it, i) => {
        if (!it || typeof it !== "object") return
        const name = str(it.name ?? it.title ?? it.dish)
        if (!name) {
            warnings.push(`Skipped item ${i + 1}: it has no name.`)
            return
        }
        let code = str(it.code ?? it.number ?? it.nr ?? it.no ?? it.itemCode)
        if (!code) {
            missingCodes++
            code = `X${i + 1}`
        }
        code = uniqueCode(code, name, "dish")

        const diet = it.diet && typeof it.diet === "object" ? it.diet : {}
        const tags = asArray(it.tags).map(str).filter(Boolean)
        const lowerTags = tags.map((t) => t.toLowerCase())
        const vegan = bool(diet.vegan ?? it.vegan ?? it.isVegan) || lowerTags.includes("vegan")
        const veg =
            bool(diet.veg ?? diet.vegetarian ?? it.veg ?? it.vegetarian ?? it.isVeg) ||
            lowerTags.includes("vegetarian") || lowerTags.includes("veg")

        const options = asArray(it.options ?? it.sizes ?? it.variants)
            .map((o) => {
                const label = str(o?.label ?? o?.name ?? o?.size)
                const price = toPrice(o?.price)
                return label && price !== null ? { label, metaQty: str(o?.metaQty) || null, price } : null
            })
            .filter((o): o is NonNullable<typeof o> => o !== null)

        let price = toPrice(it.price)
        if (price === null && options.length > 0) price = Math.min(...options.map((o) => o.price))

        items.push({
            code,
            name,
            description: str(it.description ?? it.desc) || null,
            categoryId: resolveCategory(it.categoryId ?? it.category ?? it.categoryName ?? it.section),
            subCategory: str(it.subCategory ?? it.subcategory) || null,
            price,
            diet: { veg, vegan },
            images: asArray(it.images).map(str).filter(Boolean),
            tags,
            options,
        })
    })
    if (missingCodes > 0) warnings.push(`${missingCodes} ${missingCodes === 1 ? "dish had" : "dishes had"} no code and got one starting with X.`)

    // Bundles
    const bundles: NormalizedMenu["bundles"] = []
    rawBundles.forEach((b, i) => {
        if (!b || typeof b !== "object") return
        const name = str(b.name ?? b.title)
        if (!name) return
        const code = uniqueCode(str(b.code ?? b.number) || `M${i + 1}`, name, "set menu")
        const price = toPrice(b.price)
        if (price === null) warnings.push(`Set menu “${name}” has no price; saved as 0.00.`)
        const lines = asArray(b.lines ?? b.items ?? b.includes)
            .map((l) => {
                if (typeof l === "string") return l.trim()
                const label = str(l?.label ?? l?.name)
                if (!label) return ""
                const qty = Number(l?.qty ?? l?.quantity ?? 1) || 1
                return `${qty}x ${label}`
            })
            .filter(Boolean)
        bundles.push({ code, name, description: str(b.description) || null, price: price ?? 0, images: asArray(b.images).map(str).filter(Boolean), lines })
    })

    return {
        menu: {
            restaurant: str(src.restaurant ?? src.restaurantName ?? src.name) || null,
            sourcePdf: str(src.sourcePdf) || null,
            currency: str(src.currency) || "EUR",
            categories,
            items,
            bundles,
        },
        warnings,
    }
}

// A price has decimals ("4,50") or a currency sign ("12 €"), so "Chicken 65" keeps its 65
const PRICE_AT_END = /^(.*?)\s*(?:€\s*)?(\d{1,4}[.,]\d{1,2}|\d{1,4}(?=\s*(?:€|eur|euro)))\s*(?:€|eur|euro)?\s*$/i
// Code, then a separator, or straight into a capitalised name ("19Samosa" from OCR)
const CODE_AT_START = /^([A-Za-z]{0,2}\d{1,4}[A-Za-z]?)(?:[.):\-\s]+|(?=[A-ZÄÖÜ]))(.+)$/

// OCR turns dotted leaders ("Samosa ........ 4,50") into junk like "oo 0000080 RR"
const JUNK_TOKEN = /[.…·«»„_~]{2,}|^[^\p{L}\d(]+$|^[«»„"“”‚…·•_~=+*]|\d{3,}|^[a-z]{1,2}\d+$/u

function cleanDishName(raw: string) {
    const tokens = raw.replace(/\s+/g, " ").trim().split(" ")
    const kept: string[] = []
    for (const t of tokens) {
        if (kept.length > 0 && JUNK_TOKEN.test(t)) break
        kept.push(t)
    }
    // Stray one- or two-letter fragments left at the end ("Mango Chicken N ED")
    while (kept.length > 1 && /^[\p{L}]{1,2}$/u.test(kept[kept.length - 1])) kept.pop()
    return kept.join(" ").replace(/[\s.,:;\-–—]+$/, "")
}

// Allergen footnotes printed after a dish name ("Papadam¹", "Garlic Naan¹·⁶·⁹") come out of OCR as
// stray punctuation: "Papadam’", "Naan'+*", "Mix»". Where they appear, the dish name ends.
const MARKS = "’'‘\"”“*»«°+^~¹²³⁴⁵⁶⁷⁸⁹⁰®"
const NAME_THEN_MARK = new RegExp(`^(.*?\\p{L})[${MARKS}]+(?=\\s|$)`, "u")
const STRAY_MARKS = new RegExp(`[${MARKS}]+`, "gu")
// "GANESHA MENÜ I", "Set Menu 2", "Lunch Combo", "Thali Special"
const SET_HEADING = /(?<!\p{L})(men[uüù]e?|set|combo|thali|deal|angebot)(?!\p{L})/iu
// "Für 2 Personen 59,90" (OCR often reads "Für" as "Fiir")
const FOR_PERSONS = /(?<!\p{L})(f[uüi]+r|for|ab)\s+(\d+)\s*(pers\.?|personen|person|people|pax)(?!\p{L})/iu
// Words that start a description: "Dal Soup Linsensuppe nach Südindischer Art"
const CONNECTORS = new Set(["mit", "aus", "in", "im", "nach", "und", "vom", "von", "auf", "with", "and", "on", "served", "of", "from"])
const ROMAN_OR_NUMBER = /^(I{1,3}|IV|VI{0,3}|IX|X|\||l|\d{1,2})$/

/** "GANESHA MENU | EA" → "Ganesha Menu I" */
function setMenuName(line: string) {
    const words = line.replace(STRAY_MARKS, "").split(/\s+/).filter(Boolean)
    const at = words.findIndex((w) => SET_HEADING.test(w))
    let kept = at >= 0 ? words.slice(0, at + 1) : words.slice(0, 4)
    const next = at >= 0 ? words[at + 1] : undefined
    if (next && ROMAN_OR_NUMBER.test(next)) kept.push(next === "|" || next === "l" ? "I" : next)
    kept = kept.filter((w) => /\p{L}|\d/u.test(w))
    return kept
        .map((w) => (/^[\p{Lu}]{2,}$/u.test(w) && !/^(I{1,3}|IV|VI{0,3}|IX|X)$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w))
        .join(" ")
}

/** The dish name from a set menu line, without its description: "Dal Curry* Kichererbsen mit …" → "Dal Curry" */
function courseName(line: string) {
    // "Mango Eis’ oder Kulfi‘ oder Firni (Reispudding)": a choice, keep all of it
    if (/\s(oder|or)\s/i.test(line)) return line.replace(STRAY_MARKS, "").replace(/\s+/g, " ").trim()

    const words = line.split(/\s+/)
    let cut = line.length
    const marked = line.match(NAME_THEN_MARK)
    if (marked) cut = marked[1].length
    const c = words.findIndex((w, i) => i >= 2 && CONNECTORS.has(w.toLowerCase()))
    // "Chicken Soup Hühnersuppe mit Sahne": the word before "mit" starts the description.
    // With only two words before it, cut only when a description follows ("Aperitif Sekt mit Mango
    // Fruchtsaftgetränk"), not for a short course like "Butter Chicken mit Reis".
    if (c >= 3 || (c === 2 && words.length >= 5)) cut = Math.min(cut, words.slice(0, c - 1).join(" ").length)
    return line.slice(0, cut).replace(STRAY_MARKS, "").replace(/[\s,.;:\-–]+$/, "").trim()
}

// Markers written by menuJsonToText, so its text reads back the same:
// "Set menu: Family Feast", "Starters:", "– Tender chicken in a creamy sauce"
const SET_MARKER = /^(?:set\s*men[uü]|men[uü])\s*:\s*(.+)$/i
const CATEGORY_LINE = /^([^\d].{0,58}?)\s*:$/
const DESCRIPTION_LINE = /^[–—-]\s+(.+)$/

const isAllCapsHeading = (line: string) =>
    line.length <= 40 && line.split(/\s+/).length <= 4 && /\p{L}{3}/u.test(line) && line === line.toUpperCase()

/**
 * Turn pasted, PDF-extracted or photo (OCR) text into menu JSON.
 * Accepts "Code<Tab>Name<Tab>Price<Tab>Category" lines, or free lines like
 * "101. Butter Chicken 14,50 €" (the number is optional). A short line without a price
 * starts a category; a longer one right under a dish becomes that dish's description.
 * A set menu, a heading such as "Ganesha Menü I" followed by "Für 2 Personen 59,90" and
 * then its courses, becomes a bundle.
 */
export function menuTextToJson(text: string) {
    let category = "General"
    const rows: AnyObj[] = []
    const bundles: { name: string; price: string; description: string | null; lines: string[]; marked?: boolean }[] = []
    let lastRow: AnyObj | null = null
    let bundle: (typeof bundles)[number] | null = null
    let heading: string | null = null // a set menu heading waiting for its price line
    let marked = false // the heading came from a "Set menu:" line, so its price line can say anything
    let afterBlank = true
    // Photo text separates courses with blank lines; there, a line straight under a course is its description
    const spaced = /\n[ \t]*\n/.test(text)

    const closeBundle = () => {
        if (bundle && (bundle.lines.length > 0 || bundle.price)) {
            bundles.push({ name: bundle.name, price: bundle.price, description: bundle.description, lines: bundle.lines })
        }
        bundle = null
    }

    text.split(/\r?\n/).forEach((rawLine) => {
        const line = rawLine.trim()
        if (!line) {
            lastRow = null // a blank line ends a dish's description
            afterBlank = true
            return
        }
        const wasAfterBlank = afterBlank
        afterBlank = false

        const parts = line.split("\t").map((p) => p.trim())
        if (parts.length >= 2 && bundle) {
            // "Papadam<Tab>Knuspriges Linsenmehlbrot" in a set menu: the first column is the course
            const course = courseName(parts[0])
            if (course) bundle.lines.push(course)
            return
        }
        if (parts.length >= 2) {
            closeBundle()
            lastRow = { code: parts[0], name: parts[1], price: parts[2] ?? null, category: parts[3] || category }
            rows.push(lastRow)
            return
        }

        // "– Tender chicken in a creamy sauce" under a dish
        const described = line.match(DESCRIPTION_LINE)
        if (described && lastRow && !bundle) {
            lastRow.description = lastRow.description ? `${lastRow.description} ${described[1]}` : described[1]
            return
        }
        // "Set menu: Family Feast"
        const setMarker = line.match(SET_MARKER)
        if (setMarker && !PRICE_AT_END.test(line)) {
            closeBundle()
            heading = setMarker[1].trim()
            marked = true
            lastRow = null
            return
        }
        // "Starters:"
        const categoryLine = line.match(CATEGORY_LINE)
        if (categoryLine && !PRICE_AT_END.test(line)) {
            closeBundle()
            heading = null
            category = categoryLine[1].trim()
            lastRow = null
            return
        }

        const priced = line.match(PRICE_AT_END)
        const before = priced ? priced[1].trim() : ""

        // A set menu heading without a price: remember it until its price line comes
        if (!priced && SET_HEADING.test(line) && line.split(/\s+/).length <= 6 && !CODE_AT_START.test(line)) {
            closeBundle()
            heading = setMenuName(line)
            return
        }

        if (priced) {
            const persons = before.match(FOR_PERSONS)
            const coded = before.match(CODE_AT_START)
            // "Für 2 Personen 59,90" under a heading, or "Ganesha Menü I 59,90" on one line
            if (persons || (heading && !coded && (marked || before.split(/\s+/).length <= 4)) || (!coded && SET_HEADING.test(before))) {
                closeBundle()
                const name = heading ?? (persons ? "Set menu" : setMenuName(before))
                bundle = {
                    name,
                    price: priced[2],
                    description: persons ? `Für ${persons[2]} Personen` : marked ? before || null : null,
                    lines: [],
                    marked,
                }
                heading = null
                marked = false
                lastRow = null
                return
            }

            closeBundle()
            if (heading) { category = heading; heading = null; marked = false }
            const name = cleanDishName(coded ? coded[2] : before)
            if (name.replace(/[^\p{L}]/gu, "").length >= 2) {
                lastRow = { code: coded ? coded[1] : "", name, price: priced[2], category }
                rows.push(lastRow)
            }
            return
        }

        if (heading) { category = heading; heading = null; marked = false }

        if (bundle) {
            // "oder Kaffee oder Schnaps": the rest of the previous choice
            if (/^(oder|or)\s/.test(line) && bundle.lines.length > 0) {
                bundle.lines[bundle.lines.length - 1] += " " + line.replace(STRAY_MARKS, "").trim()
                return
            }
            // A new section in capitals ends the set menu
            if (isAllCapsHeading(line) && bundle.lines.length > 0) {
                closeBundle()
                category = line.replace(/[:\s]+$/, "")
                return
            }
            // A description carrying on from the line above
            if (bundle.marked) {
                // Text written by menuJsonToText: every line is a course, as it is
                bundle.lines.push(line)
                return
            }
            if (/^[\p{Ll}(‚,„-]/u.test(line) || (spaced && !wasAfterBlank && bundle.lines.length > 0)) return
            const course = courseName(line)
            if (course.replace(/[^\p{L}]/gu, "").length >= 2) bundle.lines.push(course)
            return
        }

        if (CODE_AT_START.test(line)) return // a dish line whose price couldn't be read

        const words = line.split(/\s+/).length
        if (words <= 3 && line.length <= 32) {
            category = line.replace(/[:\s]+$/, "")
            lastRow = null
        } else if (lastRow) {
            lastRow.description = lastRow.description ? `${lastRow.description} ${line}` : line
        }
    })
    closeBundle()
    return { items: rows, bundles }
}

const textPrice = (n: number) => n.toFixed(2).replace(".", ",")

/**
 * The other way round: menu JSON as menu text that menuTextToJson reads back into the same dishes
 * and set menus. Text has no room for sizes, diet labels, subcategories or photos;
 * `dropped` lists what was left out.
 */
export function menuJsonToText(menu: NormalizedMenu): { text: string; dropped: string[] } {
    const out: string[] = []
    const dropped = new Set<string>()
    const known = new Set(menu.categories.map((c) => c.id))
    const groups = [
        ...menu.categories.map((c) => ({ name: c.name, items: menu.items.filter((i) => i.categoryId === c.id) })),
        { name: "Other", items: menu.items.filter((i) => !known.has(i.categoryId)) },
    ].filter((g) => g.items.length > 0)

    for (const g of groups) {
        if (out.length > 0) out.push("")
        out.push(`${g.name.replace(/:+\s*$/, "")}:`)
        for (const item of g.items) {
            if (item.price === null) dropped.add("dishes without a price")
            if (item.options.length > 0) dropped.add("sizes")
            if (item.diet.veg || item.diet.vegan) dropped.add("diet labels")
            if (item.subCategory) dropped.add("subcategories")
            if (item.images.length > 0) dropped.add("photos")
            out.push(`${item.code}. ${item.name}${item.price === null ? "" : ` ${textPrice(item.price)}`}`)
            if (item.description) out.push(`– ${item.description.replace(/\s+/g, " ").trim()}`)
        }
    }
    for (const b of menu.bundles) {
        if (out.length > 0) out.push("")
        out.push(`Set menu: ${b.name}`)
        out.push(`${b.description ? `${b.description.replace(/\s+/g, " ").trim()} ` : ""}${textPrice(b.price)}`)
        out.push(...b.lines)
    }
    return { text: out.join("\n"), dropped: [...dropped] }
}

/** "3 dishes", "2 set menus", "5 dishes and 1 set menu" */
export function countLabel(dishes: number, setMenus: number) {
    const d = `${dishes} ${dishes === 1 ? "dish" : "dishes"}`
    const s = `${setMenus} ${setMenus === 1 ? "set menu" : "set menus"}`
    if (setMenus === 0) return d
    if (dishes === 0) return s
    return `${d} and ${s}`
}
