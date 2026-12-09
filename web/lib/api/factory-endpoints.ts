import type { BlueprintSummary, BlueprintView, PlanFolder } from "@shared"
import { request } from "./client"

const seg = encodeURIComponent

/** cox-factory: the project's blueprint and each goal's plan folder (.plans/<goal>/). */
export const factoryApi = {
  blueprint: () => request<BlueprintView>("GET", "/blueprint"),
  initBlueprint: (stack?: string) => request<{ stack: string; created: string[]; skipped: string[]; blueprint: BlueprintSummary }>("POST", "/blueprint/init", { stack }),
  plan: (goalId: string) => request<PlanFolder>("GET", `/goals/${seg(goalId)}/plan`),
  savePlan: (goalId: string, text: string) => request<PlanFolder>("PUT", `/goals/${seg(goalId)}/plan`, { text }),
}
