import { create } from "zustand"
import { useAppStore } from "@/lib/store/app-store"
import { SettingsSection } from "./constants"

/** Which Settings section is open (the sidebar sets and highlights it; the page shows only that one). */
export const useSettingsNav = create<{ active: SettingsSection; setActive: (id: SettingsSection) => void }>((set) => ({
  active: SettingsSection.General,
  setActive: (active) => set({ active }),
}))

/** Open a Settings section and remember it in the URL. */
export function jumpToSection(id: SettingsSection) {
  useSettingsNav.getState().setActive(id)
  useAppStore.setState({ settingsSection: id })
}
