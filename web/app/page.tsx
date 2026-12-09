"use client"

import { useEffect } from "react"
import { AppShell } from "@/components/layout/app-shell"
import { BaShell } from "@/features/ba/components/ba-shell"
import { BA_PREFIX, useIsBaRoute } from "@/features/ba/lib/ba-route"
import { useAppStore } from "@/lib/store/app-store"

/**
 * One app, two UIs: `#/ba/...` is business analysis, everything else the dev UI. A project set up
 * with `--mode ba` opens on the BA UI; the dev UI stays reachable by its own routes.
 */
export default function Page() {
  const ba = useIsBaRoute()
  const mode = useAppStore((s) => s.info?.config.mode)
  useEffect(() => {
    // First load of a BA project on a dev (or empty) route: go to the BA UI once.
    if (mode === "ba" && !ba && (!location.hash || location.hash === "#/" || location.hash.startsWith("#/home"))) {
      history.replaceState(null, "", `${location.pathname}${location.search}${BA_PREFIX}/stories`)
      window.dispatchEvent(new HashChangeEvent("hashchange"))
    }
  }, [mode, ba])
  return ba ? <BaShell /> : <AppShell />
}
