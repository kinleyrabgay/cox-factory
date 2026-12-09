/**
 * The tools a business-analysis project links to: where the work is tracked, where the docs live,
 * designs, and the team's channels. Shared by the server (classifying URLs) and the UI (icons, groups).
 */
export const LINK_GROUPS = ['delivery', 'docs', 'design', 'talk', 'other'] as const;
export type LinkGroup = (typeof LINK_GROUPS)[number];

export const LINK_GROUP_LABEL: Record<LinkGroup, string> = {
  delivery: 'Delivery',
  docs: 'Docs and wiki',
  design: 'Design',
  talk: 'Conversations',
  other: 'Other',
};

export interface LinkKindMeta {
  label: string;
  group: LinkGroup;
  /** Host test; GitHub kinds are told apart by path in the server. */
  host?: RegExp;
  example: string;
}

export const LINK_KINDS = {
  'github-board': { label: 'GitHub Projects board', group: 'delivery', example: 'https://github.com/orgs/acme/projects/3' },
  'github-repo': { label: 'GitHub repo', group: 'delivery', example: 'https://github.com/acme/web' },
  asana: { label: 'Asana', group: 'delivery', host: /(^|\.)asana\.com$/, example: 'https://app.asana.com/0/1201234567890/list' },
  jira: { label: 'Jira', group: 'delivery', host: /\.atlassian\.net$/, example: 'https://acme.atlassian.net/jira/software/projects/WEB/boards/1' },
  linear: { label: 'Linear', group: 'delivery', host: /(^|\.)linear\.app$/, example: 'https://linear.app/acme/team/WEB' },
  trello: { label: 'Trello', group: 'delivery', host: /(^|\.)trello\.com$/, example: 'https://trello.com/b/abc123/web' },
  'github-wiki': { label: 'GitHub wiki', group: 'docs', example: 'https://github.com/acme/web/wiki' },
  confluence: { label: 'Confluence', group: 'docs', host: /\.atlassian\.net$/, example: 'https://acme.atlassian.net/wiki/spaces/WEB' },
  notion: { label: 'Notion', group: 'docs', host: /(^|\.)notion\.(so|site)$/, example: 'https://www.notion.so/acme/Web-123abc' },
  google: { label: 'Google Drive / Docs', group: 'docs', host: /^(drive|docs|sheets|slides)\.google\.com$/, example: 'https://drive.google.com/drive/folders/1AbC' },
  sharepoint: { label: 'SharePoint / OneDrive', group: 'docs', host: /(\.sharepoint\.com|onedrive\.live\.com|1drv\.ms)$/, example: 'https://acme.sharepoint.com/sites/web' },
  figma: { label: 'Figma', group: 'design', host: /(^|\.)figma\.com$/, example: 'https://www.figma.com/design/AbC123/Web' },
  miro: { label: 'Miro', group: 'design', host: /(^|\.)miro\.com$/, example: 'https://miro.com/app/board/uXjV123=/' },
  slack: { label: 'Slack', group: 'talk', host: /(^|\.)slack\.com$/, example: 'https://acme.slack.com/archives/C0123' },
  teams: { label: 'Microsoft Teams', group: 'talk', host: /^teams\.(microsoft|live)\.com$/, example: 'https://teams.microsoft.com/l/channel/…' },
  other: { label: 'Link', group: 'other', example: 'https://…' },
} as const satisfies Record<string, LinkKindMeta>;

export type LinkKind = keyof typeof LINK_KINDS;
export const LINK_KIND_IDS = Object.keys(LINK_KINDS) as LinkKind[];
