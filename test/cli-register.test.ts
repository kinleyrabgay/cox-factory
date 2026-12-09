import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { registerBa } from '../src/cli/commands/ba.js';
import { registerInit } from '../src/cli/commands/init.js';
import { registerStart } from '../src/cli/commands/start.js';
import { registerGithub, registerPrReview, registerReview } from '../src/cli/commands/sources.js';

/** Commander throws at registration on a clashing flag (e.g. a subcommand redefining --project), which would break every `cox` command. */
describe('cli registration', () => {
  it('registers the BA, GitHub, init and start commands without clashing flags', () => {
    const program = new Command();
    expect(() => {
      registerInit(program);
      registerStart(program);
      registerBa(program);
      registerGithub(program);
      registerPrReview(program);
      registerReview(program);
    }).not.toThrow();
    const ba = program.commands.find((c) => c.name() === 'ba')!;
    expect(ba.commands.map((c) => c.name())).toEqual(expect.arrayContaining(['project', 'link', 'links', 'publish', 'review', 'asana']));
    expect(program.commands.find((c) => c.name() === 'mode')).toBeTruthy();
  });
});
