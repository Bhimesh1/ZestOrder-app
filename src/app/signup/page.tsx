"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { signUp } from "@/app/actions/auth"
import { AuthLayout, AuthSwitch } from "@/components/auth/auth-layout"

export default function SignUpPage() {
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [isLoading, setIsLoading] = useState(false)
    const router = useRouter()

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (password !== confirmPassword) {
            toast.error("Passwords do not match")
            return
        }

        setIsLoading(true)

        const formData = new FormData()
        formData.append("email", email)
        formData.append("password", password)

        try {
            const result = await signUp(formData)

            if (result?.error) {
                toast.error(result.error)
            } else {
                toast.success("Account created. Sign in to continue.")
                router.push("/login")
            }
        } catch (error) {
            toast.error("An error occurred during sign up")
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <AuthLayout>
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                <h1 className="text-[32px] font-medium leading-[1.15] tracking-[-0.03em]">
                    Host your first party. <span className="text-quiet">It takes a minute.</span>
                </h1>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="email">Email</Label>
                    <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="password">Password</Label>
                    <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
                </div>
                <div className="flex flex-col gap-2">
                    <Label htmlFor="confirmPassword">Confirm password</Label>
                    <Input id="confirmPassword" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                </div>
                <Button type="submit" size="lg" className="mt-1 w-full" disabled={isLoading}>
                    {isLoading ? "Creating account…" : "Create account"}
                </Button>
                <AuthSwitch text="Already have an account?" href="/login" label="Sign in" />
            </form>
        </AuthLayout>
    )
}
