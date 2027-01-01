/**
 * Compares every use of a template: the live wiki has the old version, the local wiki the new one.
 * Reads only. It has to run before the new version is published to the live wiki.
 *
 *   node dev-utils/template-compare/cli.ts --template="Gallery"
 *
 *   --as="ServiceLink"    the new version has another name
 *   --limit=100           only the first 100 pages
 *   --only="A|B"          only these pages
 *
 * Redirects to the template are included. Result: .scratch/compare/<template>.txt
 *
 * It compares files, categories, links, addresses, errors and the visible text, not the HTML.
 * What a template reads from Bucket differs, because the local wiki has only sample articles.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { findLocalhost } from '../../dev-sync/lib/connect.ts';
import { findCalls } from '../servicelink/style.ts';
import { chunk, createClient, queryAll } from '../wiki-audit/lib/api.ts';
import { compare, facts, type Kind } from './facts.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const template = option('template');
if (!template) throw new Error('--template="Name" is missing');
const as = option('as');
const only = option('only')?.split('|').map((s) => s.trim());
const limit = Number(option('limit') ?? Infinity);
findLocalhost();
const UA = 'WikiTemplateCompare/1.0 (read-only)';
const live = createClient('https://utaite.wiki/w/api.php', UA);
const local = createClient('http://utaite.localhost/w/api.php', UA);

const redirects = await queryAll(live, { action: 'query', list: 'backlinks', bltitle: `Template:${template}`, blfilterredir: 'redirects', blnamespace: '10', bllimit: 'max' }, (d) => d.query.backlinks);
const upper = (s: string) => s.replace(/^./u, (c) => c.toUpperCase());
const names = [upper(template), ...redirects.map((r) => r.title.replace(/^Template:/, ''))];
const users: string[] = (await queryAll(live, { action: 'query', list: 'embeddedin', eititle: `Template:${template}`, eilimit: 'max', einamespace: '0|4|14' }, (d) => d.query.embeddedin)).map((p) => p.title);
const titles = (only ?? users).slice(0, limit);
console.log(`${names.join(', ')}: used on ${users.length} pages, comparing ${titles.length}`);

const pages: { title: string; calls: string[] }[] = [];
for (const some of chunk(titles, 50)) {
  const { query } = await live.query({ action: 'query', titles: some.join('|'), prop: 'revisions', rvprop: 'content', rvslots: 'main' });
  for (const p of query.pages) {
    const calls = [...new Set(findCalls(p.revisions?.[0].slots.main.content ?? '', names).map((c) => c.text))];
    if (calls.length) pages.push({ title: p.title, calls });
  }
}
const total = pages.reduce((n, p) => n + p.calls.length, 0);
if (!total) throw new Error('No calls found. A template used only by other templates has to be compared through those.');
console.log(`${total} calls on ${pages.length} pages; the others get it through another template`);

const CUT = '\n⟦next call⟧\n';
async function expand(wiki: typeof live, title: string, calls: string[]): Promise<string[]> {
  const { expandtemplates } = await wiki.query({ action: 'expandtemplates', title, prop: 'wikitext', text: calls.join(CUT) });
  const parts = expandtemplates.wikitext.split(CUT.trim());
  if (parts.length !== calls.length) throw new Error(`${parts.length} of ${calls.length} calls came back`);
  return parts;
}

const count: Partial<Record<Kind, number>> = {};
const lines: string[] = [];
const failed: string[] = [];
let different = 0;
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < pages.length) {
    const { title, calls } = pages[next++];
    try {
      const renamed = as ? calls.map((c) => c.replace(/^\{\{[^|}]*/, `{{${as}`)) : calls;
      const [before, after] = await Promise.all([expand(live, title, calls), expand(local, title, renamed)]);
      calls.forEach((call, i) => {
        const found = compare(facts(before[i]), facts(after[i]));
        if (!found.length) return;
        different++;
        for (const { kind } of found) count[kind] = (count[kind] ?? 0) + 1;
        lines.push(`## ${title}\n${call.replace(/\s+/g, ' ').slice(0, 300)}\n${found.map((d) => `  ${d.kind}: ${d.detail}`).join('\n')}`);
      });
    } catch (error: any) { failed.push(`${title}: ${error.message}`); }
  }
}));
const file = `.scratch/compare/${template.replace(/[^\w -]/g, '_')}.txt`;
mkdirSync('.scratch/compare', { recursive: true });
writeFileSync(file, [...(failed.length ? [`NOT COMPARED\n${failed.join('\n')}`] : []), ...lines.sort()].join('\n\n'));
console.log(`${different} of ${total} calls differ`, count, `→ ${file}`);
if (failed.length) { console.log(`NOT COMPARED: ${failed.length} pages, listed at the top of the file`); process.exitCode = 1; }
