"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Link2Icon, Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { baApi } from "@/features/ba/lib/ba-api"
import { useWikiStore } from "@/features/ba/lib/wiki-api"

/** Paste any repo's GitHub wiki URL (the wiki can live in any repo) and link it to this project. */
export function LinkWikiForm({ compact = false, onDone }: { compact?: boolean; onDone?: () => void }) {
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const u = url.trim()
    if (!u) return
    if (!/^https:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+\/wiki\/?/.test(u)) {
      toast.error("Paste a GitHub wiki URL, like https://github.com/<owner>/<repo>/wiki")
      return
    }
    setBusy(true)
    try {
      const out = await baApi.link(u, "github-wiki")
      toast.success(out.added.length ? `Linked ${out.added[0]!.label}` : "That wiki is already linked.")
      setUrl("")
      await useWikiStore.getState().load()
      onDone?.()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className={compact ? "flex gap-1.5" : "flex w-full max-w-lg gap-2"}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://github.com/<owner>/<repo>/wiki"
        aria-label="GitHub wiki URL"
        className={compact ? "h-8 text-[13px]" : undefined}
        autoFocus={!compact}
      />
      <Button type="submit" size="sm" disabled={busy || !url.trim()} className={compact ? "h-8" : undefined}>
        {busy ? <Loader2Icon className="animate-spin" /> : <Link2Icon />} Link
      </Button>
    </form>
  )
}
