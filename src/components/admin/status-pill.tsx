import { Lock } from "lucide-react"
import { cn } from "@/lib/utils"

export type EventStatusValue = "DRAFT" | "PUBLISHED" | "LOCKED"

export const STATUS_LABEL: Record<EventStatusValue, string> = {
    DRAFT: "Draft",
    PUBLISHED: "Taking orders",
    LOCKED: "Closed",
}

export function StatusDot({ status, className }: { status: EventStatusValue; className?: string }) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                "inline-block size-[7px] shrink-0 rounded-full",
                status === "PUBLISHED" && "bg-ok-dot",
                status === "DRAFT" && "bg-[#b5b5b2]",
                status === "LOCKED" && "bg-ink",
                className
            )}
        />
    )
}

export function StatusPill({ status, className }: { status: EventStatusValue; className?: string }) {
    return (
        <span
            className={cn(
                "inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
                status === "PUBLISHED" && "bg-ok-bg text-ok",
                status === "DRAFT" && "bg-hair text-[#555]",
                status === "LOCKED" && "bg-ink text-white",
                className
            )}
        >
            {status === "LOCKED" ? <Lock className="size-3" strokeWidth={2.4} /> : <StatusDot status={status} className="size-1.5" />}
            {STATUS_LABEL[status]}
        </span>
    )
}
