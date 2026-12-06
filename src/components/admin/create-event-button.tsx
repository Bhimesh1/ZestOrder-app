"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { createEvent } from "@/app/actions/events"

export function CreateEventButton() {
    const [isLoading, setIsLoading] = useState(false)
    const router = useRouter()

    const handleCreate = async () => {
        setIsLoading(true)
        const formData = new FormData()
        formData.append("title", "New Party Order")

        try {
            const event = await createEvent(formData)
            toast.success("Event created")
            router.push(`/admin/e/${event.slug}`)
        } catch (error) {
            toast.error("Couldn’t create the event. Try again.")
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <Button onClick={handleCreate} disabled={isLoading}>
            <Plus strokeWidth={2} />
            {isLoading ? "Creating…" : "New event"}
        </Button>
    )
}
