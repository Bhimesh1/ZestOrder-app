import Link from "next/link"
import { notFound } from "next/navigation"
import { ExternalLink } from "lucide-react"
import { auth } from "@/auth"
import prisma from "@/lib/prisma"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { AdminShell } from "@/components/admin/admin-shell"
import { SettingsTab } from "@/components/admin/settings-tab"
import { MenuTab } from "@/components/admin/menu-tab"
import { OrdersTab } from "@/components/admin/orders-tab"
import { CopyLinkButton } from "@/components/admin/copy-link-button"
import { StatusPill, type EventStatusValue } from "@/components/admin/status-pill"

const tabClass =
    "h-auto flex-none rounded-none px-0 pb-3 text-sm font-medium text-muted-foreground hover:text-ink data-[state=active]:text-ink data-[state=active]:shadow-none after:!bottom-[-1px] after:!h-[2px] after:bg-ink"

export default async function EventAdminPage({ params }: { params: Promise<{ slug: string }> }) {
    const session = await auth()
    const { slug } = await params

    const event = await prisma.event.findUnique({
        where: { slug },
        include: {
            menuItems: {
                orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
            },
            categories: {
                orderBy: { sort: "asc" },
                include: { items: true },
            },
            bundles: {
                include: { lines: true },
            },
            guestOrders: {
                include: {
                    items: {
                        include: {
                            menuItem: true,
                            bundle: true,
                        },
                    },
                },
                orderBy: { createdAt: "desc" },
            },
        },
    })

    if (!event || event.userId !== session?.user?.id) {
        notFound()
    }

    return (
        <AdminShell activeSlug={event.slug}>
            <div className="text-[13px] text-muted-foreground">
                <Link href="/admin" className="hover:text-ink">Events</Link> / {event.title}
            </div>
            <div className="mt-2.5 flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                        <h1 className="text-[30px] font-medium tracking-[-0.03em]">{event.title}</h1>
                        <StatusPill status={event.status as EventStatusValue} />
                    </div>
                    <p className="mt-1.5 text-[15px] text-muted-foreground">{event.restaurantName || "No restaurant set"}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <CopyLinkButton slug={event.slug} />
                    <Button asChild variant="outline">
                        <Link href={`/e/${event.slug}`} target="_blank">
                            <ExternalLink strokeWidth={1.6} />
                            Live menu
                        </Link>
                    </Button>
                </div>
            </div>

            <Tabs defaultValue="orders" className="mt-7 gap-0">
                <TabsList variant="line" className="h-auto w-full justify-start gap-7 rounded-none border-b border-[#eaeae8] p-0">
                    <TabsTrigger value="orders" className={tabClass}>
                        Orders <span className="font-normal text-label">{event.guestOrders.length}</span>
                    </TabsTrigger>
                    <TabsTrigger value="menu" className={tabClass}>
                        Menu <span className="font-normal text-label">{event.menuItems.length + event.bundles.length}</span>
                    </TabsTrigger>
                    <TabsTrigger value="settings" className={tabClass}>
                        Settings
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="orders" className="mt-7 outline-none">
                    <OrdersTab event={event} orders={event.guestOrders} />
                </TabsContent>
                <TabsContent value="menu" className="mt-6 outline-none">
                    <MenuTab eventId={event.id} initialItems={event.menuItems} initialBundles={event.bundles} initialMenuJson={event.menuJson} />
                </TabsContent>
                <TabsContent value="settings" className="mt-2 outline-none">
                    <SettingsTab event={event} />
                </TabsContent>
            </Tabs>
        </AdminShell>
    )
}
