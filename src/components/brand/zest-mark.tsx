import Link from "next/link"
import { cn } from "@/lib/utils"

export function ZestMark({ className, size = 20, strokeWidth = 1.8 }: { className?: string; size?: number; strokeWidth?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            aria-hidden="true"
            className={cn("text-zest shrink-0", className)}
        >
            <circle cx="12" cy="12" r="9.5" />
            <path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7" />
        </svg>
    )
}

export function ZestLogo({ href = "/", className }: { href?: string; className?: string }) {
    return (
        <Link href={href} className={cn("flex items-center gap-2.5 text-[17px] font-semibold tracking-[-0.03em] text-ink", className)}>
            <ZestMark />
            ZestOrder
        </Link>
    )
}
