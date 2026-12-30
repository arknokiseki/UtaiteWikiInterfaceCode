/**
 * Saves MediaWiki:Gadgets-definition from the built dist/ file. Targeted
 * syncs (sync.ts --gadget) skip this page, so new gadget entries need it.
 * Dry run by default: prints the lines that differ. --write saves.
 *
 *   node dev-sync/save-gadgets-definition.ts
 *   node dev-sync/save-gadgets-definition.ts --write --summary "..."
 *
 * NODE_PROJECT_PROFILE picks the .env file, as in sync.ts (local: .env.local).
 */
import dns from 'node:dns';
import { Mwn } from 'mwn';
import { readFileSync } from 'node:fs';

const WRITE = process.argv.includes('--write');
const SUMMARY = process.argv[process.argv.indexOf('--summary') + 1 || process.argv.length] ?? 'Updating the gadget list';
const PAGE = 'MediaWiki:Gadgets-definition';
const text = readFileSync('dist/gadgets/gadgets-definition.wikitext', 'utf8');

const profile = process.env.NODE_PROJECT_PROFILE;
process.loadEnvFile(profile ? `.env.${profile}` : '.env');
// Node on Windows does not know *.localhost (see sync.ts)
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) =>
  (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);
console.log(process.env.WIKI_API_URL);
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});

const live: string = (await bot.read(PAGE)).revisions?.[0]?.content ?? '';
const a = live.replace(/\r/g, '').trimEnd().split('\n');
const b = text.replace(/\r/g, '').trimEnd().split('\n');
const removed = a.filter((l) => !b.includes(l));
const added = b.filter((l) => !a.includes(l));
removed.forEach((l) => console.log('- ' + l));
added.forEach((l) => console.log('+ ' + l));
if (!removed.length && !added.length) console.log('same');
if (WRITE && (removed.length || added.length)) {
  const r = await bot.save(PAGE, text, SUMMARY);
  console.log(`saved ${PAGE} → ${r.newrevid}`);
}
