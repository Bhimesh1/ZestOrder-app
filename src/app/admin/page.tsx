import Link from "next/link"
import { format } from "date-fns"
import { auth } from "@/auth"
import prisma from "@/lib/prisma"
import { cn } from "@/lib/utils"
import { AdminShell } from "@/components/admin/admin-shell"
import { CreateEventButton } from "@/components/admin/create-event-button"
import { StatusPill, STATUS_LABEL, type EventStatusValue } from "@/components/admin/status-pill"

const FILTERS: { key: "ALL" | EventStatusValue; label: string }[] = [
    { key: "ALL", label: "All" },
    { key: "PUBLISHED", label: STATUS_LABEL.PUBLISHED },
    { key: "DRAFT", label: STATUS_LABEL.DRAFT },
    { key: "LOCKED", label: STATUS_LABEL.LOCKED },
]

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
    const session = await auth()
    const { status } = await searchParams
    const active = (FILTERS.find((f) => f.key === status)?.key ?? "ALL") as "ALL" | EventStatusValue

    const events = await prisma.event.findMany({
        where: { userId: session?.user?.id },
        orderBy: { createdAt: "desc" },
        include: {
            _count: { select: { menuItems: true, guestOrders: true } },
        },
    })

    const counts = {
        ALL: events.length,
        PUBLISHED: events.filter((e) => e.status === "PUBLISHED").length,
        DRAFT: events.filter((e) => e.status === "DRAFT").length,
        LOCKED: events.filter((e) => e.status === "LOCKED").length,
    }
    const visible = active === "ALL" ? events : events.filter((e) => e.status === active)

    return (
        <AdminShell>
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-[32px] font-medium tracking-[-0.03em]">Events</h1>
                    <p className="mt-1.5 text-[15px] text-muted-foreground">Each event has its own menu, guest link and orders.</p>
                </div>
                <CreateEventButton />
            </div>

            {events.length === 0 ? (
                <div className="mt-10 flex flex-wrap items-center justify-between gap-6 rounded-[20px] bg-panel px-8 py-7">
                    <div className="max-w-[520px]">
                        <h2 className="text-[15px] font-medium">No events yet</h2>
                        <p className="mt-1.5 leading-relaxed text-muted-foreground">Create your first event to start collecting orders. You can add the menu and share the link afterwards.</p>
                    </div>
                    <CreateEventButton />
                </div>
            ) : (
                <>
                    <nav aria-label="Filter by status" className="mt-8 flex flex-wrap gap-1.5">
                        {FILTERS.map((f) => (
                            <Link
                                key={f.key}
                                href={f.key === "ALL" ? "/admin" : `/admin?status=${f.key}`}
                                aria-current={active === f.key ? "page" : undefined}
                                className={cn(
                                    "inline-flex h-9 items-center rounded-full px-3.5 text-[13px] font-medium",
                                    active === f.key ? "bg-ink text-white" : "border border-line bg-white hover:bg-[#f7f7f5]"
                                )}
                            >
                                {f.label} · {counts[f.key]}
                            </Link>
                        ))}
                    </nav>

                    <div className="mt-5 overflow-x-auto border-t border-[#eaeae8]">
                        <div className="min-w-[640px]">
                            <div className="grid grid-cols-[minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1fr)_110px] gap-4 px-2 py-3 text-xs font-medium text-label">
                                <span>Event</span><span>Status</span><span>Menu</span><span>Orders</span><span className="text-right">Created</span>
                            </div>
                            {visible.length === 0 && (
                                <p className="border-t border-hair px-2 py-8 text-muted-foreground">No {STATUS_LABEL[active as EventStatusValue]?.toLowerCase()} events.</p>
                            )}
                            {visible.map((event) => (
                                <Link
                                    key={event.id}
                                    href={`/admin/e/${event.slug}`}
                                    className="grid grid-cols-[minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1fr)_110px] items-center gap-4 rounded-lg border-t border-hair px-2 py-[18px] text-sm transition-colors hover:bg-[#fafaf9]"
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate text-[15px] font-medium">{event.title}</span>
                                        <span className="mt-0.5 block truncate text-muted-foreground">{event.restaurantName || "No restaurant yet"}</span>
                                    </span>
                                    <span><StatusPill status={event.status as EventStatusValue} /></span>
                                    <span className="text-[#555]">{event._count.menuItems} items</span>
                                    <span className="text-[#555]">{event._count.guestOrders === 0 ? "—" : `${event._count.guestOrders} ${event._count.guestOrders === 1 ? "guest" : "guests"}`}</span>
                                    <span className="text-right text-muted-foreground">{format(event.createdAt, "MMM d, yyyy")}</span>
                                </Link>
                            ))}
                        </div>
                    </div>
                </>
            )}
        </AdminShell>
    )
}
