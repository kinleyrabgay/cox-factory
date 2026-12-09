import { z } from 'zod';
import type { CapacityService } from '../../ba/capacity.service.js';
import type { HostToolDef } from '../../providers/provider.js';

/** Who has work and who is free, for planning and for suggesting who takes a story. */
export function capacityTools(capacity: CapacityService): HostToolDef[] {
  return [
    {
      name: 'team_capacity',
      description:
        "Each person's workload from GitHub, least loaded first: free / light / busy / overloaded, with the reasons (in-progress cards on this board, open PRs, reviews waiting, open issues across the org, activity in the last 14 days, estimate on the board). Use before suggesting who should take a story; assign with github_board_update add_assignees after the person agrees.",
      schema: { refresh: z.boolean().optional(), login: z.string().optional() },
      handler: async ({ refresh, login }) => {
        const team = await capacity.team({ refresh: !!refresh, wait: true });
        const people = login ? team.people.filter((p) => p.login.toLowerCase() === login.replace(/^@/, '').toLowerCase()) : team.people;
        if (!people.length) return login ? `No one called ${login} in ${team.scope}.` : `No people found in ${team.scope}.`;
        return [
          `Capacity in ${team.scope} (as of ${team.fetchedAt.slice(0, 16).replace('T', ' ')} UTC):`,
          ...people.map((p) =>
            [
              `@${p.login}${p.name ? ` (${p.name})` : ''}: ${p.load.toUpperCase()}: ${p.reasons.join('; ')}`,
              p.inProgress.length ? `  in progress: ${p.inProgress.map((i) => `${i.ref} ${i.title}`).join(' | ')}` : '',
              p.estimateOnBoard !== undefined ? `  estimate on board: ${p.estimateOnBoard}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          ),
        ].join('\n');
      },
    },
  ];
}
