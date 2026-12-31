/**
 * Publishes {{Gallery}} with Module:Gallery.
 * Dry run by default: prints what would change. --write saves it.
 *
 *   node dev-sync/deploy-gallery.ts --env=.env [--write] [--force]
 *
 * It stops at a page that is neither the new version nor the one from before this work
 * (BASE): then somebody has edited it on the wiki. --force saves it anyway.
 */
import { Mwn } from 'mwn';
import { execFileSync } from 'node:child_process';
import dns from 'node:dns';
import { readFileSync } from 'node:fs';

const BASE = '8e8a63e';
const WRITE = process.argv.includes('--write');
const FORCE = process.argv.includes('--force');
const env = process.argv.find((a) => a.startsWith('--env='))?.slice(6) ?? '.env';
// The templates go last: they need everything above them
const PAGES: Record<string, string> = {
  'Template:Gallery/styles.css': 'wiki/templates/Gallery/styles.css.css',
  'Module:Gallery/doc': 'wiki/modules/Gallery/doc.wikitext',
  'Module:Gallery': 'wiki/modules/Gallery.lua',
  'Category:Galleries to check': 'wiki/categories/Galleries to check.wikitext',
  'Template:Gallery/CustomFormat': 'wiki/templates/Gallery/CustomFormat.wikitext',
  'Template:Gallery/nolink': 'wiki/templates/Gallery/nolink.wikitext',
  'Template:Gallery': 'wiki/templates/Gallery.wikitext',
  'Template:Gallery/doc': 'wiki/templates/Gallery/doc.wikitext',
};

const clean = (s: string) => s.replace(/\r/g, '').trim();
function base(file: string): string | null {
  try {
    return execFileSync('git', ['show', `${BASE}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return null; }
}

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);

process.loadEnvFile(env);
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${new URL(process.env.WIKI_API_URL!).host}`);
for (const [page, file] of Object.entries(PAGES)) {
  const text = clean(readFileSync(file, 'utf8'));
  const r = await bot.read(page, { redirects: false });
  const live = r.missing ? null : clean(r.revisions?.[0]?.content ?? '');
  const old = base(file);
  const edited = live !== null && live !== text && (old === null || live !== clean(old));
  const state = live === text ? 'same' : live === null ? 'new' : edited ? 'EDITED ON THE WIKI' : 'changes';
  if (!WRITE || live === text) { console.log(`${state.padEnd(8)} ${page}`); continue; }
  if (edited && !FORCE) {
    console.log(`STOPPED: ${page} was edited on the wiki. Nothing after it was saved.`);
    process.exitCode = 1;
    break;
  }
  // The time of the version we read: the wiki refuses to overwrite a newer one
  const at = r.revisions?.[0]?.timestamp;
  const saved = await bot.save(page, text, 'Galleries with Module:Gallery: any number of pictures, with or without names', at ? { basetimestamp: at } : { createonly: true });
  console.log(`saved    ${page} → ${saved.newrevid}`);
}
