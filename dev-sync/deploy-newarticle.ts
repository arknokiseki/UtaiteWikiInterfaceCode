/**
 * Publishes the boxes above the editor: MediaWiki:Newarticletext for new pages, which shows
 * MediaWiki:Newarticletext-0 for articles (MediaWiki itself only knows the first one), and
 * MediaWiki:Editnotice-0 with Template:YakuniTachitaiPage for all articles.
 * Dry run by default: prints what would change. --write saves it.
 *
 *   node dev-sync/deploy-newarticle.ts --env=.env [--write]
 */
import { Mwn } from 'mwn';
import dns from 'node:dns';
import { readFileSync } from 'node:fs';

const WRITE = process.argv.includes('--write');
const env = process.argv.find((a) => a.startsWith('--env='))?.slice(6) ?? '.env';
// What another page shows goes first
const PAGES: Record<string, string> = {
  'MediaWiki:Newarticletext-0': 'wiki/mediawiki/Newarticletext-0.wikitext',
  'MediaWiki:Newarticletext': 'wiki/mediawiki/Newarticletext.wikitext',
  'Template:YakuniTachitaiPage': 'wiki/templates/YakuniTachitaiPage.wikitext',
  'MediaWiki:Editnotice-0': 'wiki/mediawiki/Editnotice-0.wikitext',
};

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);

process.loadEnvFile(env);
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${new URL(process.env.WIKI_API_URL!).host}`);
for (const [title, file] of Object.entries(PAGES)) {
  const text = readFileSync(file, 'utf8').replace(/\r/g, '').trim();
  const live = await bot.read(title, { redirects: false });
  const now = live.revisions?.[0]?.content?.trim() ?? '';
  if (now === text) { console.log(`same     ${title}`); continue; }
  console.log(`changes  ${title} (last edit ${live.revisions?.[0]?.timestamp ?? 'none'})`);
  if (WRITE) await bot.save(title, text, 'Notices above the editor with Template:Box');
}
