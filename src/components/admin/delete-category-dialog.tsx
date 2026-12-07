"use client"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface DeleteCategoryDialogProps {
    isOpen: boolean
    onOpenChange: (open: boolean) => void
    categoryName: string
    isSubcategory: boolean
    parentName?: string
    onConfirm: (deleteAllItems: boolean) => void
}

export function DeleteCategoryDialog({
    isOpen,
    onOpenChange,
    categoryName,
    isSubcategory,
    parentName,
    onConfirm
}: DeleteCategoryDialogProps) {
    const target = isSubcategory ? `“${parentName || "Main"}”` : "“General”"

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Delete “{categoryName}”?</DialogTitle>
                    <DialogDescription>Choose what happens to the dishes in it.</DialogDescription>
                </DialogHeader>

                <div className="flex flex-col gap-2">
                    <button
                        type="button"
                        onClick={() => onConfirm(false)}
                        className="rounded-2xl border border-line px-5 py-4 text-left transition-colors hover:bg-panel"
                    >
                        <p className="text-sm font-medium">Keep the dishes</p>
                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                            Delete the category and move its dishes to {target}.
                        </p>
                    </button>
                    <button
                        type="button"
                        onClick={() => onConfirm(true)}
                        className="rounded-2xl border border-danger-line px-5 py-4 text-left transition-colors hover:bg-[#fbf1ef]"
                    >
                        <p className="text-sm font-medium text-danger">Delete the dishes too</p>
                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                            Removes the category and every dish in it. This can’t be undone.
                        </p>
                    </button>
                </div>

                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="ghost">Cancel</Button>
                    </DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
