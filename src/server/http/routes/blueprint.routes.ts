import type { Hono } from 'hono';
import { AuditKind } from '../../../shared/enums.js';
import { summarizeBlueprint } from '../../../core/blueprint/blueprint.js';
import { blueprintStacks, detectStack, initBlueprint } from '../../../core/blueprint/init.js';
import type { HumanAudit } from '../../services/audit.service.js';
import type { GoalRunner } from '../../workflow/goal-runner.js';
import { body, respond } from '../respond.js';

/** cox-factory: the project's blueprint, and each goal's plan folder. */
export function blueprintRoutes(app: Hono, root: string, goals: GoalRunner, audit: HumanAudit) {
  app.get('/blueprint', (c) => respond(c, () => ({ ...summarizeBlueprint(root), stacks: blueprintStacks(), detected: detectStack(root) })));
  app.post('/blueprint/init', async (c) => {
    const { stack } = await body<{ stack?: string }>(c);
    return respond(c, () => {
      const out = initBlueprint(root, stack ? String(stack) : undefined);
      audit(AuditKind.Settings, `Blueprint started from the ${out.stack} preset`, { detail: { ...out } });
      return { ...out, blueprint: summarizeBlueprint(root) };
    });
  });
  app.get('/goals/:id/plan', (c) => respond(c, () => goals.planFolder(c.req.param('id'))));
  app.put('/goals/:id/plan', async (c) => {
    const { text } = await body<{ text?: string }>(c);
    const id = c.req.param('id');
    return respond(c, () => {
      if (typeof text !== 'string' || !text.trim()) throw new Error('Send { text } with the new plan.md.');
      const out = goals.editPlan(id, text);
      audit(AuditKind.Goal, `Edited the plan of ${id}`, { goalId: id });
      return out;
    });
  });
}
