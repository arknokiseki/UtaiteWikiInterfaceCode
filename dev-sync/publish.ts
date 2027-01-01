/**
 * Saves pages to the local or the live wiki: from the files under wiki/, or from a plan.
 * Gadgets and site interface code go through sync.ts instead.
 *
 *   node dev-sync/publish.ts --pages="Module:Gallery|Template:Gallery"
 *   node dev-sync/publish.ts --plan=.scratch/discography/Rib/plan.json
 *
 *   --wiki=local|live     default: local
 *   --write               saves; without it the script only shows what would change
 *   --summary="..."       edit summary, needed with --write (a plan can have its own)
 *   --overwrite="A|B"     replaces these pages although somebody edited them on the wiki
 *
 * Pages are saved in the order given: styles, data and modules before the templates that use them.
 * A page whose name doesn't lead to its file is written as "Title=wiki/path/to/file".
 * A plan is a JSON list of { title, base, file or text, summary? }. base is the revision ID the
 * text was made from, or null for a new page. The local wiki has other IDs, so there base is ignored.
 *
 * Nothing at all is saved when one page is locked for the bot, was edited on the wiki, or is gone.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect, type WikiName } from './lib/connect.ts';
import { candidates, clean, parsePages, stateOfFile, stateOfPlan, type State } from './lib/pages.ts';

interface PlanEntry { title: string; base: number | null; file?: string; text?: string; summary?: string }
interface Job { title: string; text: string; summary: string; file?: string; base?: number | null }
interface Live { text: string; revid: number; user: string; timestamp: string; comment: string }

const KNOWN = ['pages', 'plan', 'wiki', 'write', 'summary', 'overwrite'];
const unknown = process.argv.slice(2).filter((a) => !KNOWN.some((k) => a === `--${k}` || a.startsWith(`--${k}=`)));
if (unknown.length) throw new Error(`Unknown option: ${unknown.join(' ')}`);
const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const WRITE = process.argv.includes('--write');
const wiki = (option('wiki') ?? 'local') as WikiName;
if (!['local', 'live'].includes(wiki)) throw new Error('--wiki has to be local or live');
const summary = option('summary') ?? '';
const overwrite = new Set(parsePages(option('overwrite') ?? '').map((p) => p.title));
if (!option('pages') === !option('plan')) throw new Error('Give either --pages or --plan');

const read = (file: string) => readFileSync(file, 'utf8').replace(/\r/g, '').trim();
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1e8 });
/** Every committed version of a file, newest first. */
function versions(file: string): string[] {
  return git('log', '--format=%H', '--', file).split('\n').filter(Boolean).flatMap((commit) => {
    try { return [git('show', `${commit}:${file}`)]; } catch { return []; } // the commit that deleted it
  });
}

const jobs: Job[] = option('plan')
  ? (JSON.parse(readFileSync(option('plan')!, 'utf8')) as PlanEntry[]).map((entry) => {
    if (entry.base === undefined) throw new Error(`${entry.title} has no base in the plan`);
    if ((entry.file === undefined) === (entry.text === undefined)) throw new Error(`${entry.title} needs either file or text in the plan`);
    return { title: entry.title, text: entry.text ?? read(entry.file!), summary: entry.summary ?? summary, base: entry.base };
  })
  : parsePages(option('pages')!).map(({ title, file }) => {
    const found = file ? [file].filter((f) => existsSync(f)) : candidates(title).filter((f) => existsSync(f));
    if (found.length !== 1) throw new Error(`${title}: ${found.length ? `more than one file (${found.join(', ')})` : `no file, looked for ${file ?? candidates(title).join(', ')}`}`);
    return { title, file: found[0], text: read(found[0]), summary };
  });
const titles = jobs.map((job) => job.title);
if (new Set(titles).size !== titles.length) throw new Error('A page is in the list twice');
const stray = [...overwrite].filter((title) => !titles.includes(title));
if (stray.length) throw new Error(`--overwrite names pages that aren't in the list: ${stray.join(', ')}`);
if (jobs.some((job) => !job.text)) throw new Error(`Empty text for ${jobs.filter((job) => !job.text).map((job) => job.title).join(', ')}`);
if (WRITE && jobs.some((job) => !job.summary)) throw new Error('--write needs --summary="..."');

const bot = await connect(wiki);
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} the ${wiki} wiki, ${jobs.length} pages`);

/** The pages as they are now, and which of them this account may not save. */
async function look(): Promise<{ live: Map<string, Live | null>; locked: string[] }> {
  const live = new Map<string, Live | null>();
  const locked: string[] = [];
  for (let i = 0; i < titles.length; i += 20) {
    const { query } = await bot.request({
      action: 'query', titles: titles.slice(i, i + 20), prop: 'revisions|info', rvprop: 'ids|content|user|timestamp|comment', rvslots: 'main',
      intestactions: 'edit|create', formatversion: 2,
    }, { method: 'POST' }) as any;
    const asked = new Map<string, string>((query.normalized ?? []).map((n: any) => [n.to, n.from]));
    for (const page of query.pages) {
      const title = asked.get(page.title) ?? page.title;
      const revision = page.revisions?.[0];
      live.set(title, page.missing ? null : { ...revision, text: revision.slots.main.content });
      if (!page.actions.edit || (page.missing && !page.actions.create)) locked.push(title);
    }
  }
  return { live, locked };
}

const { live, locked } = await look();
const stops: string[] = [];
const todo: Job[] = [];
for (const job of jobs) {
  const now = live.get(job.title);
  if (now === undefined) throw new Error(`The wiki didn't answer for ${job.title}`);
  // On the local wiki a plan is only tried out
  const state: State = job.file
    ? stateOfFile(now?.text ?? null, job.text, now && clean(now.text) !== clean(job.text) ? versions(job.file) : [])
    : stateOfPlan(now, job.text, wiki === 'live' ? job.base! : now?.revid ?? null);
  const who = now && state !== 'same' ? `  (last edit: ${now.user}, ${now.timestamp}, "${now.comment}")` : '';
  console.log(`${state.padEnd(8)} ${job.title}${who}`);
  if (state === 'same') continue;
  todo.push(job);
  if (locked.includes(job.title)) stops.push(`${job.title} is locked: this account may not save it`);
  if (state === 'EDITED' && !overwrite.has(job.title)) stops.push(`${job.title} was edited on the wiki: bring that edit into the new text first`);
  if (state === 'GONE') stops.push(`${job.title} doesn't exist any more`);
}
if (stops.length) {
  console.log(`\n${WRITE ? 'Nothing was saved' : 'This would stop --write'}:\n  ${stops.join('\n  ')}`);
  process.exitCode = 1;
} else if (WRITE) {
  let saved = 0;
  for (const job of todo) {
    const now = live.get(job.title);
    try {
      // The wiki refuses the save if somebody edits the page in the meantime
      const result = await bot.save(job.title, job.text, job.summary, now ? { baserevid: now.revid, nocreate: true } : { createonly: true });
      saved++;
      console.log(`saved    ${job.title} → ${result.newrevid ?? 'no change'}`);
    } catch (error: any) { // not the whole error: it has the login token in it
      console.log(`\nSTOPPED at ${job.title}: ${error.code ?? ''} ${error.info ?? error.message}\n${saved} of ${todo.length} pages were saved, nothing after this one.`);
      process.exit(1);
    }
  }
  const after = (await look()).live;
  const wrong = jobs.filter((job) => clean(after.get(job.title)?.text ?? '') !== clean(job.text));
  console.log(wrong.length ? `\nDIFFERENT on the wiki after saving: ${wrong.map((job) => job.title).join(', ')}` : `\nSaved ${saved} pages. Every page on the wiki has the new text.`);
  if (wrong.length) process.exitCode = 1;
}
