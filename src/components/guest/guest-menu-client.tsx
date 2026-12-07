"use client"

import { useState, useMemo, useEffect } from "react"
import { Category, MenuItem, Bundle, MenuItemOption, MenuItemImage } from "@prisma/client"
import { Search, Plus, Minus, Check, Lock, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { submitGuestOrder } from "@/app/actions/orders"
import { toast } from "sonner"
import { cn, SPICE_LEVELS, DESSERT_KEYWORDS } from "@/lib/utils"
import { ZestMark } from "@/components/brand/zest-mark"
import confetti from "canvas-confetti"

// Extend types to include relations
type MenuItemWithRelations = MenuItem & {
    options: MenuItemOption[]
    images: MenuItemImage[]
}

type BundleWithRelations = Bundle & {
    lines: { label: string; qty: number; note: string | null }[]
}

type SpiceScale = "GERMAN" | "INDIAN"

interface CartItem {
    id: string // local unique id for cart
    menuItemId?: string
    bundleId?: string
    kind: "ITEM" | "BUNDLE"
    codeSnapshot: string
    nameSnapshot: string
    qty: number
    optionLabel?: string
    optionPrice?: number
    basePrice: number
    priceSnapshot: number // Added for historical pricing sync
    spiceLevel: number
    spiceScale: SpiceScale
    note?: string
}

interface GuestMenuClientProps {
    eventSlug: string
    eventName: string
    restaurantName: string | null
    showPrices: boolean
    eventSpiceScale: SpiceScale
    status: "DRAFT" | "PUBLISHED" | "LOCKED"
    categories: Category[]
    menuItems: MenuItemWithRelations[]
    bundles: BundleWithRelations[]
    vipName?: string | null
    vipMessage?: string | null
}

const euro = (n: number) => `${n.toFixed(2)} €`

// Dialog that becomes a bottom sheet on phones
const sheetClass =
    "flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[460px] " +
    "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 " +
    "max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=open]:slide-in-from-bottom-10"

function Stepper({ value, onChange, min = 1, label }: { value: number; onChange: (v: number) => void; min?: number; label: string }) {
    return (
        <div className="flex h-11 items-center rounded-full bg-panel p-1" role="group" aria-label={label}>
            <button
                type="button"
                onClick={() => onChange(Math.max(min, value - 1))}
                aria-label="Fewer"
                className="flex size-9 items-center justify-center rounded-full text-ink transition-colors hover:bg-white disabled:opacity-40"
                disabled={value <= min}
            >
                <Minus className="size-4" strokeWidth={1.8} />
            </button>
            <span className="w-7 text-center text-[15px] font-medium tabular-nums" aria-live="polite">{value}</span>
            <button
                type="button"
                onClick={() => onChange(value + 1)}
                aria-label="More"
                className="flex size-9 items-center justify-center rounded-full text-ink transition-colors hover:bg-white"
            >
                <Plus className="size-4" strokeWidth={1.8} />
            </button>
        </div>
    )
}

function DietTags({ isVeg, isVegan, isDrink }: { isVeg: boolean; isVegan: boolean; isDrink: boolean }) {
    if (!isVeg && !isVegan && !isDrink) return null
    return (
        <span className="flex flex-wrap gap-1">
            {isVegan ? <span className="rounded-full bg-ok-bg px-2 py-0.5 text-xs text-ok">Vegan</span>
                : isVeg ? <span className="rounded-full bg-ok-bg px-2 py-0.5 text-xs text-ok">Veg</span> : null}
            {isDrink && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">Drink</span>}
        </span>
    )
}

export function GuestMenuClient({
    eventSlug,
    eventName,
    restaurantName,
    showPrices,
    eventSpiceScale,
    status,
    categories,
    menuItems,
    bundles,
    vipName,
    vipMessage
}: GuestMenuClientProps) {
    const isClosed = status === "LOCKED"
    const isPreview = status === "DRAFT"

    const [activeCategory, setActiveCategory] = useState<string>("all")
    const [searchQuery, setSearchQuery] = useState("")
    const [cart, setCart] = useState<CartItem[]>([])
    const [isCartOpen, setIsCartOpen] = useState(false)
    const [selectedItem, setSelectedItem] = useState<MenuItemWithRelations | null>(null)
    const [selectedBundle, setSelectedBundle] = useState<BundleWithRelations | null>(null)

    // Order Form State
    const [guestName, setGuestName] = useState("")
    const [orderNotes, setOrderNotes] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [orderSuccess, setOrderSuccess] = useState(false)
    const [showVipCelebration, setShowVipCelebration] = useState(false)
    const [placedOrder, setPlacedOrder] = useState<{ cart: CartItem[]; notes: string } | null>(null)

    const [customQty, setCustomQty] = useState(1)
    const [customOption, setCustomOption] = useState<MenuItemOption | null>(null)
    const [customSpice, setCustomSpice] = useState(0)
    const [customSpiceScale, setCustomSpiceScale] = useState<SpiceScale>(eventSpiceScale)
    const [customNote, setCustomNote] = useState("")

    const visibleTopCategories = categories.filter(c => !(c as any).parentId && !(c as any).isHidden)

    // Filter Items
    const filteredItems = useMemo(() => {
        // Find IDs of hidden categories and their recursively hidden children
        const hiddenCatIds = categories.filter(c => (c as any).isHidden).map(c => c.id)

        let items = menuItems.filter(item => {
            if (item.isHidden) return false
            if (item.categoryId && hiddenCatIds.includes(item.categoryId)) return false
            // If a parent is hidden, hide its subcategories' items too
            const cat = categories.find(c => c.id === item.categoryId)
            if (cat && (cat as any).parentId && hiddenCatIds.includes((cat as any).parentId)) return false
            return true
        })

        if (activeCategory === "bundles") return []

        if (activeCategory !== "all") {
            const subCatIds = categories
                .filter(c => (c as any).parentId === activeCategory && !(c as any).isHidden)
                .map(c => c.id)

            items = items.filter(item =>
                item.categoryId === activeCategory ||
                (item.categoryId && subCatIds.includes(item.categoryId))
            )
        }

        if (searchQuery) {
            const lower = searchQuery.toLowerCase()
            items = items.filter(item =>
                item.name.toLowerCase().includes(lower) ||
                item.code.toLowerCase().includes(lower) ||
                item.description?.toLowerCase().includes(lower)
            )
        }
        return items
    }, [menuItems, activeCategory, searchQuery, categories])

    // Group items into labelled sections, in the host's category order
    const sections = useMemo(() => {
        const groups = new Map<string, { label: string | null; order: number; items: MenuItemWithRelations[] }>()
        filteredItems.forEach(item => {
            const cat = categories.find(c => c.id === item.categoryId)
            let key = "none"
            let label: string | null = null
            let order = -1
            if (cat && (cat as any).parentId) {
                const parent = categories.find(c => c.id === (cat as any).parentId)
                key = cat.id
                label = activeCategory === "all" && parent ? `${parent.name} · ${cat.name}` : cat.name
                order = categories.indexOf(cat)
            } else if (cat && activeCategory === "all") {
                key = cat.id
                label = cat.name
                order = categories.indexOf(cat)
            }
            if (!groups.has(key)) groups.set(key, { label, order, items: [] })
            groups.get(key)!.items.push(item)
        })
        return [...groups.values()].sort((a, b) => a.order - b.order)
    }, [filteredItems, categories, activeCategory])

    // Filter Bundles
    const filteredBundles = useMemo(() => {
        if (activeCategory !== "bundles" && activeCategory !== "all") return []
        if (!searchQuery) return bundles
        const lower = searchQuery.toLowerCase()
        return bundles.filter(bundle =>
            bundle.name.toLowerCase().includes(lower) ||
            bundle.code.toLowerCase().includes(lower)
        )
    }, [bundles, activeCategory, searchQuery])

    const qtyByItem = useMemo(() => {
        const m: Record<string, number> = {}
        cart.forEach(c => {
            const k = c.menuItemId ?? c.bundleId
            if (k) m[k] = (m[k] || 0) + c.qty
        })
        return m
    }, [cart])

    const cartCount = cart.reduce((a, b) => a + b.qty, 0)
    const cartTotal = cart.reduce((sum, item) => sum + (item.basePrice * item.qty), 0)

    const showSpice = !!selectedItem && !selectedItem.isDrink &&
        !DESSERT_KEYWORDS.some(k => categories.find(c => c.id === selectedItem.categoryId)?.name.toUpperCase().includes(k))

    // Handlers
    const openItemModal = (item: MenuItemWithRelations) => {
        setSelectedItem(item)
        setCustomQty(1)
        setCustomOption(item.options.length > 0 ? item.options[0] : null)
        setCustomSpice(0)
        setCustomSpiceScale(eventSpiceScale)
        setCustomNote("")
        setSelectedBundle(null)
    }

    const openBundleModal = (bundle: BundleWithRelations) => {
        setSelectedBundle(bundle)
        setCustomQty(1)
        setCustomNote("")
        setSelectedItem(null)
    }

    const addToCart = () => {
        if (selectedItem) {
            const price = customOption ? customOption.price : (selectedItem.price || 0)
            const newItem: CartItem = {
                id: Math.random().toString(36).slice(2, 11),
                menuItemId: selectedItem.id,
                kind: "ITEM",
                codeSnapshot: selectedItem.code,
                nameSnapshot: selectedItem.name,
                qty: customQty,
                optionLabel: customOption?.label,
                optionPrice: customOption?.price,
                basePrice: price,
                priceSnapshot: price,
                spiceLevel: showSpice ? customSpice : 0,
                spiceScale: customSpiceScale,
                note: customNote
            }
            setCart(prev => [...prev, newItem])
            setSelectedItem(null)
            toast.success(`Added ${selectedItem.name}`)
        } else if (selectedBundle) {
            const newItem: CartItem = {
                id: Math.random().toString(36).slice(2, 11),
                bundleId: selectedBundle.id,
                kind: "BUNDLE",
                codeSnapshot: selectedBundle.code,
                nameSnapshot: selectedBundle.name,
                qty: customQty,
                basePrice: selectedBundle.price,
                priceSnapshot: selectedBundle.price,
                spiceLevel: 0,
                spiceScale: customSpiceScale,
                note: customNote
            }
            setCart(prev => [...prev, newItem])
            setSelectedBundle(null)
            toast.success(`Added ${selectedBundle.name}`)
        }
    }

    const removeFromCart = (cartId: string) => {
        setCart(prev => prev.filter(item => item.id !== cartId))
    }

    const setCartQty = (cartId: string, qty: number) => {
        setCart(prev => prev.map(item => item.id === cartId ? { ...item, qty: Math.max(1, qty) } : item))
    }

    const handleSubmitOrder = async () => {
        if (!guestName.trim()) {
            toast.error("Add your name so the host knows whose order this is")
            return
        }
        if (cart.length === 0) {
            toast.error("Your order is empty")
            return
        }

        setIsSubmitting(true)
        try {
            const payload = {
                guestName: guestName.trim(),
                notes: orderNotes,
                items: cart.map(item => ({
                    menuItemId: item.menuItemId,
                    bundleId: item.bundleId,
                    kind: item.kind,
                    codeSnapshot: item.codeSnapshot,
                    nameSnapshot: item.nameSnapshot,
                    qty: item.qty,
                    optionLabel: item.optionLabel,
                    optionPrice: item.optionPrice,
                    priceSnapshot: item.priceSnapshot,
                    spiceLevel: item.spiceLevel,
                    spiceScale: item.spiceScale,
                    note: item.note
                }))
            }

            await submitGuestOrder(eventSlug, payload)

            const isVip = !!vipName && guestName.toLowerCase().trim() === vipName.toLowerCase().trim()
            setShowVipCelebration(isVip)
            setPlacedOrder({ cart, notes: orderNotes })
            setOrderSuccess(true)
            setCart([])
            setIsCartOpen(false)
            window.scrollTo({ top: 0 })
        } catch (error) {
            toast.error(isClosed ? "The host has closed orders for this event." : "Couldn’t send your order. Please try again.")
        } finally {
            setIsSubmitting(false)
        }
    }

    // Placing again with the same name replaces the earlier order
    const changeOrder = () => {
        if (placedOrder) {
            setCart(placedOrder.cart)
            setOrderNotes(placedOrder.notes)
        }
        setOrderSuccess(false)
        setShowVipCelebration(false)
        setIsCartOpen(true)
    }

    const orderForSomeoneElse = () => {
        setOrderSuccess(false)
        setShowVipCelebration(false)
        setPlacedOrder(null)
        setGuestName("")
        setOrderNotes("")
    }

    // Confetti for the guest of honour only
    useEffect(() => {
        if (!orderSuccess || !showVipCelebration) return
        const duration = 6000
        const animationEnd = Date.now() + duration
        const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 40, colors: ["#E8590C", "#FFFFFF", "#F3B08A"] }
        const randomInRange = (min: number, max: number) => Math.random() * (max - min) + min

        const interval = window.setInterval(() => {
            const timeLeft = animationEnd - Date.now()
            if (timeLeft <= 0) return window.clearInterval(interval)
            const particleCount = 50 * (timeLeft / duration)
            confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } })
            confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } })
        }, 250)

        return () => window.clearInterval(interval)
    }, [orderSuccess, showVipCelebration])

    const placedCount = placedOrder?.cart.reduce((a, b) => a + b.qty, 0) ?? 0

    if (orderSuccess && showVipCelebration) {
        return (
            <div className="flex min-h-dvh flex-col bg-[#111] px-6 text-white">
                <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-16">
                    <ZestMark size={36} strokeWidth={1.6} />
                    <h1 className="mt-8 text-[40px] leading-[1.05] font-medium tracking-[-0.035em]">
                        Happy day, {guestName.trim()}.
                        <span className="block text-[#8C8C8C]">Your order is in.</span>
                    </h1>
                    <p className="mt-6 text-lg leading-relaxed text-[#d6d6d4]">
                        “{vipMessage || "Wishing you an amazing celebration!"}”
                    </p>
                    <p className="mt-8 text-sm text-[#8C8C8C]">
                        {placedCount} {placedCount === 1 ? "dish" : "dishes"} sent to the host.
                    </p>
                    <div className="mt-8 flex flex-col gap-2">
                        <Button size="lg" onClick={changeOrder} className="bg-white text-ink hover:bg-[#ededeb]">Change my order</Button>
                        <Button size="lg" variant="ghost" onClick={orderForSomeoneElse} className="text-white hover:bg-white/10 hover:text-white">Order for someone else</Button>
                    </div>
                </div>
            </div>
        )
    }

    if (orderSuccess) {
        return (
            <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center px-6 py-16">
                <span className="flex size-12 items-center justify-center rounded-full bg-ok-bg text-ok">
                    <Check className="size-6" strokeWidth={2} />
                </span>
                <h1 className="mt-6 text-[32px] leading-tight font-medium tracking-[-0.03em]">
                    Thanks, {guestName.trim()}.
                    <span className="block text-[#8C8C8C]">Your order is in.</span>
                </h1>
                <p className="mt-3 text-[15px] text-muted-foreground">
                    The host can see it now. Need a change? Edit it any time until orders close.
                </p>

                {placedOrder && (
                    <ul className="mt-7 rounded-2xl bg-panel px-5 py-2 text-sm">
                        {placedOrder.cart.map(item => (
                            <li key={item.id} className="flex justify-between gap-3 border-b border-[#e8e8e6] py-3 last:border-b-0">
                                <span>
                                    <span className="text-label">{item.qty} × </span>
                                    {item.nameSnapshot}
                                    {item.optionLabel && <span className="text-muted-foreground"> · {item.optionLabel}</span>}
                                </span>
                                {showPrices && <span className="shrink-0 font-medium">{euro(item.basePrice * item.qty)}</span>}
                            </li>
                        ))}
                    </ul>
                )}

                <div className="mt-8 flex flex-col gap-2">
                    <Button size="lg" onClick={changeOrder} disabled={isClosed}>Change my order</Button>
                    <Button size="lg" variant="outline" onClick={orderForSomeoneElse}>Order for someone else</Button>
                </div>
            </div>
        )
    }

    const hasResults = filteredItems.length > 0 || filteredBundles.length > 0

    return (
        <div className={cn("min-h-dvh", cartCount > 0 ? "pb-28" : "pb-12")}>
            {/* Header */}
            <header className="mx-auto w-full max-w-[560px] px-5 pt-8 pb-5">
                <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    <ZestMark size={16} />
                    {restaurantName || "Group order"}
                </div>
                <h1 className="mt-2.5 text-[30px] leading-tight font-medium tracking-[-0.03em]">{eventName}</h1>
                <p className="mt-1.5 text-[15px] text-muted-foreground">Pick your dishes, add your name, and you’re done.</p>

                {isClosed && (
                    <div className="mt-5 flex gap-3 rounded-2xl bg-panel px-4 py-3.5 text-sm" role="status">
                        <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.8} />
                        <p><span className="font-medium">Orders are closed.</span> <span className="text-muted-foreground">The host isn’t taking new orders, but you can still look at the menu.</span></p>
                    </div>
                )}
                {isPreview && (
                    <div className="mt-5 rounded-2xl bg-spice-bg px-4 py-3.5 text-sm text-spice" role="status">
                        <span className="font-medium">Preview.</span> This event is a draft, so only you can open this page.
                    </div>
                )}
            </header>

            {/* Search and categories */}
            <div className="sticky top-0 z-20 border-b border-hair bg-white/95 backdrop-blur">
                <div className="mx-auto w-full max-w-[560px] px-5 pt-3">
                    <label className="flex h-11 items-center gap-2 rounded-xl bg-panel px-3.5">
                        <Search className="size-4 text-label" strokeWidth={1.8} aria-hidden="true" />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search the menu"
                            aria-label="Search the menu"
                            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-label"
                        />
                    </label>
                    <nav className="-mx-5 flex gap-1.5 overflow-x-auto px-5 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Menu sections">
                        {[
                            { id: "all", name: "All" },
                            ...(bundles.length > 0 ? [{ id: "bundles", name: "Set menus" }] : []),
                            ...visibleTopCategories.map(c => ({ id: c.id, name: c.name })),
                        ].map(chip => (
                            <button
                                key={chip.id}
                                type="button"
                                onClick={() => setActiveCategory(chip.id)}
                                aria-pressed={activeCategory === chip.id}
                                className={cn(
                                    "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
                                    activeCategory === chip.id ? "bg-ink text-white" : "bg-panel text-[#555] hover:text-ink"
                                )}
                            >
                                {chip.name}
                            </button>
                        ))}
                    </nav>
                </div>
            </div>

            {/* Menu */}
            <main className="mx-auto w-full max-w-[560px] px-5">
                {filteredBundles.length > 0 && (
                    <section className="pt-6" aria-label="Set menus">
                        <h2 className="text-[13px] font-medium text-label">Set menus</h2>
                        <ul>
                            {filteredBundles.map(bundle => (
                                <li key={bundle.id} className="border-b border-hair last:border-b-0">
                                    <button type="button" onClick={() => openBundleModal(bundle)} className="flex w-full gap-4 py-4 text-left">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-baseline gap-2">
                                                <span className="text-[15px] font-medium">{bundle.name}</span>
                                                <span className="text-xs text-label">{bundle.code}</span>
                                            </div>
                                            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                                                {bundle.lines.map(l => `${l.qty} × ${l.label}`).join(", ")}
                                            </p>
                                            {showPrices && <p className="mt-1.5 text-sm font-medium">{euro(bundle.price)}</p>}
                                        </div>
                                        <AddMark count={qtyByItem[bundle.id]} disabled={isClosed} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {sections.map(section => (
                    <section key={section.label ?? "none"} className="pt-6" aria-label={section.label ?? "Dishes"}>
                        {section.label && <h2 className="text-[13px] font-medium text-label">{section.label}</h2>}
                        <ul>
                            {section.items.map(item => (
                                <li key={item.id} className="border-b border-hair last:border-b-0">
                                    <button type="button" onClick={() => openItemModal(item)} className="flex w-full gap-4 py-4 text-left">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-baseline gap-2">
                                                <span className="text-[15px] font-medium">{item.name}</span>
                                                <span className="text-xs text-label">{item.code}</span>
                                            </div>
                                            {item.description && (
                                                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                                            )}
                                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                                {showPrices && (
                                                    <span className="text-sm font-medium">
                                                        {item.options.length > 0 && <span className="font-normal text-muted-foreground">from </span>}
                                                        {item.options.length > 0
                                                            ? euro(Math.min(...item.options.map(o => o.price)))
                                                            : item.price ? euro(item.price) : "—"}
                                                    </span>
                                                )}
                                                <DietTags isVeg={item.isVeg} isVegan={item.isVegan} isDrink={item.isDrink} />
                                            </div>
                                        </div>
                                        <AddMark count={qtyByItem[item.id]} disabled={isClosed} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}

                {!hasResults && (
                    <div className="py-20 text-center">
                        <p className="text-[15px] font-medium">{searchQuery ? "No dishes match your search" : "Nothing here yet"}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{searchQuery ? "Try another word, or look under All." : "The host hasn’t added dishes to this section."}</p>
                    </div>
                )}
            </main>

            {/* Floating order bar */}
            {cartCount > 0 && !isCartOpen && (
                <div className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    <button
                        type="button"
                        onClick={() => setIsCartOpen(true)}
                        className="mx-auto flex h-14 w-full max-w-[528px] items-center justify-between gap-3 rounded-full bg-ink pr-6 pl-2 text-white shadow-[0_16px_40px_-12px_rgba(0,0,0,0.45)] transition-transform animate-in slide-in-from-bottom-4 active:scale-[0.99]"
                    >
                        <span className="flex items-center gap-3">
                            <span className="flex size-10 items-center justify-center rounded-full bg-white/15 text-sm font-medium tabular-nums">{cartCount}</span>
                            <span className="text-[15px] font-medium">View order</span>
                        </span>
                        {showPrices && <span className="text-[15px] font-medium tabular-nums">{euro(cartTotal)}</span>}
                    </button>
                </div>
            )}

            {/* Item sheet */}
            <Dialog open={!!selectedItem} onOpenChange={(o) => { if (!o) setSelectedItem(null) }}>
                <DialogContent className={sheetClass}>
                    {selectedItem && (
                        <>
                            <div className="overflow-y-auto px-6 pt-7 pb-6">
                                <DialogHeader className="pr-12 text-left">
                                    <span className="text-xs text-label">{selectedItem.code}</span>
                                    <DialogTitle className="text-2xl">{selectedItem.name}</DialogTitle>
                                    {selectedItem.description ? (
                                        <DialogDescription className="text-[15px] leading-relaxed">{selectedItem.description}</DialogDescription>
                                    ) : (
                                        <DialogDescription className="sr-only">Choose how you’d like it</DialogDescription>
                                    )}
                                    <DietTags isVeg={selectedItem.isVeg} isVegan={selectedItem.isVegan} isDrink={selectedItem.isDrink} />
                                </DialogHeader>

                                <div className="mt-7 flex flex-col gap-7">
                                    {selectedItem.options.length > 0 && (
                                        <fieldset>
                                            <legend className="text-sm font-medium">Portion</legend>
                                            <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label="Portion">
                                                {selectedItem.options.map(opt => (
                                                    <button
                                                        key={opt.id}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={customOption?.id === opt.id}
                                                        onClick={() => setCustomOption(opt)}
                                                        className={cn(
                                                            "flex h-12 items-center justify-between rounded-xl border px-4 text-left text-[15px] transition-colors",
                                                            customOption?.id === opt.id ? "border-ink ring-1 ring-ink" : "border-line hover:bg-panel"
                                                        )}
                                                    >
                                                        <span>{opt.label}</span>
                                                        {showPrices && <span className="font-medium">{euro(opt.price)}</span>}
                                                    </button>
                                                ))}
                                            </div>
                                        </fieldset>
                                    )}

                                    {showSpice && (
                                        <fieldset>
                                            <div className="flex items-center justify-between gap-3">
                                                <legend className="text-sm font-medium">How spicy?</legend>
                                                <div className="flex gap-1 text-xs" role="radiogroup" aria-label="Spice scale">
                                                    {(["GERMAN", "INDIAN"] as SpiceScale[]).map(s => (
                                                        <button
                                                            key={s}
                                                            type="button"
                                                            role="radio"
                                                            aria-checked={customSpiceScale === s}
                                                            onClick={() => setCustomSpiceScale(s)}
                                                            className={cn(
                                                                "h-7 rounded-full px-2.5 font-medium transition-colors",
                                                                customSpiceScale === s ? "bg-secondary text-ink" : "text-label hover:text-ink"
                                                            )}
                                                        >
                                                            {s === "GERMAN" ? "German scale" : "Indian scale"}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className="mt-3 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Spice level">
                                                {SPICE_LEVELS[customSpiceScale].map((label, level) => (
                                                    <button
                                                        key={level}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={customSpice === level}
                                                        onClick={() => setCustomSpice(level)}
                                                        className={cn(
                                                            "flex min-h-12 items-center justify-center rounded-xl px-1 text-center text-xs leading-tight font-medium transition-colors",
                                                            customSpice === level ? "bg-ink text-white" : "bg-panel text-[#555] hover:text-ink"
                                                        )}
                                                    >
                                                        {label}
                                                    </button>
                                                ))}
                                            </div>
                                        </fieldset>
                                    )}

                                    <div className="flex flex-col gap-2">
                                        <Label htmlFor="item-note">Anything else? <span className="font-normal text-label">· optional</span></Label>
                                        <Textarea
                                            id="item-note"
                                            rows={2}
                                            placeholder="No onions, extra sauce…"
                                            value={customNote}
                                            onChange={(e) => setCustomNote(e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-3 border-t border-hair px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                                <Stepper value={customQty} onChange={setCustomQty} label="Quantity" />
                                <Button size="lg" className="flex-1" onClick={addToCart} disabled={isClosed}>
                                    {isClosed ? "Orders are closed" : (
                                        <>Add to order{showPrices && ` · ${euro((customOption?.price ?? selectedItem.price ?? 0) * customQty)}`}</>
                                    )}
                                </Button>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            {/* Set menu sheet */}
            <Dialog open={!!selectedBundle} onOpenChange={(o) => { if (!o) setSelectedBundle(null) }}>
                <DialogContent className={sheetClass}>
                    {selectedBundle && (
                        <>
                            <div className="overflow-y-auto px-6 pt-7 pb-6">
                                <DialogHeader className="pr-12 text-left">
                                    <span className="text-xs text-label">{selectedBundle.code} · Set menu</span>
                                    <DialogTitle className="text-2xl">{selectedBundle.name}</DialogTitle>
                                    {selectedBundle.description ? (
                                        <DialogDescription className="text-[15px] leading-relaxed">{selectedBundle.description}</DialogDescription>
                                    ) : (
                                        <DialogDescription className="sr-only">What’s included</DialogDescription>
                                    )}
                                </DialogHeader>

                                <div className="mt-6 rounded-2xl bg-panel px-5 py-2">
                                    {selectedBundle.lines.map((line, i) => (
                                        <div key={i} className="flex gap-3 border-b border-[#e8e8e6] py-3 text-sm last:border-b-0">
                                            <span className="w-7 shrink-0 text-label">{line.qty} ×</span>
                                            <div>
                                                <p>{line.label}</p>
                                                {line.note && <p className="mt-0.5 text-[13px] text-muted-foreground">{line.note}</p>}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div className="mt-6 flex flex-col gap-2">
                                    <Label htmlFor="bundle-note">Anything else? <span className="font-normal text-label">· optional</span></Label>
                                    <Textarea
                                        id="bundle-note"
                                        rows={2}
                                        placeholder="Requests for the set"
                                        value={customNote}
                                        onChange={(e) => setCustomNote(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="flex items-center gap-3 border-t border-hair px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                                <Stepper value={customQty} onChange={setCustomQty} label="Quantity" />
                                <Button size="lg" className="flex-1" onClick={addToCart} disabled={isClosed}>
                                    {isClosed ? "Orders are closed" : (
                                        <>Add to order{showPrices && ` · ${euro(selectedBundle.price * customQty)}`}</>
                                    )}
                                </Button>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            {/* Checkout sheet */}
            <Dialog open={isCartOpen} onOpenChange={setIsCartOpen}>
                <DialogContent className={cn(sheetClass, "sm:max-w-[480px]")}>
                    <DialogHeader className="border-b border-hair px-6 pt-7 pb-5 text-left">
                        <DialogTitle className="text-2xl">Your order</DialogTitle>
                        <DialogDescription>
                            {cartCount === 0 ? "Nothing added yet." : `${cartCount} ${cartCount === 1 ? "dish" : "dishes"}`}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="min-h-0 flex-1 overflow-y-auto px-6">
                        {cart.length === 0 ? (
                            <div className="py-12 text-center">
                                <p className="text-muted-foreground">Add dishes from the menu and they’ll show up here.</p>
                                <Button variant="outline" className="mt-5" onClick={() => setIsCartOpen(false)}>Back to the menu</Button>
                            </div>
                        ) : (
                            <ul>
                                {cart.map(item => (
                                    <li key={item.id} className="border-b border-hair py-4 last:border-b-0">
                                        <div className="flex justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-[15px] font-medium">
                                                    {item.nameSnapshot}
                                                    {item.kind === "BUNDLE" && <span className="font-normal text-label"> · Set</span>}
                                                </p>
                                                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
                                                    {item.optionLabel && <span>{item.optionLabel}</span>}
                                                    {item.spiceLevel > 0 && (
                                                        <span className="rounded-full bg-spice-bg px-2 py-0.5 text-xs text-spice">
                                                            {SPICE_LEVELS[item.spiceScale][item.spiceLevel]}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.note && <p className="mt-1 text-[13px] text-muted-foreground">“{item.note}”</p>}
                                            </div>
                                            {showPrices && <span className="shrink-0 text-[15px] font-medium tabular-nums">{euro(item.basePrice * item.qty)}</span>}
                                        </div>
                                        <div className="mt-3 flex items-center justify-between">
                                            <Stepper value={item.qty} onChange={(v) => setCartQty(item.id, v)} label={`Quantity of ${item.nameSnapshot}`} />
                                            <Button variant="ghost" size="sm" onClick={() => removeFromCart(item.id)} className="text-muted-foreground hover:text-danger">
                                                <Trash2 strokeWidth={1.6} /> Remove
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {cart.length > 0 && (
                        <div className="flex flex-col gap-4 border-t border-hair bg-sidebar px-6 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="guest-name">Your name</Label>
                                <Input
                                    id="guest-name"
                                    autoComplete="given-name"
                                    placeholder="So the host knows it’s yours"
                                    value={guestName}
                                    onChange={(e) => setGuestName(e.target.value)}
                                    className="bg-white"
                                />
                                <p className="text-[13px] text-muted-foreground">Use the same name later to change your order.</p>
                            </div>
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="order-notes">Note for the host <span className="font-normal text-label">· optional</span></Label>
                                <Input
                                    id="order-notes"
                                    placeholder="Allergies, arriving late…"
                                    value={orderNotes}
                                    onChange={(e) => setOrderNotes(e.target.value)}
                                    className="bg-white"
                                />
                            </div>
                            {showPrices && (
                                <div className="flex items-baseline justify-between">
                                    <span className="text-sm text-muted-foreground">Total</span>
                                    <span className="text-2xl font-medium tracking-[-0.02em] tabular-nums">{euro(cartTotal)}</span>
                                </div>
                            )}
                            <Button size="lg" onClick={handleSubmitOrder} disabled={isSubmitting || isClosed}>
                                {isClosed ? "Orders are closed" : isSubmitting ? "Sending…" : "Place order"}
                            </Button>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    )
}

function AddMark({ count, disabled }: { count?: number; disabled?: boolean }) {
    if (count) {
        return (
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-medium text-white tabular-nums" aria-label={`${count} in your order`}>
                {count}
            </span>
        )
    }
    return (
        <span
            className={cn(
                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-line text-ink",
                disabled && "opacity-40"
            )}
            aria-hidden="true"
        >
            <Plus className="size-4" strokeWidth={1.8} />
        </span>
    )
}
