/** A business analyst's requirements pack, written on its own (no goal): `cox ba "<idea>"`, the web Requirements panel, `cox ui`. */
export interface RequirementsPack {
  /** "R-1", "R-2"… */
  id: string;
  title: string;
  /** The person's idea or request, as given. */
  idea: string;
  /** writing → (reviewing → revising)* → ready; failed on an error. */
  state: 'writing' | 'reviewing' | 'revising' | 'ready' | 'failed';
  /** Bot that wrote it. */
  botId: string;
  /** Project-relative markdown file, shared through git: `.cox/requirements/R-1-<slug>.md`. */
  file: string;
  createdAt: string;
  updatedAt: string;
  error?: string;
  /** Set when the pack was handed to the team as a goal (its requirements skip Discover). */
  goalId?: string;
  /** The Story Reviewer's last report, when the team has one. */
  review?: { round: number; verdict: 'ready' | 'not ready' | 'unknown'; report: string; at: string };
  /** Stories published to the GitHub board: each story's card, so publishing again updates it. */
  published?: { story: string; itemId: string; ref: string; url?: string; at: string }[];
}

export interface RequirementsPackDetail extends RequirementsPack {
  /** The markdown (problem, users, flows, stories, rules, open questions). Empty while writing. */
  text: string;
}
