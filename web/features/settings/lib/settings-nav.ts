import { create } from "zustand"
import { useAppStore } from "@/lib/store/app-store"
import { SettingsSection } from "./constants"

/** Which Settings section is in view (the page's scroll spy sets it; the sidebar highlights it). */
export const useSettingsNav = create<{ active: SettingsSection; setActive: (id: SettingsSection) => void }>((set) => ({
  active: SettingsSection.General,
  setActive: (active) => set({ active }),
}))

/** Scroll Settings to a section and remember it in the URL. */
export function jumpToSection(id: SettingsSection) {
  useSettingsNav.getState().setActive(id)
  useAppStore.setState({ settingsSection: id })
  document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
}
