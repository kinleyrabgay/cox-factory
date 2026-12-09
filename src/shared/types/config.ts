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
