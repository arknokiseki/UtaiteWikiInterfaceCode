/**
 * Saves the {{OriginalSong}} pages from wiki/ (sync.ts only handles gadgets).
 * Dry run by default: prints which pages differ from the wiki. --write saves them;
 * --only=<title>[,<title>] limits the run.
 *
 *   node dev-sync/deploy-original-song.ts
 *   node dev-sync/deploy-original-song.ts --write --only=Module:OriginalSong
 */
import { Mwn } from 'mwn';
import { readFileSync } from 'node:fs';

const WRITE = process.argv.includes('--write');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice('--only='.length)
  .split(',').map((s) => s.trim()).filter(Boolean);

const TARGETS: { page: string; file: string; summary: string }[] = [
  { page: 'Module:OriginalSong', file: 'wiki/modules/OriginalSong.lua', summary: 'Original song header' },
  { page: 'Template:OriginalSong/styles.css', file: 'wiki/templates/OriginalSong/styles.css.css', summary: 'Original song header styles' },
  { page: 'Template:OriginalSong', file: 'wiki/templates/OriginalSong.wikitext', summary: 'Original song header' },
  { page: 'Template:OriginalSong/doc', file: 'wiki/templates/OriginalSong/doc.wikitext', summary: 'Documentation and TemplateData' },
  { page: 'Bucket:Original songs', file: 'wiki/buckets/Original songs.json', summary: 'Original songs data' },
];

process.loadEnvFile('.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});

let failed = 0;
for (const t of TARGETS.filter((t) => ONLY.length === 0 || ONLY.includes(t.page))) {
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
process.exitCode = failed ? 1 : 0;
