"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { BlocksIcon } from "lucide-react"
import type { BlueprintView } from "@shared"
import { factoryApi } from "@/lib/api/factory-endpoints"
import { Button } from "@/components/ui/button"
import { Callout } from "@/components/kit/callout"

/** One line on the project's blueprint (the rules every bot follows), or a way to start one. */
export function BlueprintStrip() {
  const [bp, setBp] = useState<BlueprintView | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    factoryApi.blueprint().then(setBp).catch(() => setBp(null))
  }, [])

  if (!bp) return null

  const start = async () => {
    setBusy(true)
    try {
      const out = await factoryApi.initBlueprint()
      setBp({ ...bp, ...out.blueprint })
      toast.success(`Blueprint started from the ${out.stack} preset`, { description: "Edit .cox/blueprint/ so the commands and rules match this repo." })
    } catch (e) {
      toast.error("Couldn't start a blueprint", { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  if (!bp.exists) {
    return (
      <Callout
        tone="neutral"
        icon={BlocksIcon}
        title="No blueprint for this project"
        action={
          <Button size="sm" variant="outline" onClick={() => void start()} disabled={busy}>
            Start from {bp.detected}
          </Button>
        }
      >
        A blueprint tells every bot how this project is built: its commands, house rules, protected files and who it is for.
      </Callout>
    )
  }

  const errors = bp.issues.filter((i) => i.level === "error").length
  const warns = bp.issues.length - errors
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-sunken/50 px-3.5 py-2 text-xs text-muted-foreground">
      <BlocksIcon className="size-3.5" aria-hidden />
      <span className="font-medium text-foreground">Blueprint</span>
      <span>{bp.stack ?? "no stack"}</span>
      <span>· {bp.rules.length} {bp.rules.length === 1 ? "rule" : "rules"}</span>
      <span>· {Object.keys(bp.commands).length} commands</span>
      <span>· PRODUCT.md {bp.files.product ? "✔" : "missing"}</span>
      {(errors > 0 || warns > 0) && (
        <span className={errors ? "text-danger-ink" : "text-warning-ink"} title={bp.issues.map((i) => i.message).join("\n")}>
          · {errors ? `${errors} ${errors === 1 ? "problem" : "problems"}` : `${warns} to check`} (cox blueprint lint)
        </span>
      )}
    </div>
  )
}
