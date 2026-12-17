/**
 * Saves the song-list pages from wiki/ (sync.ts only handles gadgets), then
 * purges every page that uses {{SonglistTable}} so they re-render with the
 * new markup. Dry run by default: prints which pages differ from the wiki.
 *
 *   node dev-sync/deploy-songlist-views.ts
 *   node dev-sync/deploy-songlist-views.ts --write
 *   node dev-sync/deploy-songlist-views.ts --purge
 */
import { Mwn } from 'mwn';
import { readFileSync } from 'node:fs';

const WRITE = process.argv.includes('--write');
const PURGE = process.argv.includes('--purge');

const TARGETS: { page: string; file: string; summary: string }[] = [
  { page: 'Module:SonglistFromJson', file: 'wiki/modules/SonglistFromJson.lua', summary: 'Song list: classic view rows, year counts, owner hidden from featured artists' },
  { page: 'Template:SonglistTable', file: 'wiki/templates/SonglistTable.wikitext', summary: 'Song list: list and table views' },
];

process.loadEnvFile('.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});

let failed = 0;
for (const t of TARGETS) {
  const text = readFileSync(t.file, 'utf8');
  let live = '';
  try { live = (await bot.read(t.page)).revisions?.[0]?.content ?? ''; } catch { live = ''; }
  const same = live.replace(/\r/g, '').trimEnd() === text.replace(/\r/g, '').trimEnd();
  if (!WRITE) { console.log(`${same ? 'same   ' : 'differs'} ${t.page}`); continue; }
  if (same) { console.log(`unchanged ${t.page}`); continue; }
  try {
    const r = await bot.save(t.page, text, t.summary);
    console.log(`saved ${t.page} → ${r.newrevid}`);
  } catch (e) {
    failed++;
    console.log(`FAILED ${t.page}: ${(e as Error).message}`);
  }
}

if (PURGE) {
  const res = await bot.request({
    action: 'query', list: 'embeddedin', eititle: 'Template:SonglistTable',
    eilimit: 'max', einamespace: '0',
  });
  const titles: string[] = (res.query?.embeddedin ?? []).map((p: { title: string }) => p.title);
  // One page per request, no forcelinkupdate: batches of 20 with it timed
  // out (60s). The template edit already queues the link updates; the purge
  // only has to make each page re-render now.
  let purged = 0;
  for (const title of titles) {
    try {
      await bot.purge([title]);
      purged++;
    } catch (e) {
      failed++;
      console.log(`FAILED purge ${title}: ${(e as Error).message}`);
    }
  }
  console.log(`purged ${purged} of ${titles.length} pages`);
}
process.exitCode = failed ? 1 : 0;
