// Built-in AI import: sends a menu PDF or photos to Google Gemini (free tier) and
// returns menu JSON in ZestOrder's import shape. The admin reviews it before anything is saved.
import { ApiError, FinishReason, GoogleGenAI, type Part } from "@google/genai"
import * as z from "zod"
import { auth } from "@/auth"
import { AI_MENU_PROMPT } from "@/lib/menu-import"

export const runtime = "nodejs"
export const maxDuration = 300

// Free-tier models, best first. Each has its own free quota, so when one is
// busy, slow or used up for the day we try the next. (Tested Dec 2026: hydrogen ~8s,
// the flash-lite models ~3s; 3.8 flash often queues for minutes on the free tier.)
const MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"]
const MODEL_TIMEOUT_MS = 75_000

const MAX_FILES = 10
const MAX_TOTAL_BYTES = 18 * 1024 * 1024 // inline uploads must stay under ~20 MB per request
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]

const AiMenu = z.object({
    restaurant: z.string().nullable(),
    currency: z.string(),
    categories: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            type: z.enum(["FOOD", "DRINK"]),
        }),
    ),
    items: z.array(
        z.object({
            code: z.string(),
            name: z.string(),
            description: z.string().nullable(),
            categoryId: z.string(),
            subCategory: z.string().nullable(),
            price: z.number().nullable(),
            diet: z.object({ veg: z.boolean(), vegan: z.boolean() }),
            options: z.array(z.object({ label: z.string(), price: z.number() })),
        }),
    ),
    bundles: z.array(
        z.object({
            code: z.string(),
            name: z.string(),
            description: z.string().nullable(),
            price: z.number(),
            lines: z.array(z.string()),
        }),
    ),
})

// Gemini takes plain JSON Schema; drop the "$schema" marker zod adds
const MENU_JSON_SCHEMA: Record<string, unknown> = { ...z.toJSONSchema(AiMenu) }
delete MENU_JSON_SCHEMA.$schema

const INSTRUCTIONS = `Read the attached restaurant menu (PDF pages or photos) and convert it into ZestOrder's menu format.

Rules:
- Include every dish and drink you can read. Do not invent dishes or prices.
- Keep the menu's own dish numbers as "code". If a dish has no number, make a short unique code from its category (for example "ST1", "ST2").
- Every "categoryId" must match an "id" in "categories". Use short lowercase ids. Use type "DRINK" for drink categories.
- Prices are plain numbers (14.5). If a dish comes in sizes or variants with their own prices (0,3 l / 0,5 l, small / large, chicken / lamb), put each in "options" and set "price" to the smallest. If no price is printed, use null.
- "description" is the dish's own description text from the menu, or null.
- Set "veg" or "vegan" to true only when the menu marks the dish that way (a symbol, a legend, or a vegetarian section).
- A set menu or combo with one price for several courses goes in "bundles": put each course or included dish in "lines" (for example "2x Samosa"). Leave "items" for dishes ordered on their own.
- "currency" is the ISO code (EUR, INR, USD…). "restaurant" is the restaurant's name if it is shown, otherwise null.
- If a photo is cut off or blurry, include what you can read clearly and skip the rest.`

const SETUP_MESSAGE =
    "AI reading isn't set up yet. Get a free key at aistudio.google.com/apikey, add GEMINI_API_KEY to the .env file and restart the app."

function fail(error: string, status: number) {
    return Response.json({ error }, { status })
}

export async function POST(req: Request) {
    const session = await auth()
    if (!session?.user?.id) return fail("Please sign in again.", 401)

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) return fail(SETUP_MESSAGE, 503)

    let files: File[]
    try {
        const form = await req.formData()
        files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0)
    } catch {
        return fail("The upload didn't come through. Try again.", 400)
    }

    if (files.length === 0) return fail("Choose a menu PDF or at least one photo.", 400)
    if (files.length > MAX_FILES) return fail(`Up to ${MAX_FILES} files at a time.`, 400)
    if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL_BYTES) {
        return fail("These files are over 18 MB together. Upload fewer pages at a time.", 413)
    }

    const parts: Part[] = []
    for (const file of files) {
        const ext = file.name.toLowerCase().split(".").pop() ?? ""
        const type = file.type || ({ pdf: "application/pdf", heic: "image/heic", heif: "image/heif" } as Record<string, string>)[ext] || ""
        if (!FILE_TYPES.includes(type)) {
            return fail(`"${file.name}" isn't a PDF or a JPG, PNG, WebP or HEIC photo.`, 415)
        }
        parts.push({ inlineData: { mimeType: type, data: Buffer.from(await file.arrayBuffer()).toString("base64") } })
    }
    parts.push({ text: INSTRUCTIONS })

    const ai = new GoogleGenAI({ apiKey })
    let lastError: unknown = null
    let strictSchema = true

    // Each failure, to decide whether one more round is worth it
    const failures: unknown[] = []
    const busy = (e: unknown) => e instanceof ApiError && (e.status === 503 || e.status === 500)

    for (let round = 0; round < 2; round++) {
        if (round === 1) {
            // Every model answered "high demand". Those spikes often pass within seconds, so try
            // the two fastest models once more. Not after timeouts: those already took long.
            if (failures.length === 0 || !failures.every(busy)) break
            console.warn("menu-ai: every model is busy, trying again in 3s")
            await new Promise((resolve) => setTimeout(resolve, 3000))
        }
        const models = round === 0 ? MODELS : MODELS.slice(0, 2)

        for (let i = 0; i < models.length; i++) {
            const model = models[i]
            try {
                const response = await ai.models.generateContent({
                    model,
                    contents: [{ role: "user", parts }],
                    config: {
                        responseMimeType: "application/json",
                        // The prompt spells out the shape too, so plain JSON mode still works if the schema is refused
                        ...(strictSchema ? { responseJsonSchema: MENU_JSON_SCHEMA } : { systemInstruction: AI_MENU_PROMPT }),
                        maxOutputTokens: 65536,
                        abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
                    },
                })

                const finish = response.candidates?.[0]?.finishReason
                if (finish === FinishReason.MAX_TOKENS) {
                    return fail("This menu is too long to read in one go. Upload it in parts (a few pages at a time).", 422)
                }
                const text = response.text
                if (!text) {
                    const blocked = finish && finish !== FinishReason.STOP
                    return fail(blocked ? "The AI declined to read these files." : "The AI sent back an empty answer. Try again.", 422)
                }

                let json: unknown
                try {
                    json = JSON.parse(text)
                } catch {
                    lastError = new Error(`${model} returned invalid JSON`)
                    failures.push(lastError)
                    continue
                }
                const parsed = AiMenu.safeParse(json)
                // Even if a field is off, send it on: the import dialog's check repairs and explains it.
                return Response.json({ menu: parsed.success ? parsed.data : json, model, usage: response.usageMetadata })
            } catch (err) {
                lastError = err
                failures.push(err)
                // Too slow (free-tier queue): move on to the next model
                if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError" || /aborted/i.test(err.message))) {
                    console.warn(`menu-ai: ${model} took over ${MODEL_TIMEOUT_MS / 1000}s, trying the next model`)
                    continue
                }
                // A 400 about the schema: retry the same model in plain JSON mode
                if (err instanceof ApiError && err.status === 400 && strictSchema && /schema/i.test(err.message)) {
                    console.warn("menu-ai: schema refused, retrying without it:", err.message)
                    strictSchema = false
                    i--
                    continue
                }
                // 429 = this model's free quota is used up, 503/500 = overloaded, 404 = model retired: try the next one
                if (err instanceof ApiError && [404, 429, 500, 503].includes(err.status)) continue
                break
            }
        }
    }

    if (lastError instanceof ApiError) {
        console.error("menu-ai:", lastError.status, lastError.message)
        if (lastError.status === 400 && /api key/i.test(lastError.message)) return fail(SETUP_MESSAGE, 503)
        if (lastError.status === 401 || lastError.status === 403) return fail(SETUP_MESSAGE, 503)
        if (lastError.status === 429) {
            return fail("Today's free AI reading limit is used up. Try again tomorrow, or use your own AI assistant below.", 429)
        }
        if (lastError.status === 413 || /too large|exceeds/i.test(lastError.message)) {
            return fail("These files are too large for the AI. Upload fewer pages at a time.", 413)
        }
        if (lastError.status >= 500) return fail("The AI service is busy right now. Wait a minute and try again.", 503)
        return fail(`The AI returned an error (${lastError.status}). Try again.`, 502)
    }
    console.error("menu-ai:", lastError)
    if (lastError instanceof Error && /aborted|timeout/i.test(lastError.name + lastError.message)) {
        return fail("The free AI service is very busy right now. Try again in a few minutes.", 503)
    }
    const offline = lastError instanceof Error && /fetch failed|ENOTFOUND|ECONN/i.test(lastError.message)
    return fail(offline ? "Couldn't connect to the AI service. Check the internet connection." : "Reading the menu failed. Try again.", 502)
}
