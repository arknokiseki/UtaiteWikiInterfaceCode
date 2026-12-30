/**
 * Publishes the pages of Utaodo Collection from wiki/. The data pages come from
 * dev-utils/utaodo/import-cli.ts, between the steps "code" and "pages".
 *
 *   node dev-sync/deploy-utaodo.ts --step=code|pages|redirects|articles|menu [--env=.env] [--write]
 *        [--articles="Yuuki Aoi,NORISTRY"]
 *
 * Dry run by default: it shows what would change and keeps a copy of every page in
 * utaodo.local/before. --write saves only pages that still look like that copy.
 */
import { Mwn } from 'mwn';
import dns from 'node:dns';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SEASONS } from '../dev-utils/utaodo/seasons.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const step = option('step') ?? '';
const WRITE = process.argv.includes('--write');
const MAIN = 'Utaodo Collection';
const RESULTS = '{{Utaodo Collection results}}';

/** The new text of a page, from its text now (null: it doesn't exist). */
type Change = (now: string | null) => string;
const file = (path: string): Change => () => readFileSync(path, 'utf8');
const redirect = (target: string): Change => () => `#REDIRECT [[${target}]]`;

/** Puts the results at the end of the section about collaborations, or before the gallery or trivia. */
const withResults: Change = (now) => {
  if (now === null) throw new Error('the article does not exist');
  if (/\{\{\s*Utaodo Collection results/i.test(now)) return now;
  const headings = [...now.matchAll(/^==([^=].*?)==[ \t]*$/gm)];
  const collabs = headings.findIndex((h) => /^\s*Affiliations and Collaboration Projects\s*$/.test(h[1]));
  const next = collabs >= 0 ? headings[collabs + 1] : headings.find((h) => /Gallery|Trivia|External Links|References/.test(h[1]));
  if (!next) throw new Error('no place found for the results');
  return `${now.slice(0, next.index).trimEnd()}\n\n${RESULTS}\n\n${now.slice(next.index)}`;
};
const inMenu: Change = (now) => {
  if (now === null) throw new Error('the menu does not exist');
  const entry = `** ${MAIN}|${MAIN}`;
  if (now.includes(entry)) return now;
  const events = now.match(/^\* ?Events\n(?:\*\*.*\n)+/m);
  if (!events) throw new Error('no Events column');
  return now.replace(events[0], `${events[0]}${entry}\n`);
};

const template = (name: string): [string, Change][] => [
  [`Template:${name}/doc`, file(`wiki/templates/${name}/doc.wikitext`)], [`Template:${name}`, file(`wiki/templates/${name}.wikitext`)]];
const old = 'Festival/Utattemita Collection';
const autumn = `${MAIN}/2024/Autumn`;
const spring = `${MAIN}/2024/Spring`;

const STEPS: Record<string, () => [page: string, change: Change][]> = {
  code: () => [
    // Bots can't save this one on the live wiki: an administrator has to
    ['Bucket:Utaodo results', file('wiki/buckets/Utaodo results.json')],
    ['Category:Utaodo Collection pages with accounts to check', file('wiki/categories/Utaodo Collection pages with accounts to check.wikitext')],
    ['Module:Utaodo Collection/seasons', file('wiki/modules/Utaodo Collection/seasons.lua')],
    ['Module:Utaodo Collection/doc', file('wiki/modules/Utaodo Collection/doc.wikitext')],
    ['Module:Utaodo Collection', file('wiki/modules/Utaodo Collection.lua')],
    ['Template:Utaodo Collection/styles.css', file('wiki/templates/Utaodo Collection/styles.css.css')],
    ...['season', 'seasons', 'results'].flatMap((name) => template(`${MAIN} ${name}`)),
  ],
  pages: () => [
    ...SEASONS.map(({ page }): [string, Change] => [page, file('wiki/pages/season.wikitext')]),
    [MAIN, file(`wiki/pages/${MAIN}.wikitext`)],
  ],
  redirects: () => [
    ...[old, 'Festival/Utacolle', 'Festival/Utakore', 'Utacolle', 'Utattemita Collection'].map((page): [string, Change] => [page, redirect(MAIN)]),
    ...['', '/top100', '/top100/en', '/rookie', '/group', '/producer'].map((page): [string, Change] => [`${old}/2024/Fall${page}`, redirect(autumn)]),
    [`${old}/top100/en`, redirect(autumn)],
    ...['', '/group', '/producer'].map((page): [string, Change] => [`${old}/2024/Spring${page}`, redirect(spring)]),
    [`${old}/2025/Spring`, redirect(`${MAIN}/2025/Spring`)],
    ['Festival', (now) => (now ?? '').replace('link=Festival/Utacolle|Utattemita Collection', `link=${MAIN}|${MAIN}`)
      .replace('>Utattemita Collection</h3>', `>${MAIN}</h3>`)],
  ],
  articles: () => (option('articles') ?? '').split(',').map((a) => a.trim()).filter(Boolean).map((page) => [page, withResults]),
  menu: () => [['MediaWiki:Sidebar', inMenu]],
};
const SUMMARIES: Record<string, string> = {
  code: 'Rankings of Utaodo Collection', pages: 'Rankings of Utaodo Collection', redirects: 'Moved to the new pages of Utaodo Collection',
  articles: 'Results in Utaodo Collection', menu: 'Add Utaodo Collection to Events',
};
if (!STEPS[step]) throw new Error(`--step= has to be one of ${Object.keys(STEPS).join(', ')}`);

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);
const env = option('env') ?? '.env.local';
process.loadEnvFile(env);
if (env === '.env.local') process.env.WIKI_API_URL = 'http://utaite.localhost/w/api.php';
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME, password: process.env.BOT_PASSWORD,
  userAgent: process.env.BOT_USERAGENT, silent: true,
});
const { host } = new URL(process.env.WIKI_API_URL!);
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${host}`);

const clean = (s: string): string => { try { return JSON.stringify(JSON.parse(s)); } catch { return s.replace(/\r/g, '').trimEnd(); } };
const folder = `utaodo.local/before/${host.replace(/\W/g, '-')}`;
mkdirSync(folder, { recursive: true });

for (const [page, change] of STEPS[step]()) {
  const now: string | null = await bot.read(page, { redirects: false }).then((r) => (r.missing ? null : r.revisions?.[0]?.content ?? null));
  const text = change(now);
  const copy = `${folder}/${encodeURIComponent(page)}.json`;
  const same = now !== null && clean(now) === clean(text);
  if (!WRITE || same) {
    if (!WRITE) writeFileSync(copy, JSON.stringify(now));
    console.log(`${(same ? 'same' : now === null ? 'new' : 'changes').padEnd(8)} ${page}`);
    if (!same && now !== null && step !== 'code') console.log(`         was: ${now.slice(0, 90).replace(/\n/g, ' ')}…`);
    continue;
  }
  const before: string | null | undefined = existsSync(copy) ? JSON.parse(readFileSync(copy, 'utf8')) : undefined;
  if (before === undefined || (before === null) !== (now === null) || (before !== null && clean(before) !== clean(now!))) {
    console.log(`STOPPED: ${page} ${before === undefined ? 'was not in a dry run' : 'was edited since the dry run'}. Nothing after it was saved.`);
    process.exitCode = 1;
    break;
  }
  const saved = await bot.save(page, text, SUMMARIES[step]).then((r) => `saved    ${page} → ${r.newrevid}`, (e) => {
    if (!page.startsWith('Bucket:')) throw e;
    return `NOT SAVED ${page}: an administrator has to save it (${e.code})`;
  });
  console.log(saved);
}
