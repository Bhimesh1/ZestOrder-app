// Browser side of the built-in AI import: shrink photos, upload, return menu JSON.

const MAX_SIDE = 2000
const DIRECT_TYPES = ["image/jpeg", "image/png", "image/webp"]
const isHeic = (f: File) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)

/** Phone photos are often 4000px and 5+ MB; the AI reads menus fine at 2000px. */
async function shrinkPhoto(file: File): Promise<File> {
    if (file.size < 1.5 * 1024 * 1024 && DIRECT_TYPES.includes(file.type)) {
        const bitmap = await createImageBitmap(file).catch(() => null)
        if (bitmap && Math.max(bitmap.width, bitmap.height) <= MAX_SIDE) {
            bitmap.close()
            return file
        }
        bitmap?.close()
    }

    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas not available")
    ctx.fillStyle = "#fff" // transparent PNGs would turn black as JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85))
    if (!blob) throw new Error("Couldn't compress the photo")
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" })
}

export async function readMenuWithAi(
    files: File[],
    onProgress: (message: string) => void,
): Promise<{ ok: true; json: string } | { ok: false; error: string; fallback: boolean }> {
    const form = new FormData()
    for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name)
        if (!isPdf && files.length > 1) onProgress(`Preparing photo ${i + 1} of ${files.length}…`)
        // Browsers can't decode HEIC to shrink it, but the AI reads it as is
        form.append("files", isPdf || isHeic(file) ? file : await shrinkPhoto(file))
    }

    const started = Date.now()
    const what = files.length === 1 ? "the menu" : `${files.length} files`
    onProgress(`The AI is reading ${what}… this can take a minute`)
    const timer = setInterval(() => {
        const s = Math.round((Date.now() - started) / 1000)
        onProgress(`The AI is reading ${what}… ${s}s`)
    }, 1000)

    try {
        const res = await fetch("/api/menu-ai", { method: "POST", body: form })
        const body = await res.json().catch(() => null)
        if (!res.ok || !body?.menu) {
            // Busy, out of free quota, not set up or unreachable: worth reading the files on the device instead.
            // Not for sign-in, file type or size problems, which reading on the device wouldn't fix.
            const fallback = res.status === 429 || res.status >= 500 || (res.ok && !body?.menu)
            return { ok: false, error: body?.error ?? `Reading the menu failed (${res.status}). Try again.`, fallback }
        }
        return { ok: true, json: JSON.stringify(body.menu, null, 2) }
    } catch {
        return { ok: false, error: "Couldn't reach ZestOrder's server. Check the connection and try again.", fallback: false }
    } finally {
        clearInterval(timer)
    }
}
