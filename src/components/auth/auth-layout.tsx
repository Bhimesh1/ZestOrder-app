import Link from "next/link"
import { ZestLogo } from "@/components/brand/zest-mark"

export function AuthLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex min-h-screen flex-col bg-background lg:flex-row">
            <div className="flex min-w-0 flex-1 flex-col px-6 py-8 sm:px-10">
                <ZestLogo />
                <div className="flex flex-1 items-center justify-center py-12">
                    <div className="w-full max-w-[380px]">{children}</div>
                </div>
                <p className="text-[13px] text-label">© {new Date().getFullYear()} ZestOrder</p>
            </div>

            <div className="hidden min-w-0 flex-1 p-4 lg:block">
                <div className="flex h-full flex-col items-center justify-center gap-7 rounded-3xl bg-panel p-12">
                    <div className="w-full max-w-[400px] rounded-2xl border border-[#e8e8e6] bg-white p-6 text-sm shadow-[0_24px_48px_-28px_rgba(0,0,0,0.18)]">
                        <div className="flex items-center justify-between">
                            <span className="font-semibold">Kitchen summary</span>
                            <span className="text-xs text-label">Every order, one list</span>
                        </div>
                        <div className="mt-4 flex flex-col">
                            <div className="flex justify-between border-b border-hair py-2.5"><span>Tomato Soup</span><span className="font-medium">× 1</span></div>
                            <div className="flex justify-between border-b border-hair py-2.5"><span>Rasam Soup</span><span className="font-medium">× 1</span></div>
                            <div className="flex justify-between py-2.5"><span>Pakora Balls · spicy</span><span className="font-medium">× 1</span></div>
                        </div>
                    </div>
                    <p className="max-w-[400px] text-[22px] font-medium leading-snug tracking-[-0.02em]">
                        Every order in one place. <span className="text-quiet">Ready for the kitchen the moment the last guest checks out.</span>
                    </p>
                </div>
            </div>
        </div>
    )
}

export function AuthSwitch({ text, href, label }: { text: string; href: string; label: string }) {
    return (
        <p className="text-center text-sm text-muted-foreground">
            {text}{" "}
            <Link href={href} className="font-medium text-ink underline-offset-4 hover:underline">{label}</Link>
        </p>
    )
}
