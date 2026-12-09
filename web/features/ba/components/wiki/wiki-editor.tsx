"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { EyeIcon, Loader2Icon, PencilIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Markdown } from "@/components/shared/markdown"
import { cn } from "@/lib/utils"
import { useWikiStore, wikiApi } from "@/features/ba/lib/wiki-api"

export function WikiEditor({
  wiki,
  name,
  initial,
  isNew,
  onSaved,
  onCancel,
}: {
  wiki: string
  name: string
  initial: string
  isNew: boolean
  onSaved: () => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initial)
  const [note, setNote] = useState("")
  const [preview, setPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = text !== initial

  useEffect(() => {
    useWikiStore.getState().setDirty(dirty)
    return () => useWikiStore.getState().setDirty(false)
  }, [dirty])

  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", h)
    return () => window.removeEventListener("beforeunload", h)
  }, [dirty])

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await wikiApi.save(wiki, name, text, note.trim() || undefined)
      useWikiStore.getState().setDirty(false)
      toast.success(isNew ? `Created "${name}" on GitHub` : `Saved "${name}" to GitHub`)
      onSaved()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-6 py-3">
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">
          {isNew ? "New page: " : "Editing: "}
          {name}
        </h1>
        <Button size="sm" variant="outline" className="xl:hidden" aria-pressed={preview} onClick={() => setPreview((p) => !p)}>
          {preview ? <PencilIcon /> : <EyeIcon />} {preview ? "Edit" : "Preview"}
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 xl:grid-cols-2">
        <div className={cn("min-h-0 flex-col xl:flex", preview ? "hidden" : "flex")}>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck
            aria-label="Page markdown"
            placeholder="Write in markdown"
            className="min-h-0 flex-1 resize-none rounded-none border-0 px-6 py-4 font-mono text-[13px] leading-6 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className={cn("min-h-0 overflow-y-auto border-l px-6 py-4 text-[14px] leading-7 xl:block", preview ? "block" : "hidden")}>
          {text.trim() ? <Markdown text={text} /> : <p className="text-[13px] text-muted-foreground">Nothing to preview yet.</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t px-6 py-3">
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Change note (optional, becomes the commit message)"
          aria-label="Change note"
          className="h-8 min-w-48 flex-1 text-[13px]"
        />
        <Button size="sm" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={saving || (!isNew && !dirty)} onClick={() => void save()}>
          {saving && <Loader2Icon className="animate-spin" />} Save to GitHub
        </Button>
        {error && <p className="basis-full text-xs text-danger-ink">{error}</p>}
      </div>
    </div>
  )
}
