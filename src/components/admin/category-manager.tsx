"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { updateCategory, createCategory, deleteCategory } from "@/app/actions/category"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { Trash2, Plus, Check, Pencil, Eye, EyeOff } from "lucide-react"
import { cn } from "@/lib/utils"
import { DeleteCategoryDialog } from "./delete-category-dialog"

interface CategoryManagerProps {
    eventId: string
    categories: any[]
    isOpen: boolean
    onOpenChange: (open: boolean) => void
    initialCategoryId?: string
}

export function CategoryManager({ eventId, categories, isOpen, onOpenChange, initialCategoryId }: CategoryManagerProps) {
    const router = useRouter()
    const [editingCatId, setEditingCatId] = useState<string | null>(null)
    const [editName, setEditName] = useState("")
    const [editParentId, setEditParentId] = useState<string | "none">("none")
    const [isAdding, setIsAdding] = useState(false)
    const [newName, setNewName] = useState("")

    // Deletion states
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
    const [catToDelete, setCatToDelete] = useState<any>(null)

    useEffect(() => {
        if (isOpen && initialCategoryId) {
            setTimeout(() => {
                const element = document.getElementById(`cat-${initialCategoryId}`)
                if (element) {
                    element.scrollIntoView({ behavior: "smooth", block: "center" })
                }
            }, 100)
        }
    }, [isOpen, initialCategoryId])

    const handleUpdate = async (id: string, updates: { name?: string, parentId?: string | null, isHidden?: boolean }) => {
        try {
            await updateCategory(id, updates)
            toast.success("Category updated")
            setEditingCatId(null)
            router.refresh()
        } catch (error) {
            toast.error("Failed to update category")
        }
    }

    const handleCreate = async () => {
        if (!newName.trim()) return
        try {
            await createCategory(eventId, {
                name: newName,
                parentId: editParentId === "none" ? null : editParentId
            })
            toast.success("Category created")
            setIsAdding(false)
            setNewName("")
            setEditParentId("none")
            router.refresh()
        } catch (error) {
            toast.error("Failed to create category")
        }
    }

    const handleDeleteClick = (id: string) => {
        const cat = categories.find(c => c.id === id)
        if (!cat) return
        setCatToDelete(cat)
        setIsDeleteDialogOpen(true)
    }

    const onConfirmDelete = async (deleteAllItems: boolean) => {
        if (!catToDelete) return

        try {
            await deleteCategory(catToDelete.id, deleteAllItems)
            toast.success(deleteAllItems ? "Category and items deleted" : "Category deleted, items reassigned")
            setIsDeleteDialogOpen(false)
            setCatToDelete(null)
            router.refresh()
        } catch (error) {
            toast.error("Failed to delete category")
        }
    }

    const iconBtn = "size-9 rounded-[10px] text-quiet hover:bg-secondary hover:text-ink"

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[640px]">
                <DialogHeader className="border-b border-[#eeeeec] px-8 pt-7 pb-5 text-left">
                    <DialogTitle className="text-2xl">Categories</DialogTitle>
                    <DialogDescription className="mt-1.5">
                        Rename categories, nest them, or hide them from guests.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-8 py-3">
                    {categories.length === 0 && !isAdding && (
                        <p className="py-6 text-muted-foreground">No categories yet. They’re created when you import a menu, or you can add one here.</p>
                    )}
                    {categories.map((cat) => (
                        <div
                            key={cat.id}
                            id={`cat-${cat.id}`}
                            className={cn(
                                "-mx-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border-b border-hair px-3 py-3 last-of-type:border-b-0",
                                cat.id === initialCategoryId && "bg-panel"
                            )}
                        >
                            <div className={cn("min-w-0 flex-1", cat.parentId && "pl-5")}>
                                {editingCatId === cat.id ? (
                                    <Input
                                        value={editName}
                                        onChange={(e) => setEditName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") handleUpdate(cat.id, { name: editName })
                                            if (e.key === "Escape") { e.stopPropagation(); setEditingCatId(null) }
                                        }}
                                        aria-label="Category name"
                                        className="h-10"
                                        autoFocus
                                    />
                                ) : (
                                    <div>
                                        <div className={cn("flex items-center gap-2 text-sm font-medium", cat.isHidden && "text-quiet")}>
                                            {cat.name}
                                            {cat.isHidden && <EyeOff className="size-3.5" strokeWidth={1.6} aria-label="Hidden" />}
                                        </div>
                                        {cat.parentId && (
                                            <div className="mt-0.5 text-[13px] text-label">
                                                in {categories.find(c => c.id === cat.parentId)?.name || "Main"}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="flex items-center gap-1">
                                <Select
                                    value={cat.parentId || "none"}
                                    onValueChange={(val) => handleUpdate(cat.id, { parentId: val === "none" ? null : val })}
                                >
                                    <SelectTrigger className="h-9 w-[168px]" aria-label={`Parent of ${cat.name}`}>
                                        <SelectValue placeholder="Top level" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">Top level</SelectItem>
                                        {categories.filter(c => c.id !== cat.id && !c.parentId).map((p) => (
                                            <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>

                                <Button
                                    size="icon" variant="ghost"
                                    className={iconBtn}
                                    onClick={() => handleUpdate(cat.id, { isHidden: !cat.isHidden })}
                                    aria-label={cat.isHidden ? `Show ${cat.name} to guests` : `Hide ${cat.name} from guests`}
                                    title={cat.isHidden ? "Show to guests" : "Hide from guests"}
                                >
                                    {cat.isHidden ? <EyeOff className="size-4" strokeWidth={1.6} /> : <Eye className="size-4" strokeWidth={1.6} />}
                                </Button>

                                {editingCatId === cat.id ? (
                                    <Button size="icon" variant="ghost" className={iconBtn} onClick={() => handleUpdate(cat.id, { name: editName })} aria-label="Save name" title="Save">
                                        <Check className="size-4" strokeWidth={1.8} />
                                    </Button>
                                ) : (
                                    <Button size="icon" variant="ghost" className={iconBtn} onClick={() => { setEditingCatId(cat.id); setEditName(cat.name) }} aria-label={`Rename ${cat.name}`} title="Rename">
                                        <Pencil className="size-4" strokeWidth={1.6} />
                                    </Button>
                                )}
                                <Button size="icon" variant="ghost" className={cn(iconBtn, "hover:bg-[#fbf1ef] hover:text-danger")} onClick={() => handleDeleteClick(cat.id)} aria-label={`Delete ${cat.name}`} title="Delete">
                                    <Trash2 className="size-4" strokeWidth={1.6} />
                                </Button>
                            </div>
                        </div>
                    ))}

                    {isAdding ? (
                        <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-panel p-4">
                            <div className="flex flex-wrap gap-2">
                                <Input
                                    placeholder="Category name"
                                    aria-label="New category name"
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === "Enter") handleCreate() }}
                                    className="h-10 min-w-0 flex-[1_1_200px]"
                                    autoFocus
                                />
                                <Select value={editParentId} onValueChange={setEditParentId}>
                                    <SelectTrigger className="h-10 w-[168px] bg-background" aria-label="Parent category">
                                        <SelectValue placeholder="Top level" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">Top level</SelectItem>
                                        {categories.filter(c => !c.parentId).map((cat) => (
                                            <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex justify-end gap-2">
                                <Button variant="ghost" size="sm" onClick={() => setIsAdding(false)}>Cancel</Button>
                                <Button size="sm" onClick={handleCreate} disabled={!newName.trim()}>Add category</Button>
                            </div>
                        </div>
                    ) : (
                        <Button variant="ghost" onClick={() => setIsAdding(true)} className="mt-2 -ml-3 self-start">
                            <Plus strokeWidth={1.8} />
                            Add category
                        </Button>
                    )}
                </div>
                <DialogFooter className="border-t border-[#eeeeec] px-8 py-5">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Done</Button>
                </DialogFooter>
            </DialogContent>

            {catToDelete && (
                <DeleteCategoryDialog
                    isOpen={isDeleteDialogOpen}
                    onOpenChange={setIsDeleteDialogOpen}
                    categoryName={catToDelete.name}
                    isSubcategory={!!catToDelete.parentId}
                    parentName={categories.find(c => c.id === catToDelete.parentId)?.name}
                    onConfirm={onConfirmDelete}
                />
            )}
        </Dialog>
    )
}
