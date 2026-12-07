"use client"

import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { X } from "lucide-react"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { cn, SPICE_LEVELS } from "@/lib/utils"
import { PDFDownloadButton } from "./pdf-download-button"

export interface TotalItem {
    code: string
    name: string
    optionLabel?: string | null
    kind: string
    qty: number
    notes: { guest: string; note?: string | null; spice: number; scale: "GERMAN" | "INDIAN" }[]
}

const SCALE_LABEL = { GERMAN: "German", INDIAN: "Indian" } as const

export function spiceLabel(scale: "GERMAN" | "INDIAN" | string, level: number) {
    const key = (scale === "INDIAN" ? "INDIAN" : "GERMAN") as keyof typeof SPICE_LEVELS
    return `${SCALE_LABEL[key]} · ${SPICE_LEVELS[key][level] ?? level}`
}

export function SpiceTag({ scale, level, className }: { scale: string; level: number; className?: string }) {
    return (
        <span className={cn("inline-flex items-center rounded-full bg-spice-bg px-2 py-0.5 text-xs text-spice", className)}>
            {spiceLabel(scale, level)}
        </span>
    )
}

function summaryText(event: any, totals: TotalItem[], orders: any[]) {
    const dishes = totals.reduce((s, t) => s + t.qty, 0)
    const lines = [
        `${event.title}${event.restaurantName ? ` — ${event.restaurantName}` : ""}`,
        `${orders.length} ${orders.length === 1 ? "guest" : "guests"}, ${dishes} ${dishes === 1 ? "dish" : "dishes"}`,
        "",
        ...totals.map((t) => `${t.code}  ${t.name}${t.optionLabel ? ` (${t.optionLabel})` : ""}  × ${t.qty}`),
    ]
    const prefs = totals.filter((t) => t.notes.length > 0)
    if (prefs.length) {
        lines.push("", "Preferences")
        prefs.forEach((t) =>
            t.notes.forEach((n) => {
                const parts = [n.spice > 0 ? spiceLabel(n.scale, n.spice) : null, n.note ? `"${n.note}"` : null].filter(Boolean)
                lines.push(`- ${t.name} (${t.code}), ${n.guest}: ${parts.join(", ")}`)
            })
        )
    }
    const orderNotes = orders.filter((o) => o.notes)
    if (orderNotes.length) {
        lines.push("", "Order notes")
        orderNotes.forEach((o) => lines.push(`- ${o.guestName}: "${o.notes}"`))
    }
    return lines.join("\n")
}

export function KitchenSummaryDialog({ event, totals, orders }: { event: any; totals: TotalItem[]; orders: any[] }) {
    const dishes = totals.reduce((s, t) => s + t.qty, 0)
    const withPrefs = totals.filter((t) => t.notes.length > 0)
    const orderNotes = orders.filter((o) => o.notes)

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(summaryText(event, totals, orders))
            toast.success("Summary copied")
        } catch {
            toast.error("Couldn’t copy the summary")
        }
    }

    return (
        <Dialog>
            <DialogTrigger asChild>
                <Button variant="secondary" disabled={orders.length === 0}>Kitchen summary</Button>
            </DialogTrigger>
            <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[920px]" showCloseButton={false}>
                <DialogHeader className="flex flex-row flex-wrap items-start justify-between gap-4 border-b border-[#eeeeec] px-8 pt-7 pb-6 text-left">
                    <div>
                        <DialogTitle className="text-2xl">Kitchen summary</DialogTitle>
                        <DialogDescription className="mt-1.5 text-sm">
                            {event.title}{event.restaurantName ? ` · ${event.restaurantName}` : ""} · {orders.length} {orders.length === 1 ? "guest" : "guests"}, {dishes} {dishes === 1 ? "dish" : "dishes"}
                        </DialogDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" onClick={copy}>Copy as text</Button>
                        <PDFDownloadButton event={event} totals={totals} orders={orders} />
                        <DialogClose asChild>
                            <Button variant="secondary" size="icon" aria-label="Close"><X strokeWidth={1.8} /></Button>
                        </DialogClose>
                    </div>
                </DialogHeader>

                <div className="flex min-h-0 flex-1 flex-wrap overflow-y-auto">
                    <div className="min-w-0 flex-[3_1_420px] px-8 pt-5 pb-8 text-sm">
                        <div className="grid grid-cols-[64px_minmax(0,1fr)_64px] gap-3 border-b border-[#eaeae8] py-2.5 text-xs font-medium text-label">
                            <span>Code</span><span>Dish</span><span className="text-right">Qty</span>
                        </div>
                        {totals.map((t, i) => (
                            <div key={i} className="grid grid-cols-[64px_minmax(0,1fr)_64px] items-center gap-3 border-b border-hair py-3.5">
                                <span className="text-label">{t.code}</span>
                                <span className="font-medium">
                                    {t.name}
                                    {t.optionLabel && <span className="font-normal text-muted-foreground"> · {t.optionLabel}</span>}
                                </span>
                                <span className="text-right text-lg font-medium">{t.qty}</span>
                            </div>
                        ))}
                        <div className="grid grid-cols-[64px_minmax(0,1fr)_64px] items-center gap-3 py-3.5 font-medium">
                            <span /><span>Total dishes</span><span className="text-right text-lg">{dishes}</span>
                        </div>
                    </div>

                    <div className="min-w-0 flex-[2_1_300px] border-l border-[#eeeeec] bg-sidebar px-8 pt-6 pb-8 text-sm">
                        <h3 className="text-[15px] font-semibold">Preferences &amp; notes</h3>
                        <p className="mt-1 text-[13px] text-muted-foreground">Spice levels and requests, grouped by dish.</p>
                        <div className="mt-4 flex flex-col gap-3">
                            {withPrefs.length === 0 && orderNotes.length === 0 && (
                                <p className="text-muted-foreground">No special requests.</p>
                            )}
                            {withPrefs.map((t, i) => (
                                <div key={i} className="rounded-[14px] border border-[#eeeeec] bg-white px-4 py-3.5">
                                    <div className="flex justify-between gap-3 font-medium">
                                        <span>{t.name}</span><span className="font-normal text-label">{t.code}</span>
                                    </div>
                                    {t.notes.map((n, j) => (
                                        <div key={j} className="mt-2.5 text-[13px]">
                                            <div className="flex items-center justify-between gap-3">
                                                <span className="text-[#555]">{n.guest}</span>
                                                {n.spice > 0 && <SpiceTag scale={n.scale} level={n.spice} />}
                                            </div>
                                            {n.note && <p className="mt-1 text-muted-foreground">“{n.note}”</p>}
                                        </div>
                                    ))}
                                </div>
                            ))}
                            {orderNotes.length > 0 && (
                                <div className="rounded-[14px] border border-[#eeeeec] bg-white px-4 py-3.5">
                                    <div className="font-medium">Order notes</div>
                                    {orderNotes.map((o: any) => (
                                        <div key={o.id} className="mt-2.5 text-[13px]">
                                            <span className="text-[#555]">{o.guestName}</span>
                                            <p className="mt-1 text-muted-foreground">“{o.notes}”</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}
