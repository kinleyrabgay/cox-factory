"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ExternalLinkIcon, Loader2Icon, PencilIcon, Trash2Icon } from "lucide-react"
import type { WikiInfo } from "@shared"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Markdown } from "@/components/shared/markdown"
import { githubPageUrl, wikiApi } from "@/features/ba/lib/wiki-api"

export interface LoadedPage {
  name: string
  file: string
  text: string
}

export function useWikiPage(wiki: string, page: string, nonce: number) {
  const [state, setState] = useState<{ key: string; page?: LoadedPage; error?: string }>({ key: "" })
  const key = `${wiki}/${page}/${nonce}`
  useEffect(() => {
    if (!wiki || !page) return
    let live = true
    wikiApi
      .read(wiki, page)
      .then((p) => live && setState({ key, page: p }))
      .catch((e: Error) => live && setState({ key, error: e.message }))
    return () => {
      live = false
    }
  }, [wiki, page, key])
  return state.key === key ? state : { key, page: undefined, error: undefined }
}

export function WikiReader({
  info,
  loaded,
  error,
  onEdit,
  onDeleted,
}: {
  info: WikiInfo
  loaded: LoadedPage | undefined
  error: string | undefined
  onEdit: () => void
  onDeleted: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  const del = async () => {
    if (!loaded) return
    setBusy(true)
    try {
      await wikiApi.remove(info.id, loaded.name)
      toast.success(`Deleted "${loaded.name}" on GitHub`)
      setConfirm(false)
      onDeleted()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (error) return <p className="p-8 text-[13px] text-danger-ink">{error}</p>
  if (!loaded)
    return (
      <div className="flex justify-center p-10 text-muted-foreground">
        <Loader2Icon className="animate-spin" />
      </div>
    )

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-8 py-8 pb-24">
        <div className="flex flex-wrap items-start gap-3 border-b pb-4">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold">{loaded.name}</h1>
            <a
              href={githubPageUrl(info, loaded.file)}
              target="_blank"
              rel="noreferrer"
              className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              Open on GitHub <ExternalLinkIcon className="size-3" />
            </a>
          </div>
          <Button size="sm" variant="outline" onClick={onEdit}>
            <PencilIcon /> Edit
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConfirm(true)}>
            <Trash2Icon /> Delete
          </Button>
        </div>
        <div className="pt-5 text-[14px] leading-7">
          {loaded.text.trim() ? <Markdown text={loaded.text} /> : <p className="text-[13px] text-muted-foreground">This page is empty.</p>}
        </div>
      </div>
      <AlertDialog open={confirm} onOpenChange={(o) => !busy && setConfirm(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &quot;{loaded.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the page on GitHub (a commit is pushed to the wiki). It can be restored from the wiki&apos;s history there.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep page</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                void del()
              }}
            >
              {busy && <Loader2Icon className="animate-spin" />} Delete page
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
