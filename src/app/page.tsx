import Link from "next/link"
import { ZestLogo } from "@/components/brand/zest-mark"
import { Button } from "@/components/ui/button"

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background px-6 py-8 sm:px-10">
      <div className="flex items-center justify-between">
        <ZestLogo />
        <Link href="/login" className="text-sm font-medium hover:text-[#555]">Log in</Link>
      </div>
      <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col justify-center py-16">
        <h1 className="max-w-[820px] text-[clamp(2.25rem,5vw,3.5rem)] font-medium leading-[1.08] tracking-[-0.035em]">
          Group food orders, sorted. <span className="text-quiet">One link for every guest. One clean list for the kitchen.</span>
        </h1>
        <p className="mt-7 max-w-[520px] text-lg leading-relaxed text-muted-foreground">
          Load the restaurant’s menu, share a link, and every order lands in one place, ready to export.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Button asChild size="lg"><Link href="/signup">Start hosting</Link></Button>
          <Button asChild size="lg" variant="secondary"><Link href="/admin">Go to your events</Link></Button>
        </div>
      </main>
    </div>
  )
}
