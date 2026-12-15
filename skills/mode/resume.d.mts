// Types for resume.mjs, so the test suite can import it.
export interface PlanWave { wave: number; task: string; files: string[]; review: 'task' | 'final'; repo?: string }
export interface ParsedPlan { kind: 'full' | 'lite' | 'fast-lane'; title?: string; status?: string; playbook?: string; base?: string; baseBranch?: string; waves: PlanWave[]; cases: Record<string, number> }
export interface Timing { open: string[]; last?: { at: string; stage: string; edge: 'start' | 'end' } }
export interface DoneTask { task: string; from?: string; to?: string }
export interface Step { stage: string; next: string; wave?: number; tasks?: string[] }
export interface Run extends Step { slug: string; folder: string; files: string[]; plan?: ParsedPlan; edited: boolean; done: DoneTask[]; timing: Timing; evidence: string[]; dirty: string[] | null; commitsSinceBase?: number | null }
export interface Unfinished { dir: string; git: { branch: string | null; head: string | null; dirty: string[] } | null; runs: Run[] }
export function parsePlan(text: string): ParsedPlan;
export function doneTasks(decisions?: string): DoneTask[];
export function parseTiming(text?: string): Timing;
export function nextStep(run: Pick<Run, 'plan' | 'done' | 'timing' | 'evidence' | 'dirty' | 'files'>): Step;
export function unfinished(dir: string): Unfinished;
export function summaryLines(dir: string): string[];
