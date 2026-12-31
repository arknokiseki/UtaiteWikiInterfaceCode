/**
 * Imports the rankings of Utaodo Collection.
 *
 *   node dev-utils/utaodo/import-cli.ts [--env=.env.local] [--season=2026-autumn] [--write]
 *
 * It reads the sources (seasons.ts), looks up who uploaded each video, keeps what editors filled in
 * on the wiki, and writes utaodo.local/<season>.json and Module:Utaodo Collection/seasons. Then it
 * shows what differs from the wiki. Only --write saves the data pages. If the wiki has rows that the
 * import doesn't, it stops; --remove takes them out.
 */
import { Mwn } from 'mwn';
import dns from 'node:dns';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { lookUp } from './accounts.ts';
import { findVideos, keepEdits, problems, problemsOfOthers, removed, seasonsLua, type SeasonData } from './build.ts';
import { awardsFromCsv, clean, parseCsv, rowsFromCsv, rowsFromSite, winnersFromCsv, type Award, type Row, type Winner } from './read.ts';
import { SEASONS, type RankingInfo, type SeasonInfo } from './seasons.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const WRITE = process.argv.includes('--write');
const TOOL = option('tool') ?? 'C:/Users/sinta/projects/getplaylistdata/utacolle/data';
const OUT = 'utaodo.local';
mkdirSync(`${OUT}/cache`, { recursive: true });

async function get(url: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const answer = await fetch(url, { headers: { 'User-Agent': 'utaite-wiki-tools/1.0' }, signal: AbortSignal.timeout(30_000) })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status} for ${url}`))))
      .catch((e: Error) => e);
    if (typeof answer === 'string') return answer;
    if (attempt === 4) throw answer;
    await new Promise((resolve) => { setTimeout(resolve, attempt * 15_000); });
  }
}

/** Sources that may change or go away are kept. */
async function cached(name: string, url: string): Promise<string> {
  const file = `${OUT}/cache/${name}`;
  if (!existsSync(file)) writeFileSync(file, await get(url));
  return readFileSync(file, 'utf8');
}

const liveData = async (name: string): Promise<Record<string, string>[]> => JSON.parse(await cached(`live-${name.replace(/\W+/g, '-')}.json`,
  `https://utaite.wiki/w/index.php?${new URLSearchParams({ title: `Festival/Utattemita Collection/2024/Fall/${name}/data.json`, action: 'raw' })}`));

const PAST = parseCsv(readFileSync('dev-utils/utaodo/rankings-2022-2024.csv', 'utf8'));
const WINNERS = parseCsv(readFileSync('dev-utils/utaodo/winners.csv', 'utf8'));

async function read(season: SeasonInfo, { id, from }: RankingInfo): Promise<Row[]> {
  if (from === 'site') return rowsFromSite(await cached(`${season.slug}-${id}.html`, `${season.url}ranking/${id === 'utaodocollabo' ? id : `uta-${id}`}/`));
  if (from === 'csv') return rowsFromCsv(parseCsv(readFileSync(`${TOOL}/${season.slug}/${id}.csv`, 'utf8')));
  const rows = rowsFromCsv(PAST.filter((r) => r.season === season.slug && r.ranking === id));
  if (season.slug !== '2024-autumn' || id !== 'top100') return rows;
  // Editors romanized this one ranking on the wiki
  const [names, titles] = [await liveData('top100'), await liveData('top100/en')];
  return rows.map((row) => {
    const same = (r: Record<string, string>): boolean => r.video_id === row.video;
    const name = clean(names.find(same)?.ufu);
    const title = clean(titles.find(same)?.song_title);
    const romaji = /[\u3040-\u30ff\u4e00-\u9fff]/.test(title) ? '' : title;
    return { ...row, ...(name && name !== row.uploader ? { uploader_romaji: name } : {}), ...(romaji ? { title_romaji: romaji } : {}) };
  });
}

function readAwards({ slug }: SeasonInfo): Award[] {
  const file = `${TOOL}/${slug}/_awards.csv`;
  const extra = parseCsv(readFileSync('dev-utils/utaodo/awards-2026.csv', 'utf8')).filter((r) => r.season === slug);
  return awardsFromCsv([...(existsSync(file) ? parseCsv(readFileSync(file, 'utf8')) : []), ...extra]);
}

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);
const env = option('env') ?? '.env.local';
process.loadEnvFile(env);
if (env === '.env.local') process.env.WIKI_API_URL = 'http://utaite.localhost/w/api.php';

const wanted = SEASONS.filter((s) => !option('season') || s.slug === option('season'));
if (!wanted.length) throw new Error(`Unknown season ${option('season')}`);
const wrong: string[] = [];
const all: SeasonData[] = [];
for (const season of wanted) {
  const { slug, name, label, start, end, url } = season;
  const rankings = [];
  for (const info of season.rankings) {
    const rows = (await read(season, info)).sort((a, b) => a.rank - b.rank);
    const winners = winnersFromCsv(WINNERS.filter((w) => w.season === slug && w.ranking === info.id), rows);
    if (info.producer !== winners.length > 0) wrong.push(`${slug} ${info.id}: winners are missing in winners.csv, or should not be there`);
    const ranking = { id: info.id, label: info.label, ...(info.producer && { winners }), rows };
    wrong.push(...problems(ranking, info.expected).map((p) => `${slug} ${info.id}: ${p}`));
    rankings.push(ranking);
  }
  const awards = findVideos(readAwards(season), rankings);
  wrong.push(...problemsOfOthers([...rankings.flatMap((r) => r.winners ?? []), ...awards]).map((p) => `${slug}: ${p}`));
  all.push({ season: slug, name, label, start, end, url, rankings, awards });
}
if (wrong.length) throw new Error(`Nothing was imported:\n${wrong.join('\n')}`);

const everyRow = (data: SeasonData): Winner[] => [...data.rankings.flatMap((r) => [...r.rows, ...(r.winners ?? [])]), ...data.awards];
const accounts = await lookUp(all.flatMap(everyRow).map((row) => row.video).filter(Boolean), `${OUT}/accounts.json`, get, 1000,
  (done, of) => { if (done % 100 === 0 || done === of) console.log(`accounts ${done}/${of}`); });
for (const row of all.flatMap(everyRow)) if (row.video && accounts[row.video]) row.user = accounts[row.video]!;

const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME, password: process.env.BOT_PASSWORD,
  userAgent: process.env.BOT_USERAGENT, silent: true,
});
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${new URL(process.env.WIKI_API_URL!).host}`);
const pages: [string, SeasonData, SeasonData | null, number?][] = [];
for (const data of all) {
  // In the Module namespace a page with this ending is JSON by itself; elsewhere the live wiki refuses it to bots
  const page = `Module:${SEASONS.find((s) => s.slug === data.season)!.page}/data.json`;
  const revision = await bot.read(page, { rvprop: ['ids', 'content'] }).then((r) => (r.missing ? undefined : r.revisions?.[0]));
  const live: SeasonData | null = revision ? JSON.parse(revision.content!) : null;
  pages.push([page, keepEdits(data, live), live, revision?.revid]);
}

const gone = pages.flatMap(([page, data, live]) => (live ? removed(data, live).map((row) => `${page}: ${row}`) : []));
if (gone.length) {
  console.log(`The wiki has ${gone.length} rows that the import doesn't:\n  ${gone.slice(0, 30).join('\n  ')}`);
  if (WRITE && !process.argv.includes('--remove')) throw new Error('Nothing was saved. Add them to the sources, or use --remove');
}

// A typed article has to exist, or there would be a red link
const typed = [...new Set(pages.flatMap(([, data]) => everyRow(data)).map((row) => row.article).filter((a): a is string => !!a))];
for (let i = 0; i < typed.length; i += 50) {
  const { query }: any = await bot.request({ action: 'query', titles: typed.slice(i, i + 50), formatversion: 2 });
  const missing = query.pages.filter((p: any) => p.missing || p.invalid).map((p: any) => p.title);
  if (missing.length) throw new Error(`"article" names pages that don't exist: ${missing.join(', ')}`);
}

for (const [page, data, live, revid] of pages) {
  writeFileSync(`${OUT}/${data.season}.json`, JSON.stringify(data, null, 1));
  const before = new Map((live ? everyRow(live) : []).map((row) => [JSON.stringify(row), row]));
  const changed = everyRow(data).filter((row) => !before.has(JSON.stringify(row)));
  const same = live !== null && JSON.stringify(live) === JSON.stringify(data);
  const rows = everyRow(data);
  console.log(`${live === null ? 'new    ' : same ? 'same   ' : 'changes'} ${page}: ${rows.length} rows, ${rows.filter((r) => r.user).length} with an account${live && !same ? `, ${changed.length} differ` : ''}`);
  for (const row of live ? changed.slice(0, 10) : []) console.log(`          ${JSON.stringify(row)}`);
  if (WRITE && !same) {
    const r = await bot.request({
      action: 'edit', title: page, text: JSON.stringify(data, null, 1), contentmodel: 'json',
      summary: `Rankings of ${data.name} ${data.label}`, bot: true, token: bot.csrfToken,
      // Refused if somebody saved the page in the meantime
      ...(revid ? { baserevid: revid } : { createonly: true }),
    });
    console.log(`saved   ${page} → ${r.edit.newrevid}`);
  }
}
if (!option('season')) writeFileSync('wiki/modules/Utaodo Collection/seasons.lua', seasonsLua(SEASONS));
