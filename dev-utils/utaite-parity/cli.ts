/**
 * Renders the {{Utaite}} call of every live article with the old and the new template
 * on the local wiki (nothing is saved there, or on the live wiki) and lists what differs.
 *
 *   node --env-file=<repo>/.env dev-utils/utaite-parity/cli.ts [--old=ded31af] [--new=ded31af] [--fetch] [--only=A,B]
 *
 * --new=<commit> compares two commits; without it, new is the files as they are now.
 * The articles are kept in .scratch/parity; --fetch reads them again.
 */
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { createClient } from '../wiki-audit/lib/api.ts';
import { diff, type Kind, type Rendered } from './parity.ts';

const run = promisify(execFile);
const option = (name: string): string | undefined =>
  process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
const DIR = `.scratch/parity${option('dir') ?? ''}`;
const SHARDS = 6;

/** Wiki title → file. */
const PAGES: Record<string, string> = {
  'Module:SNS/sites': 'wiki/modules/SNS/sites.lua', 'Module:Utaite/fields': 'wiki/modules/Utaite/fields.lua', 'Module:SNS': 'wiki/modules/SNS.lua', 'Module:Utaite': 'wiki/modules/Utaite.lua',
  'Module:TextCleaner': 'wiki/modules/TextCleaner.lua', 'Module:AffiliationParser': 'wiki/modules/AffiliationParser.lua',
  'Template:Utaite': 'wiki/templates/Utaite.wikitext', 'Template:TmBox': 'wiki/templates/TmBox icon.wikitext',
};
for (const t of ['YtC', 'Twitter', 'Instagram', 'Tiktok', 'Nicovideo', 'BBSpace', 'Line', 'Threads', 'Weibo', 'Bluesky', 'Twitcast', 'Twitch',
  'Spotify', 'Soundcloud', 'Nana', 'Booth', 'Marshmallow', 'Voiceblog', 'Fanbox', 'Pixiv/2', 'Litlink', 'Ameba', 'TuneCore', 'Apple Music',
  'Chzzk', 'Piapro']) PAGES[`Template:${t}`] = `wiki/templates/${t}.wikitext`;

function texts(commit: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [title, file] of Object.entries(PAGES)) {
    try {
      out[title] = commit
        ? execFileSync('git', ['show', `${commit}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
        : readFileSync(file, 'utf8');
    } catch { /* not in this version */ }
    if (out[title]) out[title] = out[title].replace(/\r\n/g, '\n').trimEnd();
  }
  return out;
}

/** The {{Utaite}} call of an article, with everything inside it. */
export function call(text: string): string | null {
  const start = text.search(/\{\{\s*utaite\s*(?:<!--[\s\S]*?-->\s*)*[|}\n]/i);
  if (start < 0) return null;
  for (let i = start, depth = 0; i < text.length - 1; i++) {
    if (text.startsWith('<!--', i)) { i = text.indexOf('-->', i) + 2; continue; }
    if (text.startsWith('{{', i)) { depth++; i++; } else if (text.startsWith('}}', i)) {
      depth--; i++;
      if (!depth) return text.slice(start, i + 1);
    }
  }
  return null;
}

async function articles(): Promise<Record<string, string>> {
  const file = '.scratch/parity/articles.json';
  if (existsSync(file) && option('fetch') === undefined) return JSON.parse(readFileSync(file, 'utf8'));
  const client = createClient(process.env.WIKI_API_URL!, 'UtaiteWikiInfoboxParity/1.0 (repo tooling; read-only)');
  const out: Record<string, string> = {};
  let more: Record<string, string> = {};
  do {
    const r = await client.query({ action: 'query', generator: 'embeddedin', geititle: 'Template:Utaite', geinamespace: '0', geilimit: '50',
      prop: 'revisions', rvprop: 'content', rvslots: 'main', ...more });
    for (const p of r.query?.pages ?? []) if (p.revisions) out[p.title] = p.revisions[0].slots.main.content;
    more = r.continue;
  } while (more);
  writeFileSync(file, JSON.stringify(out));
  return out;
}

async function render(name: string, overrides: Record<string, string>, pages: { title: string; wikitext: string; article: string }[]) {
  writeFileSync(`${DIR}/${name}.json`, JSON.stringify({ overrides, pages }));
  const wsl = (p: string) => '/mnt/' + resolve(p).replace(/\\/g, '/').replace(/^([A-Z]):/i, (_, d: string) => d.toLowerCase());
  const parts = await Promise.all(Array.from({ length: SHARDS }, async (_, i) => {
    const out = `${DIR}/${name}-${i + 1}.json`;
    await run('wsl', ['-d', 'Ubuntu-26.04', '--cd', '/var/www/utaite/w', '--', 'php', 'maintenance/run.php', wsl('dev-utils/utaite-parity/render.php'),
      `--job=${wsl(`${DIR}/${name}.json`)}`, `--out=${wsl(out)}`, `--shard=${i + 1}/${SHARDS}`], { maxBuffer: 1e8 });
    return JSON.parse(readFileSync(out, 'utf8')) as Record<string, Rendered>;
  }));
  return Object.assign({}, ...parts) as Record<string, Rendered>;
}

mkdirSync(DIR, { recursive: true });
const all = await articles();
const only = option('only')?.split(',');
const pages = Object.entries(all).filter(([t]) => !only || only.includes(t))
  .map(([title, article]) => ({ title, article, wikitext: `${call(article)}<references/>` }));
const without = pages.filter((p) => p.wikitext.startsWith('null'));
if (without.length) console.log(`no {{Utaite}} found in: ${without.map((p) => p.title).join(', ')}`);

const started = Date.now();
const before = await render('old', texts(option('old') ?? 'ded31af'), pages);
const after = await render('new', texts(option('new')), pages);
const count: Partial<Record<Kind, number>> = {};
const lines: string[] = [];
let different = 0;
for (const { title } of pages) {
  const differences = diff(before[title], after[title]);
  if (differences.length) different++;
  for (const d of differences) {
    count[d.kind] = (count[d.kind] ?? 0) + 1;
    lines.push(`${d.kind}\t${title}\t${d.detail}`);
  }
}
writeFileSync(`${DIR}/differences.txt`, lines.sort().join('\n'));
const total = (r: Record<string, Rendered>) => Object.values(r).reduce((s, p) => s + Math.min(...p.ms), 0);
console.log(`${pages.length} articles, ${different} differ, in ${Math.round((Date.now() - started) / 1000)} s`);
console.log(`parse time: old ${Math.round(total(before) / pages.length)} ms, new ${Math.round(total(after) / pages.length)} ms per article`);
console.log(count, `→ ${DIR}/differences.txt`);
