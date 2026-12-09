"use client"

import { useEffect } from "react"
import { applyAppearance, msToNextSwitch } from "../lib/appearance"
import { useAppearance } from "../lib/store"
import type { Appearance } from "../lib/appearance"

/** Applies this browser's look, follows other tabs' changes, and moves the time-of-day wallpaper on. */
/** `fallback`: the look to use until this browser picks one (the BA UI opens on a calm wallpaper). */
export function AppearanceEffects({ fallback }: { fallback?: Appearance } = {}) {
  const load = useAppearance((s) => s.load)
  const wallpaper = useAppearance((s) => s.appearance.wallpaper)

  useEffect(() => {
    load(fallback)
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cox.appearance") load(fallback)
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [load, fallback])

  // One timer for the next 06:00 / 12:00 / 18:00 switch, re-armed after each.
  useEffect(() => {
    if (wallpaper !== "time") return
    let timer: ReturnType<typeof setTimeout>
    const arm = () => {
      timer = setTimeout(() => {
        applyAppearance(useAppearance.getState().appearance)
        arm()
      }, msToNextSwitch() + 1000)
    }
    arm()
    return () => clearTimeout(timer)
  }, [wallpaper])

  return null
}
