"use server"

import prisma from "@/lib/prisma"
import { auth } from "@/auth"
import { menuJsonSchema } from "@/lib/validations"
import { normalizeMenuJson } from "@/lib/menu-import"
import { revalidatePath } from "next/cache"
import { DRINK_KEYWORDS, slugify } from "@/lib/utils"

export async function saveMenuJson(eventId: string, json: any) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")

    const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: { userId: true, slug: true }
    })
    if (!event || event.userId !== session.user.id) throw new Error("Unauthorized")

    try {
        const validated = menuJsonSchema.parse(json)

        await prisma.event.update({
            where: { id: eventId },
            data: { menuJson: validated as any } as any
        })

        revalidatePath(`/admin/e/[slug]`, "page")
        revalidatePath(`/e/${event.slug}`, "page")
        return { success: true }
    } catch (error: any) {
        if (error.issues) {
            return { errorType: "SCHEMA", issues: error.issues }
        }
        return { errorType: "PARSE", message: error.message }
    }
}

/** The event's menu as it is now, in the import JSON format (for editing in the JSON tab). */
export async function getMenuJson(eventId: string) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")
    const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: {
            userId: true,
            restaurantName: true,
            categories: { orderBy: { sort: "asc" } },
            menuItems: { orderBy: [{ sortOrder: "asc" }, { code: "asc" }], include: { options: true, images: { orderBy: { sort: "asc" } } } },
            bundles: { include: { lines: true } },
        },
    })
    if (!event || event.userId !== session.user.id) throw new Error("Unauthorized")
    if (event.menuItems.length === 0 && event.bundles.length === 0) return null

    const top = event.categories.filter((c) => !c.parentId)
    const keyOf = (categoryId: string) => {
        const cat = event.categories.find((c) => c.id === categoryId)
        const parent = cat?.parentId ? event.categories.find((c) => c.id === cat.parentId) : cat
        return parent?.key ?? "general"
    }
    return {
        restaurant: event.restaurantName ?? null,
        currency: "EUR",
        categories: top.map((c) => ({ id: c.key, name: c.name, type: c.type })),
        items: event.menuItems.map((i) => ({
            code: i.code,
            name: i.name,
            description: i.description,
            categoryId: keyOf(i.categoryId),
            subCategory: i.subCategory,
            price: i.price,
            diet: { veg: i.isVeg, vegan: i.isVegan },
            images: i.images.map((img) => img.url),
            tags: i.tags,
            options: i.options.map((o) => ({ label: o.label, metaQty: o.metaQty, price: o.price })),
        })),
        bundles: event.bundles.map((b) => ({
            code: b.code,
            name: b.name,
            description: b.description,
            price: b.price,
            lines: b.lines.map((l) => (l.qty > 1 ? `${l.qty}x ${l.label}` : l.label)),
        })),
    }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** A code not in `taken`: "X7" → the next free X number, "45" → "45-2", "45-3"… */
function freeCode(code: string, taken: Set<string>) {
    const numbered = code.match(/^([A-Za-z]+)(\d+)$/)
    if (numbered && /^[XM]$/i.test(numbered[1])) {
        let n = Number(numbered[2])
        while (taken.has(`${numbered[1]}${n}`.toLowerCase())) n++
        return `${numbered[1]}${n}`
    }
    let n = 2
    while (taken.has(`${code}-${n}`.toLowerCase())) n++
    return `${code}-${n}`
}

/** "2x Some Item" → { label: "Some Item", qty: 2 } */
function bundleLine(line: string) {
    const match = line.trim().match(/^(\d+)\s*[x×]\s+(.+)$/i)
    return match ? { label: match[2].trim(), qty: Math.max(1, parseInt(match[1])), note: null } : { label: line.trim(), qty: 1, note: null }
}

/**
 * Import a menu. "replace" (the default) clears the event's menu first. "add" keeps it: new dishes
 * and set menus are added, one with the same code and name as an existing one updates it, and one
 * whose code is taken by a different dish gets a free code.
 */
export async function importMenuFromJson(eventId: string, json: any, mode: "replace" | "add" = "replace") {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")
    const owner = await prisma.event.findUnique({ where: { id: eventId }, select: { userId: true } })
    if (!owner || owner.userId !== session.user.id) throw new Error("Unauthorized")

    try {
        // Tolerate AI-style JSON: number codes, "14,50 €" prices, category names, duplicates…
        const validated = menuJsonSchema.parse(normalizeMenuJson(json).menu)
        const result = { added: 0, updated: 0, recoded: [] as { name: string; from: string; to: string }[] }

        await prisma.$transaction(async (tx) => {
            if (mode === "replace") {
                await tx.bundleLine.deleteMany({ where: { bundle: { eventId } } })
                await tx.bundle.deleteMany({ where: { eventId } })
                await tx.menuItemOption.deleteMany({ where: { item: { eventId } } })
                await tx.menuItemImage.deleteMany({ where: { item: { eventId } } })
                await tx.menuItem.deleteMany({ where: { eventId } })
                await tx.category.deleteMany({ where: { eventId } })
            }

            // 1. Categories: when adding, a category with the same name (or key) is reused
            const existingCats = mode === "add" ? await tx.category.findMany({ where: { eventId, parentId: null } }) : []
            const usedKeys = new Set((mode === "add" ? await tx.category.findMany({ where: { eventId }, select: { key: true } }) : []).map((c) => c.key))
            let nextSort = existingCats.reduce((m, c) => Math.max(m, c.sort + 1), 0)
            const categoriesMap: Record<string, { id: string; name: string; type: string }> = {}
            for (const cat of validated.categories) {
                const found = existingCats.find((c) => sameName(c.name, cat.name)) ?? existingCats.find((c) => c.key === cat.id)
                if (found) {
                    categoriesMap[cat.id] = { id: found.id, name: found.name, type: found.type }
                    continue
                }
                let key = cat.id
                while (usedKeys.has(key)) key = `${key}-2`
                usedKeys.add(key)
                const created = await tx.category.create({
                    data: { eventId, key, name: cat.name, sort: mode === "add" ? nextSort++ : cat.sort, type: cat.type },
                })
                categoriesMap[cat.id] = { id: created.id, name: created.name, type: created.type }
            }

            // 2. Dishes
            const existingItems = mode === "add" ? await tx.menuItem.findMany({ where: { eventId }, select: { id: true, code: true, name: true } }) : []
            const takenItemCodes = new Set(existingItems.map((i) => i.code.toLowerCase()))
            for (const item of validated.items) {
                const cat = categoriesMap[item.categoryId]
                if (!cat) throw new Error(`Category link failed: Category ID "${item.categoryId}" not found in categories list.`)

                let code = item.code
                const clash = existingItems.find((i) => i.code.toLowerCase() === code.toLowerCase())
                const same = clash && sameName(clash.name, item.name) ? clash : null
                if (clash && !same) {
                    code = freeCode(code, takenItemCodes)
                    result.recoded.push({ name: item.name, from: item.code, to: code })
                }
                takenItemCodes.add(code.toLowerCase())

                const itemData = {
                    categoryId: cat.id,
                    code,
                    name: item.name,
                    description: item.description,
                    category: cat.name,
                    subCategory: item.subCategory,
                    price: item.price,
                    isVeg: item.diet?.veg || false,
                    isVegan: item.diet?.vegan || false,
                    isDrink: cat.type === "DRINK",
                    tags: item.tags || [],
                }

                let saved
                if (same) {
                    saved = await tx.menuItem.update({ where: { id: same.id }, data: itemData })
                    await tx.menuItemImage.deleteMany({ where: { itemId: same.id } })
                    await tx.menuItemOption.deleteMany({ where: { itemId: same.id } })
                    result.updated++
                } else {
                    saved = await tx.menuItem.create({ data: { eventId, ...itemData } })
                    result.added++
                }

                if (item.images && item.images.length > 0) {
                    await tx.menuItemImage.createMany({ data: item.images.map((url, i) => ({ itemId: saved.id, url, sort: i })) })
                }
                if (item.options && item.options.length > 0) {
                    await tx.menuItemOption.createMany({
                        data: item.options.map((opt) => ({ itemId: saved.id, label: opt.label, metaQty: opt.metaQty, price: opt.price })),
                    })
                }
            }

            // 3. Set menus, matched the same way
            const existingBundles = mode === "add" ? await tx.bundle.findMany({ where: { eventId }, select: { id: true, code: true, name: true } }) : []
            const takenBundleCodes = new Set(existingBundles.map((b) => b.code.toLowerCase()))
            for (const bundle of validated.bundles) {
                let code = bundle.code
                const clash = existingBundles.find((b) => b.code.toLowerCase() === code.toLowerCase())
                const same = clash && sameName(clash.name, bundle.name) ? clash : null
                if (clash && !same) {
                    code = freeCode(code, takenBundleCodes)
                    result.recoded.push({ name: bundle.name, from: bundle.code, to: code })
                }
                takenBundleCodes.add(code.toLowerCase())

                const data = { code, name: bundle.name, description: bundle.description, price: bundle.price }
                let bundleId: string
                if (same) {
                    await tx.bundle.update({ where: { id: same.id }, data })
                    await tx.bundleLine.deleteMany({ where: { bundleId: same.id } })
                    bundleId = same.id
                    result.updated++
                } else {
                    bundleId = (await tx.bundle.create({ data: { eventId, ...data } })).id
                    result.added++
                }
                const lines = (bundle.lines ?? []).map(bundleLine).filter((l) => l.label)
                if (lines.length > 0) await tx.bundleLine.createMany({ data: lines.map((l) => ({ bundleId, ...l })) })
            }

            // 4. Keep the imported JSON as a backup, and the restaurant name
            await tx.event.update({
                where: { id: eventId },
                data: {
                    menuJson: mode === "replace" ? (validated as any) : undefined,
                    restaurantName: validated.restaurant || undefined,
                },
            })
        }, { maxWait: 10_000, timeout: 120_000 })

        revalidatePath(`/admin/e/[slug]`, "page")
        return { success: true, ...result }
    } catch (error: any) {
        console.error("Import Error:", error)
        if (error.issues) {
            return { errorType: "SCHEMA", issues: error.issues }
        }
        return { errorType: "OTHER", message: error.message }
    }
}

export async function addMenuItem(eventId: string, data: any) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")

    let categoryId = data.categoryId
    let categoryName = data.category

    if (!categoryId) {
        // For manual add, we need a category. We'll find or create a "Manual" category.
        let category = await prisma.category.findFirst({
            where: { eventId, name: data.category }
        })

        if (!category) {
            category = await prisma.category.create({
                data: {
                    eventId,
                    key: slugify(data.category),
                    name: data.category,
                }
            })
        }
        categoryId = category.id
        categoryName = category.name
    } else {
        const cat = await prisma.category.findUnique({
            where: { id: categoryId },
            include: { parent: true } as any
        })
        if (cat) {
            const c = cat as any
            if (c.parent) {
                categoryName = c.parent.name
                data.subCategory = c.name
            } else {
                categoryName = c.name
                data.subCategory = data.subCategory || null
            }
        }
    }

    const item = await prisma.menuItem.create({
        data: {
            ...data,
            price: parseFloat(data.price) || 0,
            eventId,
            categoryId,
            category: categoryName,
            subCategory: data.subCategory || null,
        },
    })

    revalidatePath(`/admin/e/[slug]`, "page")
    return item
}

export async function updateMenuItem(id: string, data: any) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")

    let categoryName = data.category
    let subCategory = data.subCategory

    if (data.categoryId) {
        const cat = await prisma.category.findUnique({
            where: { id: data.categoryId },
            include: { parent: true } as any
        })
        if (cat) {
            const c = cat as any
            if (c.parent) {
                categoryName = c.parent.name
                subCategory = c.name
            } else {
                categoryName = c.name
                subCategory = data.subCategory
            }
        }
    }

    const item = await prisma.menuItem.update({
        where: { id },
        data: {
            ...data,
            category: categoryName,
            price: data.price ? parseFloat(data.price) : undefined,
            subCategory: subCategory !== undefined ? subCategory : undefined
        },
    })

    revalidatePath(`/admin/e/[slug]`, "page")
    return item
}

export async function deleteMenuItem(id: string) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")

    await prisma.menuItem.delete({
        where: { id },
    })

    revalidatePath(`/admin/e/[slug]`, "page")
}

/** A set menu of an event the signed-in user owns, or an error. */
async function ownBundle(id: string) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")
    const bundle = await prisma.bundle.findUnique({
        where: { id },
        select: { id: true, eventId: true, event: { select: { userId: true, slug: true } } },
    })
    if (!bundle || bundle.event.userId !== session.user.id) throw new Error("Unauthorized")
    return bundle
}

export async function updateBundle(
    id: string,
    data: { code?: string; name?: string; description?: string | null; price?: number; isHidden?: boolean; courses?: string[] }
) {
    const bundle = await ownBundle(id)

    const code = data.code?.trim()
    const name = data.name?.trim()
    if (code === "" || name === "") return { error: "A set menu needs a code and a name." }
    if (data.price !== undefined && (!Number.isFinite(data.price) || data.price < 0)) return { error: "The price isn’t a number." }
    if (code) {
        const taken = await prisma.bundle.findFirst({ where: { eventId: bundle.eventId, code, NOT: { id } }, select: { id: true } })
        if (taken) return { error: `Another set menu already uses the code ${code}.` }
    }

    await prisma.$transaction(async (tx) => {
        await tx.bundle.update({
            where: { id },
            data: {
                code,
                name,
                description: data.description === undefined ? undefined : data.description?.trim() || null,
                price: data.price,
                isHidden: data.isHidden,
            },
        })
        if (data.courses) {
            await tx.bundleLine.deleteMany({ where: { bundleId: id } })
            const lines = data.courses.map((c) => c.trim()).filter(Boolean).map(bundleLine)
            if (lines.length > 0) await tx.bundleLine.createMany({ data: lines.map((l) => ({ bundleId: id, ...l })) })
        }
    })

    revalidatePath(`/admin/e/[slug]`, "page")
    revalidatePath(`/e/${bundle.event.slug}`, "page")
    return { success: true }
}

export async function deleteBundle(id: string) {
    const bundle = await ownBundle(id)
    // Orders keep their rows; the set menu is just no longer on the menu
    await prisma.$transaction([
        prisma.orderItem.updateMany({ where: { bundleId: id }, data: { bundleId: null } }),
        prisma.bundleLine.deleteMany({ where: { bundleId: id } }),
        prisma.bundle.delete({ where: { id } }),
    ])
    revalidatePath(`/admin/e/[slug]`, "page")
    revalidatePath(`/e/${bundle.event.slug}`, "page")
}

export async function deleteAllMenuItems(eventId: string) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")

    await prisma.$transaction([
        prisma.bundleLine.deleteMany({ where: { bundle: { eventId } } }),
        prisma.bundle.deleteMany({ where: { eventId } }),
        prisma.menuItemOption.deleteMany({ where: { item: { eventId } } }),
        prisma.menuItemImage.deleteMany({ where: { item: { eventId } } }),
        prisma.menuItem.deleteMany({ where: { eventId } }),
        prisma.category.deleteMany({ where: { eventId } }),
    ])

    revalidatePath(`/admin/e/[slug]`, "page")
}

export async function deleteCategory(eventId: string, categoryName: string) {
    const session = await auth()
    if (!session?.user?.id) throw new Error("Unauthorized")

    await prisma.$transaction(async (tx) => {
        // Delete all items in this category or subcategory
        await tx.menuItem.deleteMany({
            where: {
                eventId,
                OR: [
                    { category: categoryName },
                    { subCategory: categoryName }
                ]
            }
        })

        // Also delete the category record if it exists
        await tx.category.deleteMany({
            where: {
                eventId,
                name: categoryName
            }
        })
    })

    revalidatePath(`/admin/e/[slug]`, "page")
}
