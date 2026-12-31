/**
 * Publishes {{ServiceLink}}, which replaces {{L}}, {{Sl}}, {{LL}} and {{LType2}}.
 * Dry run by default: prints what would change. --write saves it.
 *
 *   node dev-sync/deploy-servicelink.ts --env=.env --step=code|styles|redirects|docs [--write] [--force]
 *
 * The steps go out in this order. styles has to come before redirects: it marks the links
 * outside album cards that stay small, and the old templates ignore the mark.
 * It stops at a page that is neither the new version nor the one from before this work
 * (BASE): then somebody has edited it on the wiki. --force saves it anyway.
 */
import { Mwn } from 'mwn';
import { execFileSync } from 'node:child_process';
import dns from 'node:dns';
import { readFileSync } from 'node:fs';
import { addStyle } from '../dev-utils/servicelink/style.ts';

const BASE = '723b0a3';
const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const step = option('step');
const WRITE = process.argv.includes('--write');
const FORCE = process.argv.includes('--force');

const template = (name: string): [string, string] => [`Template:${name}`, `wiki/templates/${name}.wikitext`];
const STEPS: Record<string, { summary: string; pages: [page: string, file: string][] }> = {
  // The list before the module: the module needs it
  code: {
    summary: 'One template for icon and logo links to other sites',
    pages: [
      ['Module:ServiceLink/sites', 'wiki/modules/ServiceLink/sites.lua'],
      ['Module:ServiceLink', 'wiki/modules/ServiceLink.lua'],
      ['Category:Service links to check', 'wiki/categories/Service links to check.wikitext'],
      template('ServiceLink/doc'),
      template('ServiceLink'),
    ],
  },
  redirects: {
    summary: 'Merged into Template:ServiceLink',
    pages: ['L', 'Sl', 'LL', 'LType2', 'L/doc', 'Sl/doc', 'LType2/doc'].map(template),
  },
  docs: {
    summary: 'Documentation for Template:ServiceLink',
    pages: [
      ['Module:ServiceLink/doc', 'wiki/modules/ServiceLink/doc.wikitext'],
      ['Module:ServiceLink/sites/doc', 'wiki/modules/ServiceLink/sites/doc.wikitext'],
      ['Module:SNS/doc', 'wiki/modules/SNS/doc.wikitext'],
      ...['External/doc', 'SongBox/doc', 'SongPage/Preload', 'Archive/SongPage/Preload', 'Album/doc', 'Album/preload', 'UtaiteUnit/preload'].map(template),
    ],
  },
};
const STYLES: { templates: string[]; style: 'icon' | 'text'; pages: string[] }[] = [
  { templates: ['L', 'Sl'], style: 'icon', pages: ['Category:XYZ', 'Cristina Vee', 'DAYBREAK FRONTLINE/Male Utaite', 'Gazelle', 'Hanatan/Songs',
    'Meramipop', 'Meramipop/Songs', 'ꜱᴜᴄʜ', 'Yuuki Aoi'] },
  { templates: ['LL'], style: 'text', pages: ['Category:Hexenring', 'Amatsuki/Songs/Original/Heartful Edge'] },
];

/** Links with a typing mistake that the old templates hid: they would lead to the wrong shop. */
const FIXES: { page: string; from: RegExp; to: string }[] = [
  { page: 'Dasoku/Discography', from: /(\{\{sl\|three\|\d+)(\{\{sl\|amazon\|\w+\}\})\}\}/g, to: '$1}}$2' },
];

const clean = (s: string) => s.replace(/\r/g, '').trimEnd();
function base(file: string): string | null {
  try {
    return execFileSync('git', ['show', `${BASE}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return null; }
}

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);

if (step !== 'styles' && !STEPS[step ?? '']) throw new Error(`Unknown step ${step}`);
process.loadEnvFile(option('env') ?? '.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${new URL(process.env.WIKI_API_URL!).host}`);
/** When the version we read was saved: with it the wiki refuses to overwrite a newer one. */
const readAt: Record<string, string | undefined> = {};
const read = async (page: string): Promise<string | null> => {
  const r = await bot.read(page, { redirects: false });
  readAt[page] = r.revisions?.[0]?.timestamp;
  return r.missing ? null : r.revisions?.[0]?.content ?? null;
};

if (step === 'styles') {
  let links = 0;
  for (const { templates, style, pages } of STYLES) {
    for (const page of pages) {
      const old = await read(page);
      if (old === null) { console.log(`missing  ${page}`); continue; }
      const text = addStyle(old, templates, style);
      const added = text.split(`|style=${style}`).length - old.split(`|style=${style}`).length;
      links += added;
      console.log(`${added ? 'changes ' : 'same    '} ${page}: ${added} links`);
      if (process.argv.includes('--lines')) {
        const before = old.split('\n');
        text.split('\n').forEach((line, i) => { if (line !== before[i]) console.log(`    ${line.trim()}`); });
      }
      // edit() reads the page again and gives an edit conflict if it changed meanwhile
      if (WRITE && added) {
        await bot.edit(page, (rev) => ({ text: addStyle(rev.content, templates, style), summary: 'Small icons for links outside album cards', minor: true }));
        console.log(`saved    ${page}`);
      }
    }
  }
  console.log(`${links} links`);
  for (const { page, from, to } of FIXES) {
    const old = await read(page);
    const wrong = old?.match(from) ?? [];
    for (const w of wrong) console.log(`fix      ${page}: ${w} → ${w.replace(from, to)}`);
    if (WRITE && wrong.length) {
      await bot.edit(page, (rev) => ({ text: rev.content.replace(from, to), summary: 'Missing braces in shop links', minor: true }));
      console.log(`saved    ${page}`);
    }
  }
} else {
  const { pages, summary } = STEPS[step!];
  // Old names that lead to a template that isn't there would break every link
  if (step === 'redirects') {
    for (const [page, file] of STEPS.code.pages) {
      if (clean(await read(page) ?? '') !== clean(readFileSync(file, 'utf8'))) throw new Error(`${page} isn't published yet: run --step=code first`);
    }
  }
  for (const [page, file] of pages) {
    const text = readFileSync(file, 'utf8');
    const live = await read(page);
    const old = base(file);
    const same = live !== null && clean(live) === clean(text);
    const edited = live !== null && !same && (old === null || clean(live) !== clean(old));
    const state = same ? 'same' : live === null ? 'new' : edited ? 'EDITED ON THE WIKI' : 'changes';
    if (!WRITE || same) { console.log(`${state.padEnd(8)} ${page}`); continue; }
    if (edited && !FORCE) {
      console.log(`STOPPED: ${page} was edited on the wiki. Nothing after it was saved.`);
      process.exitCode = 1;
      break;
    }
    const r = await bot.save(page, text, summary, readAt[page] ? { basetimestamp: readAt[page] } : { createonly: true });
    console.log(`saved    ${page} → ${r.newrevid}`);
  }
}
