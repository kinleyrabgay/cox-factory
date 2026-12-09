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

/** A GitHub link of a business-analysis project, classified. */
export interface BaLink {
  kind: 'repo' | 'board' | 'wiki';
  /** Canonical URL. */
  url: string;
  label: string;
}

export type BaLinks = Config['links'];

/** A business-analysis project as the BA UI lists it. */
export interface BaProject {
  name: string;
  root: string;
  addedAt: string;
  /** False when the folder or its `.cox/` is gone. */
  exists: boolean;
  mode: ProjectMode | null;
  links: BaLinks;
  /** The project this server runs. */
  current: boolean;
}
