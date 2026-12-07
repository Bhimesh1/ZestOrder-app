"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { Search, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { deleteGuestOrder } from "@/app/actions/orders"
import { PDFDownloadButton } from "./pdf-download-button"
import { KitchenSummaryDialog, SpiceTag, type TotalItem } from "./kitchen-summary"

const REFRESH_MS = 30_000

export function OrdersTab({ event, orders }: { event: any, orders: any[] }) {
    const router = useRouter()
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [query, setQuery] = useState("")

    // Keep the list fresh while the host has the page open
    useEffect(() => {
        const id = window.setInterval(() => {
            if (document.visibilityState === "visible") router.refresh()
        }, REFRESH_MS)
        return () => window.clearInterval(id)
    }, [router])

    const handleDelete = async (id: string, guestName: string) => {
        if (!confirm(`Delete ${guestName}’s order? This can’t be undone.`)) return

        setDeletingId(id)
        try {
            await deleteGuestOrder(id, event.slug)
            toast.success(`Deleted ${guestName}’s order`)
        } catch (error) {
            toast.error("Couldn’t delete the order")
        } finally {
            setDeletingId(null)
        }
    }

    // Helper to get the most accurate price for an item
    const getPrice = (item: any) => {
        if (item.priceSnapshot && item.priceSnapshot > 0) return item.priceSnapshot
        if (item.optionPrice && item.optionPrice > 0) return item.optionPrice
        return item.menuItem?.price || item.bundle?.price || 0
    }

    // Calculate totals by menu item and option
    const sortedTotals = useMemo(() => {
        const itemTotals = orders.reduce((acc: Record<string, TotalItem>, order: any) => {
            order.items.forEach((item: any) => {
                const key = `${item.codeSnapshot} -${item.optionLabel || 'base'}`
                const existing = acc[key]
                const note = (item.note || item.spiceLevel > 0) ? {
                    guest: order.guestName,
                    note: item.note,
                    spice: item.spiceLevel,
                    scale: item.spiceScale as "GERMAN" | "INDIAN"
                } : null

                if (existing) {
                    existing.qty += item.qty
                    if (note) existing.notes.push(note)
                } else {
                    acc[key] = {
                        code: item.codeSnapshot,
                        name: item.nameSnapshot,
                        optionLabel: item.optionLabel,
                        kind: item.kind,
                        qty: item.qty,
                        notes: note ? [note] : []
                    }
                }
            })
            return acc
        }, {} as Record<string, TotalItem>)

        return Object.values(itemTotals).sort((a: TotalItem, b: TotalItem) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    }, [orders])

    const orderTotal = (order: any) => order.items.reduce((s: number, item: any) => s + (getPrice(item) * item.qty), 0)
    const grandTotal = orders.reduce((sum: number, order: any) => sum + orderTotal(order), 0)
    const itemCount = orders.reduce((sum: number, order: any) => sum + order.items.reduce((s: number, i: any) => s + i.qty, 0), 0)
    const lastOrder = orders.length > 0
        ? orders.reduce((latest: Date, o: any) => {
            const t = new Date(o.updatedAt ?? o.createdAt)
            return t > latest ? t : latest
        }, new Date(0))
        : null

    const q = query.trim().toLowerCase()
    const visibleOrders = q
        ? orders.filter((o: any) =>
            o.guestName.toLowerCase().includes(q) ||
            o.items.some((i: any) => i.nameSnapshot.toLowerCase().includes(q) || String(i.codeSnapshot).toLowerCase().includes(q)))
        : orders

    const stats = [
        { label: "Guests", value: String(orders.length) },
        { label: "Items", value: String(itemCount) },
        { label: "Total", value: `${grandTotal.toFixed(2)} €` },
        { label: "Last order", value: lastOrder ? format(lastOrder, "h:mm a") : "—" },
    ]

    return (
        <div>
            <div className="flex flex-wrap items-center justify-between gap-6">
                <dl className="flex flex-wrap gap-x-12 gap-y-4">
                    {stats.map((s) => (
                        <div key={s.label}>
                            <dt className="text-xs text-label">{s.label}</dt>
                            <dd className="mt-1 text-[26px] font-medium tracking-[-0.02em]">{s.value}</dd>
                        </div>
                    ))}
                </dl>
                <div className="flex flex-wrap gap-2">
                    <KitchenSummaryDialog event={event} totals={sortedTotals} orders={orders} />
                    <PDFDownloadButton event={event} totals={sortedTotals} orders={orders} />
                </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
                <label className="flex h-10 w-full max-w-[320px] items-center gap-2 rounded-[10px] bg-panel px-3">
                    <Search className="size-[15px] text-label" strokeWidth={1.8} aria-hidden="true" />
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search guests or dishes"
                        aria-label="Search orders"
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-label"
                    />
                </label>
                <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    <span className="size-[7px] rounded-full bg-zest" aria-hidden="true" />
                    Refreshes every 30 seconds
                </span>
            </div>

            <div className="mt-3 overflow-x-auto">
                <div className="min-w-[680px]">
                    <div className="grid grid-cols-[180px_minmax(0,1fr)_110px_48px] gap-4 border-b border-[#eaeae8] px-2 py-2.5 text-xs font-medium text-label">
                        <span>Guest</span><span>Order</span><span className="text-right">Total</span><span />
                    </div>

                    {orders.length === 0 ? (
                        <div className="px-2 py-14 text-center">
                            <p className="text-[15px] font-medium">No orders yet</p>
                            <p className="mt-1 text-muted-foreground">Share the guest link and orders will appear here.</p>
                        </div>
                    ) : visibleOrders.length === 0 ? (
                        <p className="px-2 py-10 text-muted-foreground">Nothing matches “{query}”.</p>
                    ) : (
                        visibleOrders.map((order: any) => (
                            <div key={order.id} className="group grid grid-cols-[180px_minmax(0,1fr)_110px_48px] items-start gap-4 border-b border-hair px-2 py-[18px] text-sm">
                                <div className="min-w-0">
                                    <div className="truncate text-[15px] font-medium">{order.guestName}</div>
                                    <div className="mt-0.5 text-[13px] text-label">{format(new Date(order.createdAt), "h:mm a")}</div>
                                </div>
                                <div className="flex min-w-0 flex-col gap-1.5 leading-snug">
                                    {order.items.map((item: any, idx: number) => (
                                        <div key={idx}>
                                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                                                <span className="text-label">{item.qty} ×</span>
                                                <span>{item.nameSnapshot}</span>
                                                <span className="text-label">· {item.codeSnapshot}</span>
                                                {item.optionLabel && <span className="text-muted-foreground">({item.optionLabel})</span>}
                                                {item.spiceLevel > 0 && <SpiceTag scale={item.spiceScale} level={item.spiceLevel} className="ml-1" />}
                                            </div>
                                            {item.note && <p className="mt-0.5 pl-6 text-[13px] text-muted-foreground">“{item.note}”</p>}
                                        </div>
                                    ))}
                                    {order.notes && (
                                        <p className="mt-1 max-w-[380px] rounded-lg bg-panel px-2.5 py-2 text-[13px] text-muted-foreground">
                                            Order note: “{order.notes}”
                                        </p>
                                    )}
                                </div>
                                <div className="text-right font-medium">{orderTotal(order).toFixed(2)} €</div>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDelete(order.id, order.guestName)}
                                    disabled={deletingId === order.id}
                                    aria-label={`Delete ${order.guestName}’s order`}
                                    className="-mt-2.5 size-10 rounded-[10px] text-quiet hover:bg-[#fbf1ef] hover:text-danger"
                                >
                                    <Trash2 className="size-4" strokeWidth={1.6} />
                                </Button>
                            </div>
                        ))
                    )}

                    {orders.length > 0 && !q && (
                        <div className="grid grid-cols-[180px_minmax(0,1fr)_110px_48px] gap-4 px-2 py-4 text-sm font-medium">
                            <span>{orders.length} {orders.length === 1 ? "guest" : "guests"}</span>
                            <span className="font-normal text-muted-foreground">{itemCount} {itemCount === 1 ? "item" : "items"}</span>
                            <span className="text-right">{grandTotal.toFixed(2)} €</span>
                            <span />
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
