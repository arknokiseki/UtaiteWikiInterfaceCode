/**
 * Helps to merge the discography pages of one artist into <Artist>/Discography.
 * Reads the live wiki, writes only into .scratch/discography/<Artist>/.
 *
 *   node dev-utils/discography/cli.ts fetch --artist="Rib" [--also="Rib Albums|Other page"]
 *   node dev-utils/discography/cli.ts check --artist="Rib"
 *
 * fetch saves the old pages (old/*.wikitext), what links to them (links.json), and an empty list
 *   of redirects (redirects.json). A folder that has a merged.wikitext is not fetched again.
 * check needs merged.wikitext. It renders the old pages and the new text on the live wiki without
 *   saving, and lists what is missing. When redirects.json is filled in, and no error, image,
 *   track or anchor is open, it writes plan.json for dev-sync/publish.ts.
 *   --accept-lost writes the plan although something is missing: only after looking at every line.
 *
 * redirects.json: old page → the heading or anchor of the new page where its albums start.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chunk, createClient, queryAll } from '../wiki-audit/lib/api.ts';
import { anchor, anchorsIn, compare, read, type Render } from './render.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const command = process.argv[2];
const artist = option('artist');
if (!['fetch', 'check'].includes(command) || !artist) throw new Error('Usage: cli.ts fetch|check --artist="Name"');
const MAIN = `${artist}/Discography`;
const DIR = `.scratch/discography/${artist.replace(/[<>:"|?*\\/]/g, '_')}`;
const MERGED = `${DIR}/merged.wikitext`;
const live = createClient('https://utaite.wiki/w/api.php', 'WikiDiscographyMerge/1.0 (read-only)');
interface Old { title: string; revid: number; file: string }
interface Link { from: string; title: string; anchor: string }
const json = <T>(file: string): T => JSON.parse(readFileSync(`${DIR}/${file}`, 'utf8'));
const save = (file: string, data: unknown) => writeFileSync(`${DIR}/${file}`, `${JSON.stringify(data, null, 2)}\n`);

async function content(titles: string[]): Promise<{ title: string; revid: number; text: string }[]> {
  const out = [];
  for (const some of chunk(titles, 50)) {
    const { query } = await live.query({ action: 'query', titles: some.join('|'), prop: 'revisions', rvprop: 'ids|content', rvslots: 'main' });
    for (const p of query.pages) if (p.revisions) out.push({ title: p.title, revid: p.revisions[0].revid, text: p.revisions[0].slots.main.content });
  }
  return out;
}

if (command === 'fetch') {
  if (existsSync(MERGED)) throw new Error(`${MERGED} is there already. Delete ${DIR} to start again.`);
  const found = await queryAll(live, { action: 'query', list: 'allpages', apprefix: MAIN, apnamespace: '0', apfilterredir: 'nonredirects', aplimit: 'max' }, (d) => d.query.allpages);
  const also = (option('also') ?? '').split('|').map((s) => s.trim()).filter(Boolean);
  const titles = [...found.map((p) => p.title).filter((t) => t === MAIN || t.startsWith(`${MAIN}/`)), ...also];
  const pages = await content(titles);
  const missing = titles.filter((t) => !pages.some((p) => p.title === t));
  if (missing.length) throw new Error(`Not on the wiki: ${missing.join(', ')}`);
  mkdirSync(`${DIR}/old`, { recursive: true });
  const old: Old[] = pages.map(({ title, revid, text }, i) => {
    const file = `old/${String(i + 1).padStart(2, '0')}.wikitext`;
    writeFileSync(`${DIR}/${file}`, text);
    const n = (re: RegExp) => (text.match(re) ?? []).length;
    console.log(`${file}  ${title}: ${n(/\{\{\s*Album(Type2)?\s*[|\n]/gi)} albums, ${n(/^\s*\|\s*(track|t)\d+(title|t)\s*=\s*\S/gim)} tracks, ${n(/\{\{\s*TabberType2|<tabber/gi)} tabbers, ${text.length} characters`);
    return { title, revid, file };
  });
  save('pages.json', old);

  const from = new Set<string>();
  for (const { title } of old) {
    for (const p of await queryAll(live, { action: 'query', list: 'backlinks', bltitle: title, blredirect: '1', bllimit: 'max' }, (d) => d.query.backlinks.flatMap((b: any) => [b, ...(b.redirlinks ?? [])]))) from.add(p.title);
  }
  const links: Link[] = (await content([...from])).flatMap((p) => anchorsIn(p.text, old.map((o) => o.title)).map((l) => ({ from: p.title, ...l })));
  save('links.json', links);
  save('redirects.json', Object.fromEntries(old.filter((o) => o.title !== MAIN).map((o) => [o.title, ''])));
  console.log(`${from.size} pages link here, ${links.length} links lead to an anchor (links.json)\n→ ${DIR}`);
} else {
  const old = json<Old[]>('pages.json');
  const links = json<Link[]>('links.json');
  const redirects = json<Record<string, string>>('redirects.json');
  const text = readFileSync(MERGED, 'utf8').replace(/\r/g, '').trim();
  const parse = async (params: Record<string, string>): Promise<Render> => {
    const { parse: p } = await live.query({ action: 'parse', prop: 'text|images|externallinks|categories', disablelimitreport: '1', ...params });
    return read({ ...p, categories: p.categories.map((c: any) => c.category) });
  };
  // A page that another old page shows would count twice
  const shown = new Set<string>();
  for (const { title } of old) {
    const { query } = await live.query({ action: 'query', list: 'embeddedin', eititle: title, eilimit: 'max' });
    if (query.embeddedin.some((p: any) => p.title !== title && old.some((o) => o.title === p.title))) shown.add(title);
  }
  const before: Render[] = [];
  for (const { title, revid } of old) if (!shown.has(title)) before.push(await parse({ oldid: String(revid) }));
  const after = await parse({ title: MAIN, contentmodel: 'wikitext', text });
  const { lost, fewer, added } = compare(before, after);
  const sum = (r: Render[]) => r.reduce((n, p) => n + [...p.rows.values()].reduce((a, b) => a + b, 0), 0);
  console.log(`albums ${before.reduce((n, p) => n + p.albums, 0)} → ${after.albums}, tracks ${sum(before)} → ${sum([after])}`);

  const open: string[] = [];
  const list = (name: string, items: string[], stops: boolean) => {
    if (!items.length) return;
    console.log(`\n${name} (${items.length})\n  ${items.slice(0, 60).join('\n  ')}${items.length > 60 ? `\n  … ${items.length - 60} more` : ''}`);
    if (stops) open.push(name);
  };
  list('ERRORS on the new page', after.errors, true);
  list('LOST', lost, !process.argv.includes('--accept-lost'));
  list('LINKS that would lead nowhere', links.filter((l) => !after.ids.has(l.anchor)).map((l) => `#${l.anchor}  from ${l.from}`), true);
  list('REDIRECTS without an anchor in redirects.json', Object.keys(redirects).filter((t) => !redirects[t]), true);
  list('REDIRECTS to an anchor that is not on the new page', Object.entries(redirects).filter(([, a]) => a && !after.ids.has(anchor(a))).map(([t, a]) => `${t} → #${a}`), true);
  list('In use on the new page more than once, so links only reach the first', after.repeatedIds, false);
  list('Fewer times than before (right for tracks that editions share)', fewer, false);
  list('New or changed tracks', added, false);
  if (open.length) { console.log(`\nNo plan yet: ${open.join('; ')}`); process.exit(1); }

  const main = old.find((o) => o.title === MAIN);
  save('plan.json', [
    { title: MAIN, base: main?.revid ?? null, file: MERGED, summary: `Merge the discography pages into one page (${after.albums} albums)` },
    ...old.filter((o) => o.title !== MAIN).map((o) => ({ title: o.title, base: o.revid, text: `#REDIRECT [[${MAIN}#${redirects[o.title]}]]`, summary: `Merged into [[${MAIN}]]` })),
  ]);
  console.log(`\n→ ${DIR}/plan.json`);
}
