"use client"

import { Link2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

export function guestUrl(slug: string) {
    if (typeof window === "undefined") return `/e/${slug}`
    return `${window.location.origin}/e/${slug}`
}

export function CopyLinkButton({ slug, label = "Copy guest link" }: { slug: string; label?: string }) {
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(guestUrl(slug))
            toast.success("Guest link copied")
        } catch {
            toast.error("Couldn’t copy. Select the link and copy it manually.")
        }
    }

    return (
        <Button type="button" variant="outline" onClick={copy}>
            <Link2 strokeWidth={1.6} />
            {label}
        </Button>
    )
}
