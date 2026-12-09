/** cox-factory: the project blueprint (.cox/blueprint/) and a goal's plan folder (.plans/<goal>/). */

export interface BlueprintRule {
  id: string;
  level: 'block' | 'warn';
  rule: string;
  paths?: string[];
  check?: string;
}

export interface BlueprintIssue {
  level: 'error' | 'warn';
  message: string;
}

/** What the UI and CLI show about a project's blueprint. */
export interface BlueprintSummary {
  exists: boolean;
  path: string;
  name: string | null;
  stack: string | null;
  commands: Record<string, string>;
  rules: BlueprintRule[];
  protected: string[];
  generated: string[];
  mirror: Record<string, string>;
  files: { architecture: boolean; product: boolean; areas: string[]; adrs: string[] };
  issues: BlueprintIssue[];
}

/** GET /blueprint: the summary plus the presets a blueprint can start from. */
export interface BlueprintView extends BlueprintSummary {
  stacks: string[];
  detected: string;
}

export type PlanFileName = 'brief.md' | 'plan.md' | 'decisions.md' | 'review.md';

export interface PlanEdit {
  /** Lines the person added to plan.md since the team last wrote it. */
  added: string[];
  /** Lines the person removed. */
  removed: string[];
}

export interface PlanFolder {
  /** Path relative to the goal's working folder, e.g. `.plans/g-3-export-csv`. */
  path: string;
  /** Absolute path on disk. */
  abs: string;
  exists: boolean;
  files: Partial<Record<PlanFileName, string>>;
  evidence: string[];
  /** The person's edits the team has not picked up yet. */
  edited: PlanEdit | null;
}
