"use client"

import { useState } from "react"
import { toast } from "sonner"
import { ExternalLinkIcon, Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { asanaApi, useAsanaStore } from "@/features/ba/lib/asana-api"

/** Paste a personal access token; it is checked, then stored only on this machine. */
export function AsanaConnect() {
  const [token, setToken] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!token.trim() || busy) return
    setBusy(true)
    try {
      const me = await asanaApi.connect(token.trim())
      toast.success(`Connected to Asana as ${me.name}`)
      setToken("")
      await useAsanaStore.getState().loadStatus()
    } catch (e) {
      toast.error("Couldn't connect to Asana", { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid h-full place-items-center p-6">
      <form
        className="w-full max-w-md space-y-3 rounded-2xl border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <h2 className="text-[15px] font-semibold">Connect Asana</h2>
        <p className="text-[13px] text-muted-foreground">
          Create a personal access token in the{" "}
          <a href="https://app.asana.com/0/my-apps" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-brand-ink underline underline-offset-2">
            Asana developer console <ExternalLinkIcon className="size-3" />
          </a>
          , then paste it here. It is stored only on this machine, never in the project or on GitHub.
        </p>
        <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Personal access token" aria-label="Asana personal access token" className="h-8 rounded-xl text-[13px]" />
        <Button type="submit" size="sm" disabled={!token.trim() || busy}>
          {busy && <Loader2Icon className="animate-spin" data-icon="inline-start" />} Connect
        </Button>
      </form>
    </div>
  )
}
