"use client"

import { useState, useRef, useEffect, useMemo, Fragment } from "react"
import { Bundle, BundleLine, MenuItem } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Plus, Trash2, Pencil, Search, FileUp, AlertCircle, Eye, EyeOff, Copy, X, Sparkles } from "lucide-react"
import { deleteMenuItem, deleteAllMenuItems, addMenuItem, updateMenuItem, importMenuFromJson, getMenuJson, updateBundle, deleteBundle, deleteCategory as deleteCategoryFromMenu } from "@/app/actions/menu"
import { getCategories, updateCategory, createCategory, deleteCategory } from "@/app/actions/category"
import { extractTextFromPDF } from "@/app/actions/pdf"
import { menuJsonSchema } from "@/lib/validations"
import { AI_MENU_PROMPT, countLabel, menuJsonToText, menuTextToJson, normalizeMenuJson, parseMenuJson, type NormalizedMenu } from "@/lib/menu-import"
import { readMenuPhotos, unsupportedPhoto } from "@/lib/ocr"
import { readMenuWithAi } from "@/lib/menu-ai-client"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { CategoryManager } from "./category-manager"
import { DeleteCategoryDialog } from "./delete-category-dialog"

interface MenuTabProps {
    eventId: string
    initialItems: MenuItem[]
    initialBundles: (Bundle & { lines: BundleLine[] })[]
    initialMenuJson: any
}

export function MenuTab({ eventId, initialItems, initialBundles, initialMenuJson }: MenuTabProps) {
    const [items, setItems] = useState<MenuItem[]>(initialItems)
    const [importText, setImportText] = useState("")
    const [isImporting, setIsImporting] = useState(false)
    const [searchTerm, setSearchTerm] = useState("")
    const [deletePass, setDeletePass] = useState("")
    const [isBulkImportOpen, setIsBulkImportOpen] = useState(false)
    const [isManageCatsOpen, setIsManageCatsOpen] = useState(false)
    const [selectedCategoryId, setSelectedCategoryId] = useState<string | undefined>()
    const [isAddOpen, setIsAddOpen] = useState(false)
    const [isDeletingAll, setIsDeletingAll] = useState(false)
    const [bulkMode, setBulkMode] = useState<"text" | "json">("text") // how importText is parsed
    const [importTab, setImportTab] = useState<"ai" | "json">("ai")
    // With a menu already there, importing adds to it unless the host picks "Replace"
    const [importMode, setImportMode] = useState<"add" | "replace">("add")
    const [validationErrors, setValidationErrors] = useState<any[]>([])
    // The same menu as text and as JSON, made when switching tabs, so switching back gives the
    // exact original again. `base` is the one the user had first.
    const [converted, setConverted] = useState<{ text: string; json: string; base: "text" | "json"; dropped: string[] } | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const photoInputRef = useRef<HTMLInputElement>(null)
    const [readingStatus, setReadingStatus] = useState<string | null>(null)
    const jsonInputRef = useRef<HTMLInputElement>(null)
    const aiInputRef = useRef<HTMLInputElement>(null)

    // Deletion states
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
    const [catToDelete, setCatToDelete] = useState<any>(null)

    const router = useRouter()

    useEffect(() => {
        setItems(initialItems)
    }, [initialItems])

    const [allCategories, setAllCategories] = useState<any[]>([])

    const fetchCats = async () => {
        const cats = await getCategories(eventId)
        setAllCategories(cats)
    }

    useEffect(() => {
        fetchCats()
    }, [])

    useEffect(() => {
        if (isManageCatsOpen || isAddOpen) fetchCats()
    }, [isManageCatsOpen, isAddOpen])

    // Manual item form state
    const [editingItem, setEditingItem] = useState<Partial<MenuItem> | null>(null)
    const [formData, setFormData] = useState({
        code: "",
        name: "",
        category: "General",
        categoryId: "",
        subCategory: "",
        price: "",
        description: "",
        isVeg: false,
        isVegan: false,
        isDrink: false
    })

    const handleAddOrUpdate = async () => {
        try {
            if (editingItem?.id) {
                await updateMenuItem(editingItem.id, formData)
                toast.success("Item updated")
            } else {
                await addMenuItem(eventId, formData)
                toast.success("Item added")
            }
            setIsAddOpen(false)
            setEditingItem(null)
            router.refresh()
        } catch (error) {
            toast.error("Failed to save item")
        }
    }

    const startEdit = async (item: any) => {
        setEditingItem(item)

        // Fetch categories first if they aren't loaded yet
        let currentCats = allCategories
        if (currentCats.length === 0) {
            currentCats = await getCategories(eventId)
            setAllCategories(currentCats)
        }

        const cat = currentCats.find(c => c.id === item.categoryId)
        let categoryId = item.categoryId
        let subCategory = item.subCategory

        if (cat && cat.parentId) {
            // This is a subcategory, so Category selector should show parent, 
            // and Subcategory selector should show this category's name.
            categoryId = cat.parentId
            subCategory = cat.name
        }

        setFormData({
            code: item.code,
            name: item.name,
            category: item.category,
            categoryId: categoryId || "",
            subCategory: subCategory || "",
            price: item.price?.toString() || "",
            description: item.description || "",
            isVeg: item.isVeg,
            isVegan: item.isVegan,
            isDrink: item.isDrink
        })
        setIsAddOpen(true)
    }

    const handleDeleteAll = async () => {
        if (deletePass !== "DELETE") {
            toast.error("Invalid confirmation text")
            return
        }
        setIsDeletingAll(true)
        try {
            await deleteAllMenuItems(eventId)
            setItems([])
            toast.success("All items, categories and bundles deleted")
            setDeletePass("")
        } catch (error) {
            toast.error("Failed to delete everything")
        } finally {
            setIsDeletingAll(false)
        }
    }

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = "" // allow choosing the same file again
        if (!file) return

        setIsImporting(true)
        setReadingStatus("Reading the PDF…")
        const formData = new FormData()
        formData.append("file", file)

        try {
            const text = await extractTextFromPDF(formData)
            if (!text.replace(/--\s*\d+\s*of\s*\d+\s*--/g, "").trim()) {
                toast.error("This PDF is a scan with no text in it. Use “Choose PDF or photos” above: the AI can read scans.")
                return
            }
            setImportText(text)
            setConverted(null)
            setBulkMode("text")
            setImportTab("ai")
            toast.success("Text pulled from the PDF. Check it, then import.")
        } catch (error) {
            toast.error("Couldn’t read that PDF")
        } finally {
            setIsImporting(false)
            setReadingStatus(null)
        }
    }

    const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ""
        if (files.length === 0) return

        if (files.some(unsupportedPhoto)) {
            toast.error("iPhone HEIC photos can’t be read here. Export them as JPG, or set the camera to “Most compatible”.")
            return
        }

        setIsImporting(true)
        try {
            const text = await readMenuPhotos(files, setReadingStatus)
            if (!text.trim()) {
                toast.error("Couldn’t find any text in that photo. Try a sharper, straight-on shot.")
                return
            }
            // Each new batch of photos is added below what's already there
            setImportText((prev) => (prev.trim() && bulkMode === "text" ? `${prev.trim()}\n\n${text}` : text))
            setConverted(null)
            setBulkMode("text")
            setImportTab("ai")
            const found = menuTextToJson(text)
            toast.success(found.items.length + found.bundles.length > 0
                ? `Read ${countLabel(found.items.length, found.bundles.length)} from the ${files.length === 1 ? "photo" : "photos"}. Check the text, then import.`
                : "Text read from the photo. Check it, then import.")
        } catch (error) {
            console.error("Photo reading failed:", error)
            toast.error("Couldn’t read the photo. Check your connection and try again.")
        } finally {
            setIsImporting(false)
            setReadingStatus(null)
        }
    }

    /** Reads PDFs (their text) and photos (OCR in the browser) without the AI. Returns "" if nothing was found. */
    const readWithoutAi = async (files: File[]) => {
        const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name)
        const pdfs = files.filter(isPdf)
        const photos = files.filter((f) => !isPdf(f) && !unsupportedPhoto(f))
        const texts: string[] = []
        for (let i = 0; i < pdfs.length; i++) {
            setReadingStatus(pdfs.length > 1 ? `Reading PDF ${i + 1} of ${pdfs.length}…` : "Reading the PDF…")
            const formData = new FormData()
            formData.append("file", pdfs[i])
            const text = await extractTextFromPDF(formData)
            // A scanned PDF has no text layer, only page markers like "-- 1 of 2 --"
            if (text.replace(/--\s*\d+\s*of\s*\d+\s*--/g, "").trim()) texts.push(text.trim())
        }
        if (photos.length > 0) texts.push((await readMenuPhotos(photos, setReadingStatus)).trim())
        return texts.filter(Boolean).join("\n\n")
    }

    const handleAiUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ""
        if (files.length === 0) return

        setIsImporting(true)
        setValidationErrors([])
        try {
            const result = await readMenuWithAi(files, setReadingStatus)
            if (result.ok) {
                setImportText(result.json)
                setConverted(null)
                setBulkMode("json")
                setImportTab("ai")
                toast.success("Menu read. Check the dishes, then import.")
                return
            }
            if (!result.fallback) {
                toast.error(result.error, { duration: 8000 })
                return
            }

            // The free AI is busy, out of quota or not set up: read the files on this device instead
            setReadingStatus("The AI is busy, reading the menu on this device instead…")
            let text = ""
            try {
                text = await readWithoutAi(files)
            } catch (error) {
                console.error("Reading without AI failed:", error)
            }
            if (!text) {
                toast.error(`${result.error} Reading it on this device found no text either: try sharper photos, or try the AI again in a minute.`, { duration: 10000 })
                return
            }
            setImportText(text)
            setConverted(null)
            setBulkMode("text")
            setImportTab("ai")
            const found = menuTextToJson(text)
            const what = found.items.length + found.bundles.length > 0 ? countLabel(found.items.length, found.bundles.length) : "the text"
            toast.warning(`The AI is busy, so the menu was read on this device instead: found ${what}. Check the text, then import, or try the AI again in a minute.`, { duration: 10000 })
        } finally {
            setIsImporting(false)
            setReadingStatus(null)
        }
    }

    const handleJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        e.target.value = "" // allow choosing the same file again
        if (file.size > 5 * 1024 * 1024) {
            toast.error("That file is over 5 MB. Is it the right one?")
            return
        }
        const reader = new FileReader()
        reader.onload = (event) => {
            if (typeof event.target?.result === "string") {
                setImportText(event.target.result)
                setConverted(null)
                setBulkMode("json")
                setImportTab("json")
                setValidationErrors([])
                toast.success(`Loaded ${file.name}`)
            }
        }
        reader.onerror = () => toast.error("Couldn’t read that file")
        reader.readAsText(file)
    }

    const validateJson = () => {
        setValidationErrors([])
        try {
            const parsed = JSON.parse(importText)
            const result = menuJsonSchema.safeParse(parsed)
            if (!result.success) {
                setValidationErrors(result.error.issues)
                toast.error("Schema validation failed")
                return false
            }
            toast.success("JSON is valid!")
            return parsed
        } catch (e: any) {
            setValidationErrors([{ path: ["json"], message: e.message }])
            toast.error("JSON parse failed")
            return false
        }
    }

    const handleCopyJson = () => {
        navigator.clipboard.writeText(importText)
        toast.success(bulkMode === "json" ? "JSON copied" : "Menu text copied")
    }

    const handleImport = async () => {
        if (!importText.trim()) return
        setIsImporting(true)
        setValidationErrors([])

        const mode = hasMenu ? importMode : "replace"
        const imported = (answer: Awaited<ReturnType<typeof importMenuFromJson>>, dishes: number, sets: number) => {
            const res = "added" in answer ? answer : { added: dishes + sets, updated: 0, recoded: [] }
            if (mode === "replace") {
                toast.success(`Imported ${countLabel(dishes, sets)}`)
            } else {
                const added = res.added ?? 0
                toast.success(`Added ${added} to the menu${res.updated ? `, updated ${res.updated} that ${res.updated === 1 ? "was" : "were"} already on it` : ""}`, {
                    description: res.recoded?.length
                        ? `Codes already used, so given new ones: ${res.recoded.slice(0, 4).map((r) => `${r.name} ${r.from} → ${r.to}`).join(", ")}${res.recoded.length > 4 ? ` and ${res.recoded.length - 4} more` : ""}.`
                        : undefined,
                    duration: res.recoded?.length ? 10000 : 4000,
                })
            }
            setImportText("")
            setConverted(null)
            setIsBulkImportOpen(false)
            router.refresh()
        }

        // Text made from JSON and not changed since: import the JSON, which keeps sizes and diet labels
        const fromJson = bulkMode === "text" && converted?.base === "json" && importText === converted.text
        const jsonText = fromJson ? converted.json : importText

        try {
            if (bulkMode === "json" || fromJson) {
                const parsed = parseMenuJson(jsonText)
                if (!parsed.ok) {
                    setValidationErrors([{ path: ["json"], message: parsed.error }])
                    toast.error("Couldn’t read the JSON")
                    return
                }
                const res = await importMenuFromJson(eventId, parsed.data, mode)

                if (res.errorType === "SCHEMA") {
                    setValidationErrors(res.issues)
                    toast.error("Some fields don’t match the menu format")
                } else if (res.errorType) {
                    toast.error(res.message || "Import failed")
                } else {
                    const menu = normalizeMenuJson(parsed.data).menu
                    imported(res, menu.items.length, menu.bundles.length)
                }
            } else {
                const json = menuTextToJson(importText)
                if (json.items.length === 0 && json.bundles.length === 0) {
                    toast.error("No dishes found. Put one dish per line, like “101. Butter Chicken 14,50”.")
                    return
                }

                const res = await importMenuFromJson(eventId, json, mode)
                if (res.errorType) {
                    toast.error(res.message || "Import failed")
                } else {
                    imported(res, json.items.length, json.bundles.length)
                }
            }
        } catch (error: any) {
            toast.error(error.message || "Import failed")
        } finally {
            setIsImporting(false)
        }
    }

    const loadSavedJson = async () => {
        setIsImporting(true)
        try {
            const json = await getMenuJson(eventId)
            if (json) {
                setImportText(JSON.stringify(json, null, 2))
                setConverted(null)
                setBulkMode("json")
                setImportTab("json")
                toast.success("Loaded saved JSON")
            } else {
                toast.info("No saved JSON found")
            }
        } catch (error) {
            toast.error("Failed to load saved JSON")
        } finally {
            setIsImporting(false)
        }
    }

    const handleDelete = async (id: string) => {
        if (confirm("Delete this item?")) {
            await deleteMenuItem(id)
            setItems(items.filter(i => i.id !== id))
            toast.success("Item deleted")
        }
    }

    const handleDeleteCategory = async (categoryName: string) => {
        const cat = allCategories.find(c => c.name === categoryName)
        if (!cat) return
        setCatToDelete(cat)
        setIsDeleteDialogOpen(true)
    }

    const onConfirmDeleteCategory = async (deleteAllItems: boolean) => {
        if (!catToDelete) return

        try {
            await deleteCategory(catToDelete.id, deleteAllItems)
            toast.success(deleteAllItems ? "Category and items deleted" : "Category deleted, items reassigned")
            setIsDeleteDialogOpen(false)
            setCatToDelete(null)
            router.refresh()
            // Refresh counts/grouping locally if needed, or fetchCats
            fetchCats()
        } catch (error) {
            toast.error("Failed to delete category")
        }
    }

    const filteredItems = items.filter(item =>
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.category.toLowerCase().includes(searchTerm.toLowerCase())
    )

    // Group items by category and then by subcategory
    const groupedItems = filteredItems.reduce((acc: Record<string, Record<string, MenuItem[]>>, item: any) => {
        const cat = item.category || "All"
        const sub = item.subCategory || "None"
        if (!acc[cat]) acc[cat] = {}
        if (!acc[cat][sub]) acc[cat][sub] = []
        acc[cat][sub].push(item)
        return acc
    }, {})

    const categories = Object.keys(groupedItems).sort((a, b) => {
        if (a === "All") return 1
        if (b === "All") return -1
        return a.localeCompare(b)
    })

    const [activeCat, setActiveCat] = useState<string | null>(null)

    // Live check of what the import will do
    const jsonCheck = useMemo(() => {
        if (bulkMode !== "json" || !importText.trim()) return null
        const parsed = parseMenuJson(importText)
        if (!parsed.ok) return { ok: false as const, error: parsed.error }
        const { menu, warnings } = normalizeMenuJson(parsed.data)
        const result = menuJsonSchema.safeParse(menu)
        if (!result.success) {
            const issue = result.error.issues[0]
            return { ok: false as const, error: `${issue.path.join(".")}: ${issue.message}` }
        }
        if (menu.items.length === 0 && menu.bundles.length === 0) {
            return { ok: false as const, error: "No dishes found. The JSON needs an \"items\" list." }
        }
        return { ok: true as const, menu, items: menu.items.length, categories: menu.categories.length, bundles: menu.bundles.length, warnings, repaired: parsed.repaired }
    }, [bulkMode, importText])

    // Dishes and set menus found in the text, e.g. "3 dishes and 1 set menu"
    const textFound = useMemo(() => {
        if (bulkMode !== "text" || !importText.trim()) return { total: 0, label: "" }
        const { items, bundles } = menuTextToJson(importText)
        return { total: items.length + bundles.length, label: countLabel(items.length, bundles.length) }
    }, [bulkMode, importText])
    const textCount = textFound.total

    const hasMenu = items.length + initialBundles.length > 0
    const found = bulkMode === "json" ? (jsonCheck?.ok ? countLabel(jsonCheck.items, jsonCheck.bundles) : "") : textCount > 0 ? textFound.label : ""
    const importLabel = !hasMenu
        ? found ? `Import ${found}` : "Import"
        : importMode === "add"
            ? found ? `Add ${found}` : "Add to menu"
            : found ? `Replace menu with ${found}` : "Replace menu"

    // The JSON tab shows the menu as JSON, the other tab as text: switching tabs converts it
    const switchImportTab = (tab: "ai" | "json") => {
        if (tab === importTab) return
        setValidationErrors([])
        if (!importText.trim()) {
            setImportTab(tab)
            setBulkMode(tab === "json" ? "json" : "text")
            return
        }

        if (tab === "json" && bulkMode === "text") {
            if (converted && importText === converted.text) {
                setImportText(converted.json)
            } else {
                const menu = menuTextToJson(importText)
                if (menu.items.length + menu.bundles.length === 0) {
                    toast.error("No dishes found in the text yet, so there’s nothing to turn into JSON.")
                    return
                }
                const json = JSON.stringify(menu, null, 2)
                setConverted({ text: importText, json, base: "text", dropped: [] })
                setImportText(json)
            }
            setBulkMode("json")
        } else if (tab === "ai" && bulkMode === "json") {
            if (converted && importText === converted.json) {
                setImportText(converted.text)
            } else {
                const parsed = parseMenuJson(importText)
                if (!parsed.ok) {
                    toast.error("Fix the JSON first, then switch: it can’t be read yet.")
                    return
                }
                const { text, dropped } = menuJsonToText(normalizeMenuJson(parsed.data).menu)
                setConverted({ text, json: importText, base: "json", dropped })
                setImportText(text)
            }
            setBulkMode("text")
        }
        setImportTab(tab)
    }

    // After the AI (or a JSON file) fills in the menu, the AI tab shows the dishes instead of raw JSON
    const showPreview = importTab === "ai" && bulkMode === "json" && importText.trim() !== ""

    const copyPrompt = async () => {
        try {
            await navigator.clipboard.writeText(AI_MENU_PROMPT)
            toast.success("Prompt copied. Paste it into your AI assistant with the menu PDF.")
        } catch {
            toast.error("Couldn’t copy the prompt")
        }
    }

    const findCat = (name: string) => allCategories.find(c => c.name === name && !c.parentId) ?? allCategories.find(c => c.name === name)
    const findSub = (name: string) => allCategories.find(c => c.name.toLowerCase() === name.toLowerCase() && c.parentId)

    const toggleCategory = async (cat: any, label: string, kind: "Category" | "Subcategory") => {
        if (!cat) return
        await updateCategory(cat.id, { isHidden: !cat.isHidden })
        fetchCats()
        toast.success(`${kind} “${label}” ${!cat.isHidden ? "hidden from guests" : "visible to guests"}`)
    }

    const toggleItem = async (item: any) => {
        await updateMenuItem(item.id, { isHidden: !item.isHidden })
        router.refresh()
        toast.success(`“${item.name}” ${!item.isHidden ? "hidden from guests" : "visible to guests"}`)
    }

    // Set menus
    type BundleRow = MenuTabProps["initialBundles"][number]
    const [editingBundle, setEditingBundle] = useState<BundleRow | null>(null)
    const [bundleForm, setBundleForm] = useState({ code: "", name: "", description: "", price: "", courses: "" })
    const [isSavingBundle, setIsSavingBundle] = useState(false)

    const startEditBundle = (b: BundleRow) => {
        setEditingBundle(b)
        setBundleForm({
            code: b.code,
            name: b.name,
            description: b.description ?? "",
            price: b.price.toFixed(2),
            courses: b.lines.map((l) => (l.qty > 1 ? `${l.qty}x ${l.label}` : l.label)).join("\n"),
        })
    }

    const priceDigits = bundleForm.price.replace(",", ".").replace(/[^\d.]/g, "")
    const bundlePrice = priceDigits ? Number(priceDigits) : NaN
    const bundleFormOk = bundleForm.code.trim() !== "" && bundleForm.name.trim() !== "" && Number.isFinite(bundlePrice)

    const saveBundle = async () => {
        if (!editingBundle || !bundleFormOk) return
        setIsSavingBundle(true)
        try {
            const res = await updateBundle(editingBundle.id, {
                code: bundleForm.code,
                name: bundleForm.name,
                description: bundleForm.description,
                price: bundlePrice,
                courses: bundleForm.courses.split("\n"),
            })
            if (res.error) {
                toast.error(res.error)
                return
            }
            toast.success("Set menu updated")
            setEditingBundle(null)
            router.refresh()
        } catch {
            toast.error("Couldn’t save the set menu")
        } finally {
            setIsSavingBundle(false)
        }
    }

    const toggleBundle = async (b: BundleRow) => {
        try {
            const res = await updateBundle(b.id, { isHidden: !b.isHidden })
            if (res.error) return void toast.error(res.error)
            router.refresh()
            toast.success(`“${b.name}” ${!b.isHidden ? "hidden from guests" : "visible to guests"}`)
        } catch {
            toast.error("Couldn’t change the set menu")
        }
    }

    const removeBundle = async (b: BundleRow) => {
        if (!confirm(`Delete the set menu “${b.name}”? Orders already placed stay.`)) return
        try {
            await deleteBundle(b.id)
            router.refresh()
            toast.success("Set menu deleted")
        } catch {
            toast.error("Couldn’t delete the set menu")
        }
    }

    const openNewItem = () => {
        setEditingItem(null)
        setFormData({
            code: "", name: "", category: "General", categoryId: "", subCategory: "", price: "", description: "",
            isVeg: false, isVegan: false, isDrink: false
        })
        setIsAddOpen(true)
    }

    // Counts for the categories column use every item, not just search matches
    const categoryCounts = items.reduce((acc: Record<string, number>, item: any) => {
        const cat = item.category || "All"
        acc[cat] = (acc[cat] || 0) + 1
        return acc
    }, {})
    const columnCategories = Object.keys(categoryCounts).sort((a, b) => {
        if (a === "All") return 1
        if (b === "All") return -1
        return a.localeCompare(b)
    })
    const visibleCategories = activeCat ? categories.filter(c => c === activeCat) : categories
    // Set menus: shown above the dishes, hidden while a category is picked, filtered by the search box
    const courseText = (b: MenuTabProps["initialBundles"][number]) =>
        b.lines.map((l) => (l.qty > 1 ? `${l.qty}× ${l.label}` : l.label)).join(" · ")
    const shownBundles = activeCat ? [] : initialBundles.filter((b) => {
        const q = searchTerm.trim().toLowerCase()
        return !q || `${b.code} ${b.name} ${b.description ?? ""} ${courseText(b)}`.toLowerCase().includes(q)
    })

    const rowGrid = "grid grid-cols-[64px_minmax(0,1fr)_132px_84px_64px_84px] items-center gap-4 px-2"
    const iconBtn = "size-9 rounded-[10px] text-quiet hover:bg-secondary hover:text-ink"

    return (
        <div>
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex h-11 w-full max-w-[360px] items-center gap-2 rounded-xl bg-panel px-3.5">
                    <Search className="size-4 text-label" strokeWidth={1.8} aria-hidden="true" />
                    <input
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search dishes, codes or categories"
                        aria-label="Search menu"
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-label"
                    />
                </label>
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setIsBulkImportOpen(true)}>
                        <FileUp strokeWidth={1.6} />
                        Import menu
                    </Button>
                    <Button onClick={openNewItem}>
                        <Plus strokeWidth={1.8} />
                        Add item
                    </Button>
                </div>
            </div>

            <div className="mt-7 flex flex-col gap-8 lg:flex-row lg:items-start">
                {/* Categories column */}
                <aside className="w-full shrink-0 lg:sticky lg:top-6 lg:w-[200px]">
                    <div className="flex items-center justify-between px-2">
                        <span className="text-xs font-medium text-label">Categories</span>
                        <button
                            type="button"
                            onClick={() => { setSelectedCategoryId(undefined); setIsManageCatsOpen(true) }}
                            className="text-xs font-medium text-muted-foreground hover:text-ink"
                        >
                            Manage
                        </button>
                    </div>
                    <nav className="mt-2 flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible" aria-label="Filter by category">
                        <CategoryLink label="All items" count={items.length} active={activeCat === null} onClick={() => setActiveCat(null)} />
                        {columnCategories.map((cat) => (
                            <CategoryLink
                                key={cat}
                                label={cat}
                                count={categoryCounts[cat]}
                                hidden={!!findCat(cat)?.isHidden}
                                active={activeCat === cat}
                                onClick={() => setActiveCat(activeCat === cat ? null : cat)}
                            />
                        ))}
                    </nav>

                    {items.length + initialBundles.length > 0 && (
                        <Dialog onOpenChange={(open) => { if (!open) setDeletePass("") }}>
                            <DialogTrigger asChild>
                                <button type="button" className="mt-6 hidden px-2 text-xs font-medium text-muted-foreground hover:text-danger lg:block">
                                    Delete whole menu…
                                </button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-md">
                                <DialogHeader>
                                    <DialogTitle>Delete the whole menu?</DialogTitle>
                                    <DialogDescription>
                                        This removes every category, dish, option and bundle for this event. Orders already placed stay. This can’t be undone.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="flex flex-col gap-2">
                                    <Label htmlFor="delete-pass">Type DELETE to confirm</Label>
                                    <Input id="delete-pass" value={deletePass} onChange={(e) => setDeletePass(e.target.value)} placeholder="DELETE" autoComplete="off" />
                                </div>
                                <DialogFooter>
                                    <DialogClose asChild>
                                        <Button variant="ghost">Cancel</Button>
                                    </DialogClose>
                                    <Button variant="destructive" onClick={handleDeleteAll} disabled={isDeletingAll || deletePass !== "DELETE"}>
                                        {isDeletingAll ? "Deleting…" : "Delete menu"}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    )}
                </aside>

                {/* Items */}
                <div className="min-w-0 flex-1 overflow-x-auto">
                    <div className="min-w-[700px]">
                        <div className={cn(rowGrid, "border-b border-[#eaeae8] py-2.5 text-xs font-medium text-label")}>
                            <span>Code</span><span>Dish</span><span>Diet</span><span className="text-right">Price</span><span className="text-center">Visible</span><span />
                        </div>

                        {shownBundles.length > 0 && (
                            <section aria-label="Set menus">
                                <div className="flex items-center gap-2.5 px-2 pt-7 pb-2">
                                    <h3 className="text-[15px] font-medium">Set menus</h3>
                                    <span className="text-sm text-label">{shownBundles.length}</span>
                                </div>
                                {shownBundles.map((b) => (
                                    <div key={b.id} className={cn(rowGrid, "border-t border-hair py-3.5 text-sm")}>
                                        <span className="text-label">{b.code}</span>
                                        <div className="min-w-0">
                                            <div className={cn("font-medium", b.isHidden && "text-quiet")}>{b.name}</div>
                                            {b.description && <p className="mt-0.5 text-[13px] text-muted-foreground">{b.description}</p>}
                                            {b.lines.length > 0 && <p className="mt-0.5 text-[13px] text-muted-foreground">{courseText(b)}</p>}
                                        </div>
                                        <div className="flex flex-wrap gap-1"><DietTag>Set menu</DietTag></div>
                                        <span className="text-right font-medium">{`${b.price.toFixed(2)} €`}</span>
                                        <div className="flex justify-center">
                                            <Switch
                                                checked={!b.isHidden}
                                                onCheckedChange={() => toggleBundle(b)}
                                                aria-label={`Show ${b.name} to guests`}
                                            />
                                        </div>
                                        <div className="flex justify-end gap-0.5">
                                            <Button variant="ghost" size="icon" className={iconBtn} onClick={() => startEditBundle(b)} aria-label={`Edit ${b.name}`}>
                                                <Pencil className="size-4" strokeWidth={1.6} />
                                            </Button>
                                            <Button variant="ghost" size="icon" className={cn(iconBtn, "hover:bg-[#fbf1ef] hover:text-danger")} onClick={() => removeBundle(b)} aria-label={`Delete ${b.name}`}>
                                                <Trash2 className="size-4" strokeWidth={1.6} />
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </section>
                        )}

                        {items.length === 0 ? (
                            initialBundles.length > 0 ? null : <div className="px-2 py-16 text-center">
                                <p className="text-[15px] font-medium">No dishes yet</p>
                                <p className="mt-1 text-muted-foreground">Import a menu with an AI assistant, from a PDF or photos, or add dishes one by one.</p>
                                <div className="mt-5 flex justify-center gap-2">
                                    <Button variant="outline" onClick={() => setIsBulkImportOpen(true)}>Import menu</Button>
                                    <Button onClick={openNewItem}>Add item</Button>
                                </div>
                            </div>
                        ) : visibleCategories.length === 0 ? (
                            shownBundles.length > 0 ? null : <p className="px-2 py-10 text-muted-foreground">Nothing matches “{searchTerm}”.</p>
                        ) : (
                            visibleCategories.map((category) => {
                                const cat = findCat(category)
                                return (
                                    <section key={category} aria-label={category}>
                                        <div className="flex items-center justify-between gap-3 px-2 pt-7 pb-2">
                                            <div className="flex items-center gap-2.5">
                                                <h3 className={cn("text-[15px] font-medium", cat?.isHidden && "text-quiet")}>{category}</h3>
                                                <span className="text-sm text-label">{Object.values(groupedItems[category]).flat().length}</span>
                                                {cat?.isHidden && <HiddenTag />}
                                            </div>
                                            <GroupActions
                                                hidden={!!cat?.isHidden}
                                                onToggle={() => toggleCategory(cat, category, "Category")}
                                                onEdit={() => { setSelectedCategoryId(cat?.id); setIsManageCatsOpen(true) }}
                                                onDelete={() => handleDeleteCategory(category)}
                                                label={category}
                                            />
                                        </div>

                                        {Object.keys(groupedItems[category]).sort((a, b) => {
                                            if (a === "None") return 1
                                            if (b === "None") return -1
                                            return a.localeCompare(b)
                                        }).map((subCategory) => {
                                            const sub = subCategory !== "None" ? findSub(subCategory) : null
                                            return (
                                                <Fragment key={subCategory}>
                                                    {subCategory !== "None" && (
                                                        <div className="flex items-center justify-between gap-3 border-t border-hair px-2 pt-4 pb-1.5">
                                                            <div className="flex items-center gap-2 text-sm">
                                                                <span className={cn("text-muted-foreground", sub?.isHidden && "text-quiet")}>{subCategory}</span>
                                                                <span className="text-label">{groupedItems[category][subCategory].length}</span>
                                                                {sub?.isHidden && <HiddenTag />}
                                                            </div>
                                                            <GroupActions
                                                                hidden={!!sub?.isHidden}
                                                                onToggle={() => toggleCategory(sub, subCategory, "Subcategory")}
                                                                onEdit={() => { setSelectedCategoryId(sub?.id); setIsManageCatsOpen(true) }}
                                                                onDelete={() => handleDeleteCategory(subCategory)}
                                                                label={subCategory}
                                                            />
                                                        </div>
                                                    )}
                                                    {groupedItems[category][subCategory].map((item: any) => (
                                                        <div key={item.id} className={cn(rowGrid, "group border-t border-hair py-3.5 text-sm")}>
                                                            <span className="text-label">{item.code}</span>
                                                            <div className="min-w-0">
                                                                <div className={cn("font-medium", item.isHidden && "text-quiet")}>{item.name}</div>
                                                                {item.description && (
                                                                    <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{item.description}</p>
                                                                )}
                                                            </div>
                                                            <div className="flex flex-wrap gap-1">
                                                                {item.isVegan ? <DietTag tone="ok">Vegan</DietTag> : item.isVeg ? <DietTag tone="ok">Veg</DietTag> : null}
                                                                {item.isDrink && <DietTag>Drink</DietTag>}
                                                            </div>
                                                            <span className="text-right font-medium">{item.price ? `${item.price.toFixed(2)} €` : "—"}</span>
                                                            <div className="flex justify-center">
                                                                <Switch
                                                                    checked={!item.isHidden}
                                                                    onCheckedChange={() => toggleItem(item)}
                                                                    aria-label={`Show ${item.name} to guests`}
                                                                />
                                                            </div>
                                                            <div className="flex justify-end gap-0.5">
                                                                <Button variant="ghost" size="icon" className={iconBtn} onClick={() => startEdit(item)} aria-label={`Edit ${item.name}`}>
                                                                    <Pencil className="size-4" strokeWidth={1.6} />
                                                                </Button>
                                                                <Button variant="ghost" size="icon" className={cn(iconBtn, "hover:bg-[#fbf1ef] hover:text-danger")} onClick={() => handleDelete(item.id)} aria-label={`Delete ${item.name}`}>
                                                                    <Trash2 className="size-4" strokeWidth={1.6} />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </Fragment>
                                            )
                                        })}
                                    </section>
                                )
                            })
                        )}
                    </div>
                </div>
            </div>

            {/* Import */}
            <Dialog open={isBulkImportOpen} onOpenChange={setIsBulkImportOpen}>
                <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[760px]">
                    <DialogHeader className="border-b border-[#eeeeec] px-8 pt-7 pb-5 text-left">
                        <DialogTitle className="text-2xl">Import menu</DialogTitle>
                        <DialogDescription className="mt-1.5">
                            {hasMenu
                                ? "Add dishes to your menu, for example from another page of it, or replace the whole menu."
                                : "Bring in the whole menu at once."}
                        </DialogDescription>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                            <div role="radiogroup" aria-label="How to import" className="inline-flex gap-1 rounded-full bg-secondary p-1">
                                {([["ai", "Read with AI"], ["json", "JSON"]] as const).map(([value, label]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        role="radio"
                                        aria-checked={importTab === value}
                                        onClick={() => switchImportTab(value)}
                                        className={cn(
                                            "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors",
                                            importTab === value ? "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-[#555] hover:text-ink"
                                        )}
                                    >
                                        {value === "ai" && <Sparkles className="size-3.5 text-zest" strokeWidth={1.8} />}
                                        {label}
                                    </button>
                                ))}
                            </div>
                            {importText && (
                                <div className="flex gap-1">
                                    <Button variant="ghost" size="sm" onClick={handleCopyJson}>
                                        <Copy strokeWidth={1.6} /> Copy
                                    </Button>
                                    <Button variant="ghost" size="sm" onClick={() => { setImportText(""); setConverted(null) }}>
                                        <X strokeWidth={1.6} /> Clear
                                    </Button>
                                </div>
                            )}
                        </div>
                    </DialogHeader>

                    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-8 py-6">
                        {importTab === "ai" && (
                            <div className="rounded-2xl border border-zest/40 bg-white px-5 py-4">
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                    <div className="min-w-0 flex-1">
                                        <p className="flex items-center gap-1.5 font-medium">
                                            <Sparkles className="size-4 text-zest" strokeWidth={1.8} /> Upload the menu
                                        </p>
                                        <p className="mt-0.5 text-sm text-muted-foreground" aria-live="polite">
                                            {readingStatus ?? "A PDF or photos of the menu. The AI finds every dish, price and set menu for you to check. Free."}
                                        </p>
                                    </div>
                                    <Button onClick={() => aiInputRef.current?.click()} disabled={isImporting}>
                                        <Sparkles strokeWidth={1.6} />
                                        {readingStatus ? "Reading…" : "Choose PDF or photos"}
                                    </Button>
                                </div>
                                <p className="mt-3.5 border-t border-[#f0efe9] pt-3 text-[13px] text-muted-foreground">
                                    Without AI: read the text on this device from a{" "}
                                    <button type="button" className="font-medium text-ink underline underline-offset-2 hover:text-zest disabled:opacity-50" onClick={() => fileInputRef.current?.click()} disabled={isImporting}>PDF</button>
                                    {" "}or{" "}
                                    <button type="button" className="font-medium text-ink underline underline-offset-2 hover:text-zest disabled:opacity-50" onClick={() => photoInputRef.current?.click()} disabled={isImporting}>photos</button>
                                    {showPreview ? "." : ", or type the menu below."}
                                </p>
                                <input type="file" ref={aiInputRef} className="hidden" accept=".pdf,application/pdf,image/*,.heic,.heif" multiple onChange={handleAiUpload} />
                                <input type="file" ref={fileInputRef} className="hidden" accept=".pdf,application/pdf" onChange={handleFileUpload} />
                                <input type="file" ref={photoInputRef} className="hidden" accept="image/*" multiple onChange={handlePhotoUpload} />
                            </div>
                        )}

                        {importTab === "json" && (
                            <div className="rounded-2xl bg-panel px-5 py-4">
                                <p className="font-medium">Use your own AI assistant</p>
                                <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-sm text-muted-foreground">
                                    <li>Copy our prompt and give it to ChatGPT, Claude or Gemini with the restaurant’s PDF menu or photos of it.</li>
                                    <li>Paste its answer below, or save it as a .json file and upload it.</li>
                                </ol>
                                <div className="mt-3.5 flex flex-wrap gap-2">
                                    <Button variant="outline" size="sm" className="bg-white" onClick={copyPrompt}>
                                        <Copy strokeWidth={1.6} /> Copy AI prompt
                                    </Button>
                                    <Button variant="outline" size="sm" className="bg-white" onClick={() => jsonInputRef.current?.click()}>
                                        <FileUp strokeWidth={1.6} /> Upload .json file
                                    </Button>
                                    <Button variant="ghost" size="sm" onClick={loadSavedJson} disabled={isImporting}>
                                        Load current menu
                                    </Button>
                                </div>
                                <input type="file" ref={jsonInputRef} className="hidden" accept=".json,application/json,.txt,text/plain" onChange={handleJsonUpload} />
                            </div>
                        )}

                        {!showPreview && (
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="import-text">{importTab === "ai" ? "Menu text" : "Menu JSON"}</Label>
                                <Textarea
                                    id="import-text"
                                    placeholder={importTab === "ai" ? "One dish per line. A line without a price starts a new category, e.g.\nMains\n101. Butter Chicken 14,50 €\n102. Naan 2,50" : "Paste the AI’s answer here. Extra text or ``` around the JSON is fine."}
                                    className="min-h-[300px] resize-none bg-panel font-mono text-xs leading-relaxed"
                                    value={importText}
                                    onChange={(e) => {
                                        setImportText(e.target.value)
                                        if (importTab === "ai") setBulkMode("text")
                                    }}
                                />
                            </div>
                        )}

                        {bulkMode === "json" && jsonCheck && (
                            jsonCheck.ok ? (
                                <div className="rounded-2xl bg-ok-bg px-5 py-3.5 text-sm text-ok" role="status">
                                    <p className="font-medium">
                                        {jsonCheck.items === 0
                                            ? `Ready: ${countLabel(0, jsonCheck.bundles)}`
                                            : `Ready: ${countLabel(jsonCheck.items, 0)} in ${jsonCheck.categories} ${jsonCheck.categories === 1 ? "category" : "categories"}${jsonCheck.bundles > 0 ? `, ${countLabel(0, jsonCheck.bundles)}` : ""}`}
                                    </p>
                                    {jsonCheck.repaired && <p className="mt-0.5">Tidied up the AI’s formatting so it can be read.</p>}
                                    {jsonCheck.warnings.length > 0 && (
                                        <details className="mt-1.5">
                                            <summary className="cursor-pointer">{jsonCheck.warnings.length} {jsonCheck.warnings.length === 1 ? "thing" : "things"} to check</summary>
                                            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13px]">
                                                {jsonCheck.warnings.slice(0, 20).map((w, i) => <li key={i}>{w}</li>)}
                                                {jsonCheck.warnings.length > 20 && <li>…and {jsonCheck.warnings.length - 20} more</li>}
                                            </ul>
                                        </details>
                                    )}
                                </div>
                            ) : (
                                <div className="rounded-2xl border border-danger-line px-5 py-3.5 text-sm" role="alert">
                                    <p className="font-medium text-danger">Can’t read this yet</p>
                                    <p className="mt-0.5 text-muted-foreground">{jsonCheck.error}</p>
                                </div>
                            )
                        )}
                        {showPreview && jsonCheck?.ok && (
                            <ImportPreview menu={jsonCheck.menu} onEdit={() => switchImportTab("json")} />
                        )}
                        {showPreview && jsonCheck && !jsonCheck.ok && (
                            <Button variant="outline" className="self-start" onClick={() => switchImportTab("json")}>Fix it in the JSON tab</Button>
                        )}
                        {bulkMode === "text" && importText.trim() && (
                            <p className={cn("text-sm", textCount > 0 ? "text-ok" : "text-muted-foreground")} role="status">
                                {textCount > 0
                                    ? `Found ${textFound.label}. Check the text, then import.`
                                    : "No dishes found yet. Each dish needs a code, a name and a price on one line."}
                            </p>
                        )}
                        {bulkMode === "text" && converted?.base === "json" && converted.dropped.length > 0 && (
                            <p className="text-[13px] text-muted-foreground">
                                {importText === converted.text
                                    ? `The text doesn’t show ${listJoin(converted.dropped)}, but they’re kept: importing now uses the JSON.`
                                    : `Your edits are imported from the text, which has no ${listJoin(converted.dropped)}. To keep them, make the changes in the JSON tab.`}
                            </p>
                        )}

                        {validationErrors.length > 0 && (
                            <div className="rounded-2xl border border-danger-line px-5 py-4" role="alert">
                                <p className="flex items-center gap-2 text-sm font-medium text-danger">
                                    <AlertCircle className="size-4" strokeWidth={1.8} />
                                    {validationErrors.length} {validationErrors.length === 1 ? "problem" : "problems"} in the JSON
                                </p>
                                <ul className="mt-2.5 flex max-h-40 flex-col gap-1.5 overflow-y-auto text-[13px]">
                                    {validationErrors.map((err, idx) => (
                                        <li key={idx} className="flex gap-2">
                                            <code className="shrink-0 rounded bg-[#fbf1ef] px-1.5 text-danger">{err.path.join(".") || "root"}</code>
                                            <span className="text-muted-foreground">{err.message}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>

                    <DialogFooter className="items-center border-t border-[#eeeeec] px-8 py-5 sm:justify-between">
                        {hasMenu ? (
                            <div role="radiogroup" aria-label="What importing does" className="inline-flex gap-1 self-start rounded-full bg-secondary p-1 sm:self-auto">
                                {([["add", "Add to menu"], ["replace", "Replace menu"]] as const).map(([value, label]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        role="radio"
                                        aria-checked={importMode === value}
                                        onClick={() => setImportMode(value)}
                                        className={cn(
                                            "inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors",
                                            importMode === value ? "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-[#555] hover:text-ink"
                                        )}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        ) : <span />}
                        <div className="flex gap-2">
                            <Button variant="ghost" onClick={() => setIsBulkImportOpen(false)}>Cancel</Button>
                            <Button
                                onClick={handleImport}
                                disabled={isImporting || !importText.trim() || (bulkMode === "json" ? !jsonCheck?.ok : textCount === 0)}
                            >
                                {readingStatus
                                    ? "Reading…"
                                    : isImporting
                                    ? "Importing…"
                                    : importLabel}
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Add / edit item */}
            <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
                <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]">
                    <DialogHeader className="px-8 pt-7 pb-2 text-left">
                        <DialogTitle className="text-2xl">{editingItem ? "Edit dish" : "Add a dish"}</DialogTitle>
                    </DialogHeader>
                    <div className="flex flex-col gap-5 overflow-y-auto px-8 py-5">
                        <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-4">
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="item-code">Code</Label>
                                <Input id="item-code" value={formData.code} onChange={(e) => setFormData({ ...formData, code: e.target.value })} placeholder="101" />
                            </div>
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="item-name">Name</Label>
                                <Input id="item-name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="Butter Chicken" />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="flex flex-col gap-2">
                                <Label>Category</Label>
                                <Select
                                    value={formData.categoryId || "none"}
                                    onValueChange={(val) => {
                                        const cat = allCategories.find(c => c.id === val)
                                        setFormData({
                                            ...formData,
                                            categoryId: val === "none" ? "" : val,
                                            category: cat?.name || "General",
                                            subCategory: "" // Reset subcategory when main category changes
                                        })
                                    }}
                                >
                                    <SelectTrigger className="w-full" aria-label="Category">
                                        <SelectValue placeholder="Choose a category" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">Choose a category</SelectItem>
                                        {allCategories.filter(c => !c.parentId).map(cat => (
                                            <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex flex-col gap-2">
                                <Label>Subcategory</Label>
                                <Select
                                    value={allCategories.find(c => c.name === formData.subCategory && c.parentId === formData.categoryId)?.id || "none"}
                                    onValueChange={(val) => {
                                        if (val === "none") {
                                            setFormData({ ...formData, subCategory: "" })
                                        } else {
                                            const sub = allCategories.find(c => c.id === val)
                                            setFormData({ ...formData, categoryId: val, subCategory: sub?.name || "" })
                                        }
                                    }}
                                    disabled={!formData.categoryId}
                                >
                                    <SelectTrigger className="w-full" aria-label="Subcategory">
                                        <SelectValue placeholder="None" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">None</SelectItem>
                                        {allCategories.filter(c => c.parentId === formData.categoryId || (allCategories.find(pc => pc.id === formData.categoryId)?.parentId === null && c.parentId === formData.categoryId)).map(cat => (
                                            <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="item-desc">Description <span className="font-normal text-label">· optional</span></Label>
                            <Textarea id="item-desc" rows={3} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Tender chicken in a creamy tomato sauce" />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="item-price">Price (€)</Label>
                            <Input id="item-price" type="number" step="0.01" inputMode="decimal" className="max-w-[160px]" value={formData.price} onChange={(e) => setFormData({ ...formData, price: e.target.value })} placeholder="14.50" />
                        </div>
                        <fieldset className="flex flex-wrap gap-x-6 gap-y-3 rounded-2xl bg-panel px-5 py-4">
                            <legend className="sr-only">Diet and type</legend>
                            {([["isVeg", "Vegetarian"], ["isVegan", "Vegan"], ["isDrink", "Drink"]] as const).map(([key, label]) => (
                                <div key={key} className="flex items-center gap-2.5">
                                    <Checkbox
                                        id={key}
                                        checked={formData[key]}
                                        onCheckedChange={(c) => setFormData({ ...formData, [key]: !!c })}
                                        className="size-5 rounded-md bg-white"
                                    />
                                    <Label htmlFor={key} className="font-normal">{label}</Label>
                                </div>
                            ))}
                        </fieldset>
                    </div>
                    <DialogFooter className="border-t border-[#eeeeec] px-8 py-5">
                        <Button variant="ghost" onClick={() => setIsAddOpen(false)}>Cancel</Button>
                        <Button onClick={handleAddOrUpdate} disabled={!formData.name.trim()}>
                            {editingItem ? "Save changes" : "Add dish"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Edit set menu */}
            <Dialog open={editingBundle !== null} onOpenChange={(open) => { if (!open) setEditingBundle(null) }}>
                <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]">
                    <DialogHeader className="px-8 pt-7 pb-2 text-left">
                        <DialogTitle className="text-2xl">Edit set menu</DialogTitle>
                        <DialogDescription>Guests order it as one item at this price.</DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-5 overflow-y-auto px-8 py-5">
                        <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-4">
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="bundle-code">Code</Label>
                                <Input id="bundle-code" value={bundleForm.code} onChange={(e) => setBundleForm({ ...bundleForm, code: e.target.value })} placeholder="M1" />
                            </div>
                            <div className="flex flex-col gap-2">
                                <Label htmlFor="bundle-name">Name</Label>
                                <Input id="bundle-name" value={bundleForm.name} onChange={(e) => setBundleForm({ ...bundleForm, name: e.target.value })} placeholder="Ganesha Menu I" />
                            </div>
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="bundle-desc">Description <span className="font-normal text-label">· optional</span></Label>
                            <Input id="bundle-desc" value={bundleForm.description} onChange={(e) => setBundleForm({ ...bundleForm, description: e.target.value })} placeholder="Für 2 Personen" />
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="bundle-courses">Courses</Label>
                            <Textarea
                                id="bundle-courses"
                                rows={8}
                                value={bundleForm.courses}
                                onChange={(e) => setBundleForm({ ...bundleForm, courses: e.target.value })}
                                placeholder={"One course per line, e.g.\nPapadam\n2x Garlic Naan\nMango Eis oder Kulfi"}
                            />
                            <p className="text-[13px] text-muted-foreground">One per line. Write “2x Naan” for two of something.</p>
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="bundle-price">Price (€)</Label>
                            <Input id="bundle-price" inputMode="decimal" className="max-w-[160px]" value={bundleForm.price} onChange={(e) => setBundleForm({ ...bundleForm, price: e.target.value })} placeholder="59.90" />
                        </div>
                    </div>
                    <DialogFooter className="border-t border-[#eeeeec] px-8 py-5">
                        <Button variant="ghost" onClick={() => setEditingBundle(null)}>Cancel</Button>
                        <Button onClick={saveBundle} disabled={!bundleFormOk || isSavingBundle}>
                            {isSavingBundle ? "Saving…" : "Save changes"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <CategoryManager
                eventId={eventId}
                categories={allCategories}
                isOpen={isManageCatsOpen}
                onOpenChange={setIsManageCatsOpen}
                initialCategoryId={selectedCategoryId}
            />

            {catToDelete && (
                <DeleteCategoryDialog
                    isOpen={isDeleteDialogOpen}
                    onOpenChange={setIsDeleteDialogOpen}
                    categoryName={catToDelete.name}
                    isSubcategory={!!catToDelete.parentId}
                    parentName={allCategories.find(c => c.id === catToDelete.parentId)?.name}
                    onConfirm={onConfirmDeleteCategory}
                />
            )}
        </div>
    )
}

/** ["sizes", "diet labels", "photos"] → "sizes, diet labels and photos" */
function listJoin(words: string[]) {
    return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`
}

function CategoryLink({ label, count, active, hidden, onClick }: { label: string; count: number; active: boolean; hidden?: boolean; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={cn(
                "flex h-9 shrink-0 items-center justify-between gap-3 rounded-[10px] px-2.5 text-left text-sm transition-colors",
                active ? "bg-[#ededeb] font-medium text-ink" : "text-[#555] hover:bg-secondary hover:text-ink"
            )}
        >
            <span className={cn("flex min-w-0 items-center gap-1.5 truncate", hidden && "text-quiet")}>
                {hidden && <EyeOff className="size-3.5 shrink-0" strokeWidth={1.6} aria-label="Hidden" />}
                <span className="truncate">{label}</span>
            </span>
            <span className="text-xs text-label">{count}</span>
        </button>
    )
}

function HiddenTag() {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
            <EyeOff className="size-3" strokeWidth={1.8} aria-hidden="true" /> Hidden
        </span>
    )
}

function DietTag({ tone, children }: { tone?: "ok"; children: React.ReactNode }) {
    return (
        <span className={cn(
            "inline-flex items-center rounded-full px-2 py-0.5 text-xs",
            tone === "ok" ? "bg-ok-bg text-ok" : "bg-secondary text-muted-foreground"
        )}>
            {children}
        </span>
    )
}

function GroupActions({ hidden, onToggle, onEdit, onDelete, label }: { hidden: boolean; onToggle: () => void; onEdit: () => void; onDelete: () => void; label: string }) {
    const btn = "size-8 rounded-[10px] text-quiet hover:bg-secondary hover:text-ink"
    return (
        <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon" className={btn} onClick={onToggle} aria-label={hidden ? `Show ${label} to guests` : `Hide ${label} from guests`} title={hidden ? "Show to guests" : "Hide from guests"}>
                {hidden ? <EyeOff className="size-4" strokeWidth={1.6} /> : <Eye className="size-4" strokeWidth={1.6} />}
            </Button>
            <Button variant="ghost" size="icon" className={btn} onClick={onEdit} aria-label={`Edit ${label}`} title="Edit">
                <Pencil className="size-4" strokeWidth={1.6} />
            </Button>
            <Button variant="ghost" size="icon" className={cn(btn, "hover:bg-[#fbf1ef] hover:text-danger")} onClick={onDelete} aria-label={`Delete ${label}`} title="Delete">
                <Trash2 className="size-4" strokeWidth={1.6} />
            </Button>
        </div>
    )
}

function ImportPreview({ menu, onEdit }: { menu: NormalizedMenu; onEdit: () => void }) {
    const money = (n: number | null) => (n == null ? "—" : `${n.toFixed(2).replace(".", ",")} ${menu.currency === "EUR" || !menu.currency ? "€" : menu.currency}`)
    const known = new Set(menu.categories.map((c) => c.id))
    const groups = [
        ...menu.categories.map((c) => ({ key: c.id, name: c.name, items: menu.items.filter((i) => i.categoryId === c.id) })),
        { key: "__other", name: "Other", items: menu.items.filter((i) => !known.has(i.categoryId)) },
    ].filter((g) => g.items.length > 0)

    return (
        <div className="shrink-0 overflow-hidden rounded-2xl border border-line">
            <div className="flex items-center justify-between gap-3 border-b border-line bg-panel px-5 py-3">
                <p className="text-sm font-medium">{menu.restaurant ? `${menu.restaurant} · ` : ""}What will be imported</p>
                <Button variant="ghost" size="sm" onClick={onEdit}>
                    <Pencil strokeWidth={1.6} /> Edit as JSON
                </Button>
            </div>
            <div className="divide-y divide-line">
                {groups.map((g) => (
                    <section key={g.key} className="px-5 py-3">
                        <h4 className="text-[11px] font-semibold tracking-[0.06em] text-label uppercase">{g.name}</h4>
                        <ul className="mt-1.5">
                            {g.items.map((item) => (
                                <li key={item.code} className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-baseline gap-3 py-1.5 text-sm">
                                    <span className="font-mono text-xs text-quiet">{item.code}</span>
                                    <span className="min-w-0">
                                        <span className="font-medium">{item.name}</span>
                                        {item.diet.vegan ? <span className="ml-1.5 text-xs text-ok">Vegan</span> : item.diet.veg ? <span className="ml-1.5 text-xs text-ok">Veg</span> : null}
                                        {item.description && <span className="block truncate text-[13px] text-muted-foreground">{item.description}</span>}
                                        {item.options.length > 0 && (
                                            <span className="block text-[13px] text-muted-foreground">
                                                {item.options.map((o) => `${o.label} ${money(o.price)}`).join(" · ")}
                                            </span>
                                        )}
                                    </span>
                                    <span className="text-right font-medium tabular-nums">{money(item.price)}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
                {menu.bundles.length > 0 && (
                    <section className="px-5 py-3">
                        <h4 className="text-[11px] font-semibold tracking-[0.06em] text-label uppercase">Set menus</h4>
                        <ul className="mt-1.5">
                            {menu.bundles.map((b) => (
                                <li key={b.code} className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-baseline gap-3 py-1.5 text-sm">
                                    <span className="font-mono text-xs text-quiet">{b.code}</span>
                                    <span className="min-w-0">
                                        <span className="font-medium">{b.name}</span>
                                        <span className="block text-[13px] text-muted-foreground">{b.lines.join(" · ")}</span>
                                    </span>
                                    <span className="text-right font-medium tabular-nums">{money(b.price)}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </div>
    )
}
