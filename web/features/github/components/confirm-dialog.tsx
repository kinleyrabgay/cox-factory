"use client"

import { useState } from "react"
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: React.ReactNode
  confirmLabel: string
  /** When set, the action stays disabled until this exact text is typed (irreversible actions). */
  requireText?: string
  onConfirm: () => Promise<void> | void
}

/** Confirm a destructive action, optionally by typing an exact phrase. Stays open while it runs. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, requireText, onConfirm }: Props) {
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)
  const ready = !requireText || typed === requireText
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return
        if (!o) setTyped("")
        onOpenChange(o)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div>{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {requireText && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              Type <span className="font-mono font-medium text-foreground">{requireText}</span> to confirm.
            </p>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type to confirm" autoFocus className="h-8 rounded-xl text-[13px]" />
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={!ready || busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
              } finally {
                setBusy(false)
                setTyped("")
                onOpenChange(false)
              }
            }}
          >
            {busy ? "Working…" : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
