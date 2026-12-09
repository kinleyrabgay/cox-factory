import type { z } from 'zod';
import type { SettingsSchema } from '../schemas.js';

/** Team-wide settings, committed in `.cox/settings.json`. */
export type Settings = z.infer<typeof SettingsSchema>;
export type SettingsPatch = { [K in keyof Settings]?: Partial<Settings[K]> };

/** Personal/secret integration settings, local only (`.cox/runs/secrets.json`). Secrets are write-only over the API. */
export interface IntegrationSecrets {
  /** Values for `${secret:NAME}` references in mcp.json (tokens, API keys). */
  mcp?: Record<string, string>;
  /** Linear personal API key. */
  linearApiKey?: string;
  /** Jira Cloud account email + API token. */
  jiraEmail?: string;
  jiraToken?: string;
  /** API keys for providers besides Claude (e.g. `openai-compat`). Never returned over the API. */
  providers?: Record<string, string>;
}
