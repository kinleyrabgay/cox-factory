import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import type { Command } from 'commander';
import { API_PREFIX, TOKEN_HEADER } from '../../shared/constants.js';
import { ClientMessageType, ServerMessageKind } from '../../shared/enums.js';
import type { Attachment, Bot, BotMemory, BotPatch, ServerMessage, Skill, StatusMap } from '../../shared/types/index.js';
import type { CoxClient, CoxSocket } from '../factory/client.js';
import {
  beginTurn,
  botDetail,
  botList,
  clearable,
  csv,
  isAbout,
  matchBot,
  memoryText,
  newChat,
  parseAnswer,
  parseNotes,
  parsePermissionAnswer,
  queueText,
  reduceChat,
  type ChatState,
} from '../factory/bots.js';
import { common, connect, many, print, readStdin, run, type Common } from '../factory/kit.js';

const enc = encodeURIComponent;

/** Fetch the bots and pick the one `input` means. */
async function resolveBot(client: CoxClient, input: string): Promise<Bot> {
  return matchBot(await client.get<Bot[]>('/bots'), input);
}

/** Live statuses and queues, from the hello the realtime channel sends on connect. Best effort. */
async function liveStatuses(client: CoxClient, waitMs = 1500): Promise<StatusMap | undefined> {
  let sock: CoxSocket | undefined;
  try {
    let got!: (s: StatusMap) => void;
    const first = new Promise<StatusMap>((r) => (got = r));
    sock = await client.socket((m) => {
      if (m.kind === ServerMessageKind.Hello) got(m.statuses ?? {});
    });
    return await Promise.race([first, new Promise<undefined>((r) => setTimeout(() => r(undefined), waitMs))]);
  } catch {
    return undefined;
  } finally {
    sock?.close();
  }
}

interface EditFlags extends Common {
  name?: string;
  role?: string;
  avatar?: string;
  color?: string;
  model?: string;
  effort?: string;
  reportsTo?: string;
  tools?: string;
  prompt?: string;
  promptFile?: string;
}

/** The fields a PATCH /bots/:id takes, from the command's flags. */
function patchOf(o: EditFlags): BotPatch {
  const p: Record<string, unknown> = {};
  if (o.name !== undefined) p['name'] = o.name;
  if (o.role !== undefined) p['role'] = o.role;
  if (o.avatar !== undefined) p['avatar'] = o.avatar;
  if (o.color !== undefined) p['color'] = o.color;
  if (o.model !== undefined) p['model'] = clearable(o.model);
  if (o.effort !== undefined) p['effort'] = clearable(o.effort);
  if (o.reportsTo !== undefined) p['reportsTo'] = clearable(o.reportsTo);
  if (o.tools !== undefined) p['tools'] = csv(o.tools);
  if (o.promptFile !== undefined) p['prompt'] = fs.readFileSync(o.promptFile, 'utf8');
  else if (o.prompt !== undefined) p['prompt'] = o.prompt;
  return p as BotPatch;
}

/** Edit flags, shared by `add` and `edit`. */
function editFlags(c: Command, withName: boolean): Command {
  if (withName) c.option('--name <name>', 'new name');
  return c
    .option('-r, --role <role>', 'role')
    .option('--avatar <letters>', '1–3 letters for its tile, e.g. TL (default: its initials)')
    .option('--color <hex>', 'accent colour, e.g. #3b82f6')
    .option('--model <model>', 'model alias or id ("default" = the project default)')
    .option('--effort <level>', 'reasoning effort: low, medium, high, xhigh, max ("default" clears it)')
    .option('--reports-to <id>', 'manager bot id ("none" clears it)')
    .option('--tools <list>', 'comma-separated tools, e.g. Read,Grep,Edit,Bash')
    .option('--prompt <text>', "the bot's persona / system prompt")
    .option('--prompt-file <file>', 'read the prompt from a file');
}

/** `cox bot …`: manage the team through the Cox server. */
export function registerBot(program: Command) {
  const bot = program.command('bot').description('manage bots: list, show, add, edit, remove, reset, skills, memory');

  common(bot.command('list').alias('ls').description('list the bots with their live status')).action(
    run(async (o: Common) => {
      const client = await connect(o);
      const [bots, statuses] = await Promise.all([client.get<Bot[]>('/bots'), liveStatuses(client)]);
      print(o, bots.map((b) => ({ ...b, live: statuses?.[b.id] ?? null })), () => botList(bots, statuses));
    }),
  );

  common(bot.command('show <bot>').description("a bot's settings, skills and memory summary")).action(
    run(async (ref: string, o: Common) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      const [memory, statuses] = await Promise.all([client.get<BotMemory>(`/bots/${enc(b.id)}/memory`), liveStatuses(client)]);
      print(o, { bot: b, memory, live: statuses?.[b.id] ?? null }, () => botDetail(b, memory, statuses?.[b.id]));
    }),
  );

  common(editFlags(bot.command('add <name>').description('add a bot'), false).option('--skill <name>', 'give it a library skill (repeatable)', many)).action(
    run(async (name: string, o: EditFlags & { skill?: string[] }) => {
      const client = await connect(o);
      let b = await client.post<Bot>('/bots', { name, role: o.role ?? 'custom', reportsTo: o.reportsTo && clearable(o.reportsTo) ? o.reportsTo : 'team-lead' });
      const patch: Record<string, unknown> = patchOf({ ...o, role: undefined, reportsTo: o.reportsTo !== undefined && !clearable(o.reportsTo) ? o.reportsTo : undefined });
      if (o.skill?.length) patch['skills'] = o.skill;
      if (Object.keys(patch).length) b = await client.patch<Bot>(`/bots/${enc(b.id)}`, patch);
      print(o, b, () => `✔ Added ${b.name} (${b.id}). Talk to it: cox chat ${b.id}`);
    }),
  );

  common(editFlags(bot.command('edit <bot>').description("change a bot's settings"), true)).action(
    run(async (ref: string, o: EditFlags) => {
      const patch = patchOf(o);
      if (!Object.keys(patch).length) throw new Error('Nothing to change. Pass at least one flag, e.g. --model sonnet (see cox bot edit --help).');
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      const next = await client.patch<Bot>(`/bots/${enc(b.id)}`, patch);
      print(o, next, () => `✔ Updated ${next.name} (${next.id})`);
    }),
  );

  common(bot.command('remove <bot>').alias('rm').description('delete a bot (its folder and memory)')).action(
    run(async (ref: string, o: Common) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      await client.del(`/bots/${enc(b.id)}`);
      print(o, { removed: b.id }, () => `✔ Removed ${b.name} (${b.id})`);
    }),
  );

  common(bot.command('reset <bot>').description("forget the bot's chat session (it starts fresh next message)")).action(
    run(async (ref: string, o: Common) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      await client.post(`/bots/${enc(b.id)}/reset`);
      print(o, { reset: b.id }, () => `✔ ${b.name} starts a fresh session on its next message.`);
    }),
  );

  const skill = bot.command('skill').description("a bot's skills");
  common(skill.command('add <bot> <skill>').description('give a bot a library skill')).action(
    run(async (ref: string, name: string, o: Common) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      const library = await client.get<Skill[]>('/skills');
      const found = library.find((s) => s.name.toLowerCase() === name.toLowerCase());
      if (!found) throw new Error(`No skill "${name}" in the library. Skills: ${library.map((s) => s.name).join(', ') || 'none yet'}`);
      if (b.skills.includes(found.name)) return print(o, b, () => `${b.name} already has ${found.name}.`);
      const next = await client.patch<Bot>(`/bots/${enc(b.id)}`, { skills: [...b.skills, found.name] });
      print(o, next, () => `✔ ${b.name} now has ${found.name}`);
    }),
  );
  common(skill.command('remove <bot> <skill>').alias('rm').description("take a skill away from a bot")).action(
    run(async (ref: string, name: string, o: Common) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      const lower = name.toLowerCase();
      const own = b.localSkills?.find((s) => s.name.toLowerCase() === lower);
      if (own) {
        await client.del(`/bots/${enc(b.id)}/skills/${enc(own.name)}`);
        return print(o, { removed: own.name }, () => `✔ Deleted ${b.name}'s own skill ${own.name}`);
      }
      const have = b.skills.find((s) => s.toLowerCase() === lower);
      if (!have) throw new Error(`${b.name} doesn't have "${name}". It has: ${b.skills.join(', ') || 'no skills'}`);
      const next = await client.patch<Bot>(`/bots/${enc(b.id)}`, { skills: b.skills.filter((s) => s !== have) });
      print(o, next, () => `✔ ${b.name} no longer has ${have}`);
    }),
  );

  const memory = bot.command('memory').description("a bot's memory notes and suggestions").argument('[bot]', 'show this bot\'s memory');
  const show = async (ref: string | undefined, o: Common) => {
    if (!ref) throw new Error('Say which bot: cox bot memory <bot>');
    const client = await connect(o);
    const b = await resolveBot(client, ref);
    const mem = await client.get<BotMemory>(`/bots/${enc(b.id)}/memory`);
    print(o, mem, () => memoryText(b.id, mem));
  };
  common(memory).action(run(show));
  common(memory.command('show <bot>').description("show a bot's memory")).action(run(show));
  common(memory.command('set <bot>').description('replace the notes from a file or stdin (one per line; start a line with 📌 to pin it)').option('--file <file>', 'read notes from a file (default: stdin)')).action(
    run(async (ref: string, o: Common & { file?: string }) => {
      if (!o.file && process.stdin.isTTY) throw new Error('Give the notes with --file <file>, or pipe them in.');
      const notes = parseNotes(o.file ? fs.readFileSync(o.file, 'utf8') : await readStdin());
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      const mem = await client.request<BotMemory>('PUT', `/bots/${enc(b.id)}/memory`, { notes });
      print(o, mem, () => `✔ ${b.name} now has ${mem.notes.length} memory note${mem.notes.length === 1 ? '' : 's'}.`);
    }),
  );
  common(memory.command('keep <bot> <suggestion>').description('keep a note the bot suggested').option('--text <text>', 'keep it with this wording instead')).action(
    run(async (ref: string, sid: string, o: Common & { text?: string }) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      const out = await client.post<BotMemory>(`/bots/${enc(b.id)}/memory/suggestions/${enc(sid)}/keep`, o.text ? { text: o.text } : {});
      print(o, out, () => `✔ Kept the note for ${b.name}.`);
    }),
  );
  common(memory.command('ignore <bot> <suggestion>').description('dismiss a suggested note')).action(
    run(async (ref: string, sid: string, o: Common) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      const out = await client.post<BotMemory>(`/bots/${enc(b.id)}/memory/suggestions/${enc(sid)}/ignore`);
      print(o, out, () => `✔ Ignored the suggestion for ${b.name}.`);
    }),
  );
}

// ---------- chat ----------

interface ChatFlags extends Common {
  attach?: string[];
  allow?: boolean;
}

/** Upload a file the way the web composer does; the id goes on the message. */
async function upload(client: CoxClient, file: string): Promise<string> {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`Can't find the file ${file}.`);
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  const res = await fetch(`http://127.0.0.1:${client.session.port}${API_PREFIX}/uploads`, { method: 'POST', headers: { [TOKEN_HEADER]: client.session.token }, body: form });
  const json = (await res.json().catch(() => null)) as (Attachment & { error?: string }) | null;
  if (!res.ok || !json?.id) throw new Error(json?.error ?? `Couldn't upload ${file} (${res.status}).`);
  return json.id;
}

/** `cox chat <bot> [message...]`: send a message and stream the reply, or open a live chat. */
export function registerChat(program: Command) {
  common(
    program
      .command('chat <bot> [message...]')
      .description('talk to a bot: send a message and stream the reply, or chat live (no message, in a terminal)')
      .option('--attach <file>', 'attach a file to the message (repeatable)', many)
      .option('--allow', "allow the bot's permission requests without asking (when not at a terminal)"),
  ).action(
    run(async (ref: string, words: string[], o: ChatFlags) => {
      const client = await connect(o);
      const b = await resolveBot(client, ref);
      let text = words.join(' ').trim();
      if (!text && !process.stdin.isTTY) text = (await readStdin()).trim();
      if (!text && !process.stdin.isTTY) throw new Error('Nothing to send. Pass a message: cox chat <bot> "…"');
      if (!text && o.json) throw new Error('--json needs a message: cox chat <bot> "…" --json');
      const ids = await Promise.all((o.attach ?? []).map((f) => upload(client, f)));
      await chat(client, b, text, ids, o);
    }),
  );
}

async function chat(client: CoxClient, bot: Bot, first: string, attachments: string[], o: ChatFlags) {
  const state: ChatState = newChat(bot.id);
  const repl = !first;
  const interactive = process.stdin.isTTY === true && !o.json;
  const write = (s: string) => {
    if (s && !o.json) process.stdout.write(s);
  };
  const note = (s: string) => {
    if (!o.json) console.error(s);
  };

  let rl: readline.Interface | undefined;
  let lineWaiter: ((s: string) => void) | undefined;
  const ask = (q: string): Promise<string> =>
    new Promise((resolve) => {
      if (!rl) rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      process.stdout.write(q);
      if (repl) lineWaiter = resolve;
      else rl.once('line', (l) => resolve(l));
    });

  let sock!: CoxSocket;
  let needsYou = false;
  const waiters: Array<() => void> = [];
  const finish = () => waiters.splice(0).forEach((w) => w());
  let chain: Promise<void> = Promise.resolve();

  const answerPermission = async (e: NonNullable<ReturnType<typeof reduceChat>['permission']>) => {
    let reply = { allow: !!o.allow, always: false };
    if (interactive) {
      write(`\n⚑ ${bot.name} asks to run ${e.tool}: ${e.summary}${e.reason ? `\n  (${e.reason})` : ''}\n`);
      reply = parsePermissionAnswer(await ask('  Allow? [y]es / [n]o / [a]lways: '));
    } else {
      note(`${o.allow ? 'Allowed' : 'Denied'} ${e.tool}: ${e.summary}${o.allow ? '' : ' (pass --allow to allow requests when not at a terminal)'}`);
    }
    sock.send({ type: ClientMessageType.Permission, requestId: e.requestId, allow: reply.allow, ...(reply.always ? { always: true } : {}) });
  };
  const answerQuestion = async (n: NonNullable<ReturnType<typeof reduceChat>['question']>) => {
    if (!interactive) {
      note(`\n? ${bot.name} asks: ${n.title}${n.body ? ` ${n.body}` : ''}\n  Answer it in the web app or with cox inbox, then run this again.`);
      needsYou = true;
      state.done = true;
      finish();
      return;
    }
    write(`\n? ${bot.name} asks: ${n.title}${n.body ? `\n  ${n.body}` : ''}\n${(n.options ?? []).map((x, i) => `  ${i + 1}. ${x}`).join('\n')}${n.options?.length ? '\n' : ''}`);
    const answer = parseAnswer(await ask('  Your answer: '), n.options);
    if (answer) sock.send({ type: ClientMessageType.Answer, notificationId: n.id, answer });
  };

  const onMessage = (m: ServerMessage) => {
    if (o.json) {
      if (isAbout(m, bot.id)) console.log(JSON.stringify(m));
    }
    const wasDone = state.done;
    const step = reduceChat(state, m);
    write(step.out);
    if (step.permission) {
      const e = step.permission;
      chain = chain.then(() => answerPermission(e));
    }
    if (step.question) {
      const n = step.question;
      chain = chain.then(() => answerQuestion(n));
    }
    if (state.done && !wasDone) {
      finish();
      if (repl) prompt();
    }
  };

  sock = await client.socket(onMessage);
  const prompt = () => {
    if (rl && !lineWaiter) rl.prompt();
  };

  const send = (text: string, ids?: string[]) => {
    beginTurn(state, text);
    sock.send({ type: ClientMessageType.Send, botId: bot.id, text, ...(ids?.length ? { attachments: ids } : {}) });
  };
  const stop = () => sock.send({ type: ClientMessageType.Stop, botId: bot.id });

  // One message: send, stream, exit when the bot goes idle. Ctrl-C stops the turn, a second one leaves.
  if (!repl) {
    let hits = 0;
    const onInt = () => {
      hits++;
      if (hits === 1 && !state.done) {
        note('\n  Stopping… (Ctrl-C again to leave)');
        stop();
      } else {
        sock.close();
        finish();
      }
    };
    process.on('SIGINT', onInt);
    send(first, attachments);
    await Promise.race([new Promise<void>((r) => waiters.push(r)), sock.closed]);
    await chain;
    process.off('SIGINT', onInt);
    rl?.close();
    sock.close();
    process.exitCode = needsYou ? 2 : state.failed || !state.started ? 1 : 0;
    return;
  }

  // Live chat.
  rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: `you › ` });
  console.log(`Chatting with ${bot.name} (${bot.id}). /stop  /steer <text>  /queue  /attach <file>  /exit. Ctrl-C stops a reply; twice leaves.`);
  let pendingAttach = [...attachments];
  let stopped = false;
  const leave = () => {
    sock.close();
    rl?.close();
  };
  rl.on('SIGINT', () => {
    if (!state.done && !stopped) {
      stopped = true;
      write('\n  Stopping… (Ctrl-C again to leave)\n');
      stop();
    } else leave();
  });
  rl.on('line', (raw) => {
    if (lineWaiter) {
      const w = lineWaiter;
      lineWaiter = undefined;
      w(raw);
      return;
    }
    const line = raw.trim();
    stopped = false;
    void (async () => {
      try {
        if (!line) return;
        if (line === '/exit' || line === '/quit') return leave();
        if (line === '/stop') return stop();
        if (line === '/queue') return void console.log(queueText(state.queue));
        if (line.startsWith('/steer')) {
          const t = line.slice(6).trim();
          if (!t) return void console.log('Usage: /steer <text>');
          return sock.send({ type: ClientMessageType.Steer, botId: bot.id, text: t });
        }
        if (line.startsWith('/attach')) {
          const f = line.slice(7).trim();
          if (!f) return void console.log('Usage: /attach <file>');
          pendingAttach.push(await upload(client, f));
          return void console.log(`  Attached ${path.basename(f)}; it goes with your next message.`);
        }
        // Anything else, including the bot's own /skill commands, goes to the bot.
        send(line, pendingAttach);
        pendingAttach = [];
      } catch (err) {
        console.error(`✖ ${(err as Error).message}`);
      } finally {
        if (state.done && !lineWaiter) prompt();
      }
    })();
  });
  rl.prompt();
  await Promise.race([new Promise<void>((r) => rl!.once('close', r)), sock.closed]);
  rl.close();
  sock.close();
}
