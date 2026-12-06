import Link from "next/link"
import { CalendarDays } from "lucide-react"
import { auth } from "@/auth"
import prisma from "@/lib/prisma"
import { cn } from "@/lib/utils"
import { ZestLogo } from "@/components/brand/zest-mark"
import { StatusDot, type EventStatusValue } from "@/components/admin/status-pill"

export async function AdminShell({ activeSlug, children }: { activeSlug?: string; children: React.ReactNode }) {
    const session = await auth()
    const email = session?.user?.email ?? ""
    const recent = session?.user?.id
        ? await prisma.event.findMany({
            where: { userId: session.user.id },
            orderBy: { updatedAt: "desc" },
            take: 8,
            select: { slug: true, title: true, status: true },
        })
        : []

    return (
        <div className="min-h-screen bg-background lg:flex">
            {/* Sidebar (desktop) */}
            <aside className="hidden lg:flex w-[248px] shrink-0 flex-col gap-1 border-r border-sidebar-border bg-sidebar px-3.5 py-5 sticky top-0 h-screen">
                <ZestLogo href="/admin" className="px-2 pt-1 pb-5" />
                <Link
                    href="/admin"
                    className={cn(
                        "flex h-10 items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-medium hover:bg-sidebar-accent",
                        !activeSlug && "bg-sidebar-accent"
                    )}
                >
                    <CalendarDays className="size-4" strokeWidth={1.6} />
                    Events
                </Link>

                {recent.length > 0 && (
                    <>
                        <div className="px-2.5 pt-5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.05em] text-label">Recent</div>
                        <nav aria-label="Recent events" className="flex flex-col gap-0.5 overflow-y-auto">
                            {recent.map((e) => (
                                <Link
                                    key={e.slug}
                                    href={`/admin/e/${e.slug}`}
                                    aria-current={e.slug === activeSlug ? "page" : undefined}
                                    className={cn(
                                        "flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-sm hover:bg-sidebar-accent",
                                        e.slug === activeSlug && "bg-sidebar-accent font-medium"
                                    )}
                                >
                                    <StatusDot status={e.status as EventStatusValue} />
                                    <span className="truncate">{e.title}</span>
                                </Link>
                            ))}
                        </nav>
                    </>
                )}

                <div className="flex-1" />
                <div className="flex items-center gap-2.5 border-t border-sidebar-border px-2.5 pt-3">
                    <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-[#e9e9e7] text-xs font-semibold uppercase">
                        {email.charAt(0) || "?"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-[#555]">{email}</span>
                    <Link href="/api/auth/signout" className="text-[13px] text-muted-foreground hover:text-ink">Log out</Link>
                </div>
            </aside>

            {/* Top bar (mobile / tablet) */}
            <header className="lg:hidden sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-sidebar-border bg-background/90 px-4 backdrop-blur">
                <ZestLogo href="/admin" />
                <div className="flex items-center gap-1 text-sm font-medium">
                    <Link href="/admin" className="rounded-full px-3 py-2 hover:bg-secondary">Events</Link>
                    <Link href="/api/auth/signout" className="rounded-full px-3 py-2 text-muted-foreground hover:bg-secondary">Log out</Link>
                </div>
            </header>

            <main className="min-w-0 flex-1 px-4 py-8 sm:px-8 lg:px-12 lg:py-10">
                <div className="mx-auto max-w-[1040px] lg:mx-0">{children}</div>
            </main>
        </div>
    )
}
