// Reads the text from photos of a menu, in the browser.
// Photos never leave the device: tesseract.js runs OCR locally and only
// downloads its engine and the German/English language data (cached after first use).

const UNSUPPORTED = /heic|heif/i

export function unsupportedPhoto(file: File) {
    return UNSUPPORTED.test(file.type) || /\.(heic|heif)$/i.test(file.name)
}

export async function readMenuPhotos(files: File[], onProgress: (message: string) => void): Promise<string> {
    const { createWorker } = await import("tesseract.js")
    let current = 0

    onProgress("Getting the text reader ready…")
    const worker = await createWorker(["deu", "eng"], 1, {
        logger: (m) => {
            if (m.status === "recognizing text") {
                const of = files.length > 1 ? ` ${current + 1} of ${files.length}` : ""
                onProgress(`Reading photo${of}… ${Math.round(m.progress * 100)}%`)
            }
        },
    })

    try {
        const pages: string[] = []
        for (let i = 0; i < files.length; i++) {
            current = i
            const { data } = await worker.recognize(files[i])
            pages.push(data.text.trim())
        }
        return pages.filter(Boolean).join("\n\n")
    } finally {
        await worker.terminate()
    }
}
