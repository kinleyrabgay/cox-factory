import type { z } from 'zod';
import type { ConfigSchema } from '../schemas.js';

export type Config = z.infer<typeof ConfigSchema>;

/** dev: the software team. ba: business analysis (stories, board, wiki; no code). */
export type ProjectMode = Config['mode'];

export interface ProjectInfo {
  root: string;
  name: string;
  branch: string | null;
  provider: string;
  model: string;
  config: Config;
  /** team: `.cox/` is committed (runs/ ignored); private: excluded for you only. */
  sharing?: 'team' | 'private';
}

/** A link of a business-analysis project (GitHub board, wiki, Asana, Figma…), classified. */
export type BaLink = Config['links'][number];

/** A business-analysis project as the BA UI lists it. */
export interface BaProject {
  name: string;
  root: string;
  addedAt: string;
  /** False when the folder or its `.cox/` is gone. */
  exists: boolean;
  mode: ProjectMode | null;
  links: BaLink[];
  /** The project this server runs. */
  current: boolean;
}

/** How much work someone has: free, light, busy or overloaded. */
export type CapacityLoad = 'free' | 'light' | 'busy' | 'overloaded';

export interface CapacityItem {
  id?: string;
  ref: string;
  title: string;
  url?: string;
}

/** One person's workload, from GitHub. */
export interface PersonCapacity {
  login: string;
  name?: string;
  avatarUrl: string;
  /** Open issues assigned to them across the org (or user) the project lives in. */
  assignedOpen: number;
  /** Open, non-draft PRs they authored. */
  openPrs: number;
  /** Open PRs waiting on their review. */
  reviewRequests: number;
  /** Issues and PRs they authored, commented on, were assigned or mentioned in, updated in the last 14 days. */
  activity14d: number;
  /** Their PRs merged in the last 14 days. */
  mergedPrs14d: number;
  /** Their open cards on this project's board, and the ones in an active column. */
  onBoard: CapacityItem[];
  inProgress: CapacityItem[];
  /** Sum of the board's estimate field over their open cards, when the board has one. */
  estimateOnBoard?: number;
  /** Their open issues outside this board (up to 10). */
  elsewhere: CapacityItem[];
  load: CapacityLoad;
  reasons: string[];
}

export interface TeamCapacity {
  owner: string;
  /** GitHub search scope, e.g. "org:acme". */
  scope: string;
  windowDays: number;
  /** Least loaded first. */
  people: PersonCapacity[];
  fetchedAt: string;
  /** Board-only numbers while the GitHub searches run (no org-wide counts yet). */
  partial?: boolean;
  /** Older numbers shown while fresh ones load in the background. */
  refreshing?: boolean;
}

/** A page of a linked GitHub wiki. */
export interface WikiPage {
  /** "Release notes" (the file name without .md, dashes as spaces). */
  name: string;
  file: string;
  size: number;
}

/** A linked GitHub wiki and its pages (a local clone kept in sync). */
export interface WikiInfo {
  /** "<owner>-<repo>" */
  id: string;
  url: string;
  pages: WikiPage[];
  syncedAt?: string;
  error?: string;
}

/** Asana: connected or not, and the linked project ids. */
export interface AsanaStatus {
  connected: boolean;
  projects: string[];
}

export interface AsanaProject {
  gid: string;
  name: string;
  url: string;
  workspace?: string;
  /** Sections, used as the board's columns. */
  sections: { gid: string; name: string }[];
  error?: string;
}

export interface AsanaTask {
  gid: string;
  name: string;
  completed: boolean;
  dueOn?: string;
  assignee?: { gid: string; name: string; email?: string };
  section?: { gid: string; name: string };
  url?: string;
  tags: string[];
}

export interface AsanaTaskDetail extends AsanaTask {
  notes: string;
  comments: { author: string; text: string; createdAt: string }[];
}
