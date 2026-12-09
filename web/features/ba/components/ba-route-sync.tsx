"use client"

import { useEffect } from "react"
import { baHash, isBaHash, parseBaHash, useBaStore } from "@/features/ba/lib/ba-route"

/** Keeps `#/ba/...` and the BA store in step both ways. Mounted only inside the BA shell. */
export function BaRouteSync() {
  useEffect(() => {
    let applying = false
    const fromLocation = () => {
      if (!isBaHash(location.hash)) return
      applying = true
      const r = parseBaHash(location.hash)
      useBaStore.setState({ view: r.view, parts: r.parts })
      applying = false
    }
    fromLocation()
    let last = baHash(useBaStore.getState())
    if (location.hash !== last) history.replaceState(null, "", last)

    const unsub = useBaStore.subscribe((s) => {
      if (applying) return
      const next = baHash(s)
      if (next === last) return
      last = next
      history.pushState(null, "", next)
    })
    const onPop = () => {
      fromLocation()
      last = baHash(useBaStore.getState())
    }
    window.addEventListener("hashchange", onPop)
    window.addEventListener("popstate", onPop)
    return () => {
      unsub()
      window.removeEventListener("hashchange", onPop)
      window.removeEventListener("popstate", onPop)
    }
  }, [])
  return null
}
