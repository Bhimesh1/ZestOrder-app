"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { updateEventStatus, updateEventSettings, deleteEvent } from "@/app/actions/events"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { CopyLinkButton, guestUrl } from "./copy-link-button"
import { STATUS_LABEL, type EventStatusValue } from "./status-pill"

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-wrap gap-x-10 gap-y-5 border-b border-[#eeeeec] py-9 last:border-b-0">
            <div className="max-w-[300px] flex-[1_1_240px]">
                <h2 className="text-base font-medium">{title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </div>
            <div className="min-w-0 flex-[999_1_420px]">{children}</div>
        </section>
    )
}

function Field({ id, label, hint, className, children }: { id: string; label: React.ReactNode; hint?: string; className?: string; children: React.ReactNode }) {
    return (
        <div className={cn("flex min-w-0 flex-[1_1_240px] flex-col gap-2", className)}>
            <Label htmlFor={id}>{label}</Label>
            {children}
            {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
        </div>
    )
}

function Segmented<T extends string>({ label, value, options, onChange, disabled }: {
    label: string
    value: T
    options: { value: T; label: string }[]
    onChange: (v: T) => void
    disabled?: boolean
}) {
    return (
        <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-full bg-secondary p-1">
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={value === o.value}
                    disabled={disabled}
                    onClick={() => onChange(o.value)}
                    className={cn(
                        "h-9 rounded-full px-4 text-sm font-medium transition-colors disabled:opacity-60",
                        value === o.value ? "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-[#555] hover:text-ink"
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    )
}

export function SettingsTab({ event }: { event: any }) {
    const router = useRouter()
    const [isDeleting, setIsDeleting] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [status, setStatus] = useState<EventStatusValue>(event.status)
    const [statusPending, setStatusPending] = useState(false)

    const initial = useMemo(() => ({
        title: event.title,
        restaurantName: event.restaurantName || "",
        showPrices: event.showPrices,
        spiceScale: event.spiceScale,
        pdfHeaderTitle: event.pdfHeaderTitle || "New Party Order",
        pdfAddress: event.pdfAddress || "",
        pdfReportTitle: event.pdfReportTitle || "MASTER ORDER SUMMARY",
        pdfRestaurantLabel: event.pdfRestaurantLabel || "Restaurant",
        pdfSectionTitle: event.pdfSectionTitle || "DETAILED ORDERS",
        vipName: event.vipName || "",
        vipMessage: event.vipMessage || "",
    }), [event])

    const [formData, setFormData] = useState(initial)
    const [saved, setSaved] = useState(initial)
    const dirty = JSON.stringify(formData) !== JSON.stringify(saved)
    const set = <K extends keyof typeof formData>(key: K, value: (typeof formData)[K]) =>
        setFormData((f) => ({ ...f, [key]: value }))

    const handleSave = async () => {
        setIsSaving(true)
        try {
            await updateEventSettings(event.id, formData as any)
            setSaved(formData)
            toast.success("Settings saved")
            router.refresh()
        } catch (error) {
            toast.error("Couldn’t save settings")
        } finally {
            setIsSaving(false)
        }
    }

    const handleStatus = async (next: EventStatusValue) => {
        if (next === status) return
        const prev = status
        setStatus(next)
        setStatusPending(true)
        try {
            await updateEventStatus(event.id, next)
            toast.success(next === "PUBLISHED" ? "Now taking orders" : next === "LOCKED" ? "Orders closed" : "Moved back to draft")
            router.refresh()
        } catch (error) {
            setStatus(prev)
            toast.error("Couldn’t change the status")
        } finally {
            setStatusPending(false)
        }
    }

    const handleDelete = async () => {
        if (!confirm(`Delete “${event.title}”? The menu, guest link and every order will be removed. This can’t be undone.`)) return
        setIsDeleting(true)
        try {
            await deleteEvent(event.id)
            toast.success("Event deleted")
            router.push("/admin")
        } catch (error) {
            toast.error("Couldn’t delete the event")
            setIsDeleting(false)
        }
    }

    return (
        <div className="pb-24">
            <Section title="Guest link & status" description="Share the link once you’re taking orders. Close the event to stop new orders.">
                <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap gap-2">
                        <div className="flex h-11 min-w-0 flex-[1_1_280px] items-center truncate rounded-xl bg-panel px-3.5 text-sm text-[#555]" suppressHydrationWarning>
                            {guestUrl(event.slug)}
                        </div>
                        <CopyLinkButton slug={event.slug} label="Copy link" />
                    </div>
                    <Segmented<EventStatusValue>
                        label="Event status"
                        value={status}
                        disabled={statusPending}
                        onChange={handleStatus}
                        options={(["DRAFT", "PUBLISHED", "LOCKED"] as EventStatusValue[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
                    />
                    <p className="text-[13px] text-muted-foreground">
                        {status === "DRAFT" && "Only you can open the guest link while the event is a draft."}
                        {status === "PUBLISHED" && "Guests can open the link and place or change orders."}
                        {status === "LOCKED" && "Guests can still see the menu, but can’t place new orders."}
                    </p>
                </div>
            </Section>

            <Section title="General" description="What guests see at the top of the menu.">
                <div className="flex flex-wrap gap-4">
                    <Field id="title" label="Display title">
                        <Input id="title" value={formData.title} onChange={(e) => set("title", e.target.value)} />
                    </Field>
                    <Field id="restaurantName" label="Restaurant">
                        <Input id="restaurantName" value={formData.restaurantName} placeholder="Optional" onChange={(e) => set("restaurantName", e.target.value)} />
                    </Field>
                </div>
            </Section>

            <Section title="Guest experience" description="How the menu behaves on guests’ phones.">
                <div className="flex flex-col">
                    <div className="flex items-center justify-between gap-4 border-b border-hair pb-[18px]">
                        <div>
                            <Label htmlFor="showPrices">Show prices</Label>
                            <p className="mt-0.5 text-sm text-muted-foreground">Hide them if you’re paying for everyone.</p>
                        </div>
                        <Switch id="showPrices" checked={formData.showPrices} onCheckedChange={(v) => set("showPrices", v)} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-[18px]">
                        <div>
                            <div className="text-sm font-medium">Spice scale</div>
                            <p className="mt-0.5 text-sm text-muted-foreground">Which scale guests pick their heat from.</p>
                        </div>
                        <Segmented<"GERMAN" | "INDIAN">
                            label="Spice scale"
                            value={formData.spiceScale}
                            onChange={(v) => set("spiceScale", v)}
                            options={[{ value: "GERMAN", label: "German" }, { value: "INDIAN", label: "Indian" }]}
                        />
                    </div>
                </div>
            </Section>

            <Section title="Celebration" description="When the guest of honour checks out with this name, they see your personal message.">
                <div className="flex flex-col gap-4">
                    <Field id="vipName" label="Guest of honour" className="max-w-[320px]">
                        <Input id="vipName" value={formData.vipName} placeholder="e.g. Alex" onChange={(e) => set("vipName", e.target.value)} />
                    </Field>
                    <Field id="vipMessage" label="Message">
                        <Textarea id="vipMessage" rows={3} value={formData.vipMessage} placeholder="Happy Birthday Alex! You’re the best!" onChange={(e) => set("vipMessage", e.target.value)} />
                    </Field>
                </div>
            </Section>

            <Section title="Kitchen PDF" description="The header and labels printed on the exported order summary.">
                <div className="flex flex-wrap gap-4">
                    <Field id="pdfHeaderTitle" label="Header title">
                        <Input id="pdfHeaderTitle" value={formData.pdfHeaderTitle} onChange={(e) => set("pdfHeaderTitle", e.target.value)} />
                    </Field>
                    <Field id="pdfReportTitle" label="Document title">
                        <Input id="pdfReportTitle" value={formData.pdfReportTitle} onChange={(e) => set("pdfReportTitle", e.target.value)} />
                    </Field>
                    <Field id="pdfAddress" label={<>Business address <span className="font-normal text-label">· optional</span></>} className="basis-full">
                        <Input id="pdfAddress" value={formData.pdfAddress} placeholder="e.g. 123 Gourmet Way, Stuttgart" onChange={(e) => set("pdfAddress", e.target.value)} />
                    </Field>
                    <Field id="pdfRestaurantLabel" label="Restaurant label">
                        <Input id="pdfRestaurantLabel" value={formData.pdfRestaurantLabel} onChange={(e) => set("pdfRestaurantLabel", e.target.value)} />
                    </Field>
                    <Field id="pdfSectionTitle" label="Section heading">
                        <Input id="pdfSectionTitle" value={formData.pdfSectionTitle} onChange={(e) => set("pdfSectionTitle", e.target.value)} />
                    </Field>
                </div>
            </Section>

            <Section title="Delete event" description="Removes the menu, the guest link and every order. This can’t be undone.">
                <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
                    {isDeleting ? "Deleting…" : "Delete event…"}
                </Button>
            </Section>

            {/* Save bar */}
            <div className={cn(
                "sticky bottom-4 z-10 ml-auto flex w-fit items-center gap-3 rounded-full border border-[#ececea] bg-white/95 py-1.5 pr-1.5 pl-5 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.25)] backdrop-blur transition-opacity",
                dirty ? "opacity-100" : "pointer-events-none opacity-0"
            )} aria-hidden={!dirty}>
                <span className="text-sm text-muted-foreground">Unsaved changes</span>
                <Button variant="ghost" onClick={() => setFormData(saved)} tabIndex={dirty ? 0 : -1}>Discard</Button>
                <Button onClick={handleSave} disabled={isSaving} tabIndex={dirty ? 0 : -1}>
                    {isSaving ? "Saving…" : "Save changes"}
                </Button>
            </div>
        </div>
    )
}
