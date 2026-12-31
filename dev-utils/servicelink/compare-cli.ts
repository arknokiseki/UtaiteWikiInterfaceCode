/**
 * Compares the address of every {{L}}, {{Sl}}, {{LL}} and {{LType2}} on the live wiki with
 * what {{ServiceLink}} makes of it on the local wiki. Reads only; about a minute.
 *
 *   node dev-utils/servicelink/compare-cli.ts [--old=<API of the wiki with the old templates>]
 *
 * It needs the old templates on the live wiki, so it is for before publishing.
 * Result: .scratch/servicelink/differences.txt
 */
import dns from 'node:dns';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { findCalls } from './style.ts';

const LIVE = 'https://utaite.wiki/w/api.php';
const OLD = process.argv.find((a) => a.startsWith('--old='))?.slice(6) ?? LIVE;
const LOCAL = 'http://utaite.localhost/w/api.php';
const TEMPLATES = ['L', 'Sl', 'LL', 'LType2'];
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);

async function api(url: string, params: Record<string, string>): Promise<any> {
  const r = await fetch(url, {
    method: 'POST', headers: { 'User-Agent': 'UtaiteWikiLinkCompare/1.0 (repo tooling; read-only)' },
    body: new URLSearchParams({ format: 'json', formatversion: '2', ...params }), signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const json: any = await r.json();
  if (json.error) throw new Error(`${url}: ${json.error.info}`);
  return json;
}
/** Runs the jobs, four at a time. */
async function all<T, R>(items: T[], job: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < items.length) { const i = next++; out[i] = await job(items[i]); }
  }));
  return out;
}
const chunks = <T>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** The first address in the output of each call. */
async function addresses(url: string, calls: string[]): Promise<string[]> {
  const text = calls.map((c, i) => `<div id="sl-${i}">${c}</div>`).join('\n');
  const html: string = (await api(url, { action: 'parse', contentmodel: 'wikitext', title: 'Sandbox', prop: 'text', disablelimitreport: '1', text })).parse.text;
  const parts = html.split(/<div id="sl-\d+">/).slice(1);
  if (parts.length !== calls.length) throw new Error(`${url}: ${parts.length} of ${calls.length} links came back`);
  return parts.map((p) => (/href="([^"]*)"/.exec(p)?.[1] ?? '').replace(/&amp;/g, '&'));
}

const titles = new Set<string>();
for (const t of TEMPLATES) {
  let more: Record<string, string> = {};
  do {
    const r = await api(LIVE, { action: 'query', list: 'embeddedin', eititle: `Template:${t}`, eilimit: '500', einamespace: '0|14|3000', ...more });
    for (const p of r.query.embeddedin) titles.add(p.title);
    more = r.continue;
  } while (more);
}
const found = new Map<string, string>(); // call → a page that has it
let total = 0;
await all(chunks([...titles], 50), async (some) => {
  const r = await api(LIVE, { action: 'query', titles: some.join('|'), prop: 'revisions', rvprop: 'content', rvslots: 'main' });
  for (const p of r.query.pages) {
    for (const c of findCalls(p.revisions?.[0].slots.main.content ?? '', TEMPLATES)) { total++; if (!found.has(c.text)) found.set(c.text, p.title); }
  }
});
const calls = [...found.keys()];
console.log(`${total} links on ${titles.size} pages, ${calls.length} different`);

const groups = chunks(calls, 200);
const [before, after] = await Promise.all([
  all(groups, (g) => addresses(OLD, g)),
  all(groups, (g) => addresses(LOCAL, g.map((c) => c.replace(/^\{\{[^|}]*/, '{{ServiceLink')))),
]).then((r) => r.map((x) => x.flat()));

const list = readFileSync('wiki/modules/ServiceLink/sites.lua', 'utf8').replace(/^--.*$/gm, '');
const codes = new Set([...list.matchAll(/\{ key = '([^']+)', name =|names = \{([^}]*)\}/g)]
  .flatMap((m) => m[1] ? [m[1]] : [...m[2].matchAll(/'([^']+)'/g)].map((n) => n[1])));
function reason(call: string): string {
  const [name, code = '', id = '', third = ''] = call.slice(2, -2).split('|').map((s) => s.trim());
  if (/\|[^|]*=/.test(call)) return '= in a value';
  if (!codes.has(code.toLowerCase())) return 'unknown site';
  if (['external', 'other', 'other shop', 'other shops'].includes(code.toLowerCase())) return 'unknown site';
  if (code.toLowerCase() === 'booth' && (!third || !id)) return 'booth without store or id';
  if (!id) return 'no id';
  if (code !== code.toLowerCase()) return 'capitals';
  if (/^(l|sl)$/i.test(name) && /^(spotify|spotify-track|sixfonia|three)$/.test(code)) return 'address of LType2 wins';
  return 'UNEXPECTED';
}
const lines: Record<string, string[]> = {};
calls.forEach((c, i) => {
  if (before[i] !== after[i]) (lines[reason(c)] ??= []).push(`${found.get(c)}\t${c}\n    old ${before[i]}\n    new ${after[i]}`);
});
mkdirSync('.scratch/servicelink', { recursive: true });
writeFileSync('.scratch/servicelink/differences.txt', Object.entries(lines).map(([k, v]) => `== ${k} (${v.length})\n${v.join('\n')}`).join('\n\n'));
console.log(Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, v.length])), '→ .scratch/servicelink/differences.txt');
