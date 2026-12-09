/**
 * Intake: work that arrives from outside Cox — issue trackers (Linear, Jira) and pull requests
 * to review. Everything a tracker or chat sends is untrusted text.
 */

/** Issue trackers that can hand work to the team (GitHub and Sentry have their own pages). */
export type TrackerId = 'linear' | 'jira';

/** One workflow state of a tracker (Linear state, Jira status). */
export interface TrackerState {
  id: string;
  name: string;
  /** Normalised category, for ordering and tone. */
  category: 'backlog' | 'todo' | 'started' | 'review' | 'done' | 'canceled';
}

/** One issue as a card. */
export interface TrackerIssue {
  /** Tracker-internal id (Linear uuid, Jira numeric id). */
  id: string;
  /** Human key, e.g. "ENG-123" / "PROJ-7". */
  key: string;
  title: string;
  url: string;
  state: TrackerState;
  priority?: { value: number; label: string };
  assignee?: { name: string; avatarUrl?: string };
  labels: string[];
  /** Issue type (Jira: Bug/Story/Task). */
  type?: string;
  updatedAt: string;
}

export interface TrackerComment {
  author: string;
  body: string;
  createdAt: string;
}

export interface TrackerIssueDetail {
  issue: TrackerIssue;
  /** Plain text / markdown body. */
  description: string;
  comments: TrackerComment[];
}

/** What the tracker should do when a goal from one of its issues moves on. Every write is opt-in. */
export interface TrackerSync {
  /** Move the issue to this state when its goal starts building (null = don't). */
  onStart: string | null;
  /** Move the issue to this state when the goal's PR opens (null = don't). */
  onPr: string | null;
  /** Comment the PR link on the issue. */
  commentPr: boolean;
}

/** Committed tracker setup: `.cox/integrations/<tracker>.json`. Credentials are local secrets. */
export interface TrackerConfig {
  tracker: TrackerId;
  /** Linear team id / Jira project key. */
  scopeId: string;
  /** Linear team key / Jira project key, for display. */
  scopeKey: string;
  scopeName: string;
  /** Jira only: the site, e.g. "acme.atlassian.net". */
  site?: string;
  /** Extra filter: Jira JQL appended with AND; unused for Linear. */
  filter?: string;
  sync: TrackerSync;
}

export interface TrackerStatus {
  tracker: TrackerId;
  /** Credentials stored on this machine. */
  hasToken: boolean;
  config: TrackerConfig | null;
  /** Who the credentials belong to (once checked). */
  viewer?: { name: string; email?: string };
}

/** A team (Linear) or project (Jira) to pick while connecting. */
export interface TrackerScope {
  id: string;
  key: string;
  name: string;
}

export interface TrackerIssueFilters {
  /** State names; empty = all open. */
  states?: string[];
  query?: string;
  mine?: boolean;
  /** Include done/canceled. */
  closed?: boolean;
}

export interface TrackerIssuesPage {
  issues: TrackerIssue[];
  states: TrackerState[];
  fetchedAt: string;
}

export interface TrackerHandoffInput {
  issueIds: string[];
  botId?: string;
  note?: string;
  files?: string[];
  links?: string[];
}

// ---------- PR review from a link ----------

export type PrReviewState = 'preparing' | 'reviewing' | 'ready' | 'posted' | 'failed';
export type PrReviewEvent = 'COMMENT' | 'REQUEST_CHANGES' | 'APPROVE';

export interface PrReviewComment {
  id: string;
  path: string;
  line: number;
  /** RIGHT = new code, LEFT = removed code. */
  side: 'RIGHT' | 'LEFT';
  body: string;
  severity: 'blocker' | 'major' | 'minor' | 'nit';
  /** Written by the bot or by the human. */
  author: 'bot' | 'human';
}

export interface PrReview {
  id: string;
  url: string;
  repo: string;
  number: number;
  title: string;
  author: string;
  headRef: string;
  baseRef: string;
  headSha: string;
  /** The PR description (untrusted; shown to the bot wrapped as data). */
  description?: string;
  /** Workspaces: the local repo the PR belongs to, when it isn't the primary one. */
  workspaceRepo?: string;
  /**
   * A PR in a repo that is neither this project nor in its workspace: it is reviewed in a cached
   * clone at this path, by that repo's own rules, and its commands run only after the human allows them.
   */
  externalClone?: string;
  /** Branch the rules are read from: the PR repo's default branch (unset when unknown: the PR base). */
  rulesBranch?: string;
  /** One-line note for the human when the review starts (e.g. why a cached clone is used). */
  notice?: string;
  /** Opened from a fork: commands from it run only after the human allows them. */
  fork: boolean;
  /** The human allowed running the PR's scripts and tests. */
  allowScripts: boolean;
  state: PrReviewState;
  botId: string;
  worktree?: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  /** Review body (markdown). */
  summary: string;
  /** What the bot suggests posting as. */
  suggestedEvent: PrReviewEvent;
  comments: PrReviewComment[];
  /** Notes the bot wrote about lines that aren't in the diff (kept in the summary on post). */
  general: string[];
  createdAt: string;
  updatedAt: string;
  postedAt?: string;
  postedEvent?: PrReviewEvent;
  postedBy?: string;
  /** Posted by adding to the human's own pending review on GitHub; how many comments of theirs went with it. */
  postedWithPending?: number;
  error?: string;
}

/** One file of a PR's diff (for the review viewer). */
export interface PrReviewFile {
  path: string;
  additions: number;
  deletions: number;
  diff: string;
  truncated: boolean;
}

export interface PrReviewDetail {
  review: PrReview;
  files: PrReviewFile[];
}
