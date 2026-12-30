/**
 * Saves the pages of the {{Utaite}} infobox from wiki/ (sync.ts only handles gadgets).
 * Dry run by default: prints which pages differ from the wiki. --write saves them.
 *
 *   node dev-sync/deploy-utaite-infobox.ts --env=.env [--step=icons|modules|switch|docs|birthdays|birthday-switch|lookup|cards|names|ages|group-rows|group-gallery|group-categories] [--write] [--force] [--skip=PAGE]
 *
 * It stops at a page that is neither the new version nor the one from before this work
 * (BASE): then somebody has edited it on the wiki. --force saves it anyway.
 * The steps have to go out in this order: icons, modules, switch, docs. Later: birthdays,
 * then, when every page has refreshed, birthday-switch.
 */
import { Mwn } from 'mwn';
import { execFileSync } from 'node:child_process';
import dns from 'node:dns';
import { readFileSync } from 'node:fs';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const step = option('step');
const PART_2 = step === 'lookup' || step === 'cards';
const GROUPS = step?.startsWith('group-');
const BASE = step === 'group-categories' ? '55154bf' : GROUPS || step === 'ages' ? '293b575' : step === 'names' ? 'f142df9' : PART_2 ? '4468cb2' : step?.startsWith('birthday') ? 'e3afbbb' : 'ba7f617';
const WRITE = process.argv.includes('--write');
const FORCE = process.argv.includes('--force');
const SUMMARY = GROUPS ? 'Group gallery from Bucket, with search and filters'
  : step === 'ages' ? 'Fields for the date of death, for the right age'
  : step === 'names' ? 'Names that differ only in upper and lower case (LAN, LaN) are two people'
  : PART_2 ? 'Find an utaite by account, and accounts on member cards'
  : step?.startsWith('birthday') ? 'Birthdays from Bucket'
  : 'Infobox in Lua: any number of accounts per site, short field names';

const icons = ['Litlink', 'Ameba', 'TuneCore', 'Apple Music', 'Chzzk', 'Piapro'];
const STEPS: Record<string, [page: string, file: string][]> = {
  icons: [
    ...icons.map((t): [string, string] => [`Template:${t}/doc`, `wiki/templates/${t}/doc.wikitext`]),
    ...[...icons, 'Tiktok', 'Line', 'Nicovideo', 'BBSpace', 'Twitcast', 'Spotify', 'Marshmallow', 'Fanbox', 'Pixiv/2', 'Nana']
      .map((t): [string, string] => [`Template:${t}`, `wiki/templates/${t}.wikitext`]),
  ],
  modules: [
    ['Bucket:Social accounts', 'wiki/buckets/Social accounts.json'],
    ['Module:SNS/sites', 'wiki/modules/SNS/sites.lua'],
    ['Module:SNS', 'wiki/modules/SNS.lua'],
    ['Module:Utaite/fields', 'wiki/modules/Utaite/fields.lua'],
    ['Module:Utaite', 'wiki/modules/Utaite.lua'],
  ],
  switch: [['Template:Utaite', 'wiki/templates/Utaite.wikitext']],
  docs: [
    ['Category:Utaite with unknown fields', 'wiki/categories/Utaite with unknown fields.wikitext'],
    ['Category:Utaite with accounts to check', 'wiki/categories/Utaite with accounts to check.wikitext'],
    ['Category:Utaite with a field filled in twice', 'wiki/categories/Utaite with a field filled in twice.wikitext'],
    ['Category:Utaite with Bucket errors', 'wiki/categories/Utaite with Bucket errors.wikitext'],
    ['Template:SNS users', 'wiki/templates/SNS users.wikitext'],
    ['Template:SNS users/doc', 'wiki/templates/SNS users/doc.wikitext'],
    ['Template:Utaite/doc', 'wiki/templates/Utaite/doc.wikitext'],
    ['Template:Utaite/preload', 'wiki/templates/Utaite/preload.wikitext'],
    ['Module:SNS/doc', 'wiki/modules/SNS/doc.wikitext'],
    ['Module:SNS/sites/doc', 'wiki/modules/SNS/sites/doc.wikitext'],
    ['Module:Utaite/doc', 'wiki/modules/Utaite/doc.wikitext'],
    ['Module:Utaite/fields/doc', 'wiki/modules/Utaite/fields/doc.wikitext'],
  ],
  // The Bucket pages first: only administrators can save them
  birthdays: [
    ['Bucket:Utaite', 'wiki/buckets/Utaite.json'],
    ['Bucket:Youtaite', 'wiki/buckets/Youtaite.json'],
    ['Module:Utaite', 'wiki/modules/Utaite.lua'],
    ['Module:Utaite/doc', 'wiki/modules/Utaite/doc.wikitext'],
    ['Template:Youtaite', 'wiki/templates/Youtaite.wikitext'],
  ],
  // The gadgets AccountFinder and OnDemand, and the gadget list, go out with sync.ts and
  // save-gadgets-definition.ts between these two
  lookup: [
    ['Module:SNS', 'wiki/modules/SNS.lua'],
    ['Module:SNS/doc', 'wiki/modules/SNS/doc.wikitext'],
    ['Template:SNS', 'wiki/templates/SNS.wikitext'],
    ['Template:SNS/doc', 'wiki/templates/SNS/doc.wikitext'],
    ['Template:SNS find', 'wiki/templates/SNS find.wikitext'],
    ['Template:SNS find/doc', 'wiki/templates/SNS find/doc.wikitext'],
    ['Utaite Wiki:Find an account', 'wiki/project/Find an account.wikitext'],
  ],
  names: [
    ['Module:SNS', 'wiki/modules/SNS.lua'],
    ['Module:Utaite', 'wiki/modules/Utaite.lua'],
  ],
  ages: [
    ['Module:Utaite/fields', 'wiki/modules/Utaite/fields.lua'],
    ['Module:Utaite', 'wiki/modules/Utaite.lua'],
  ],
  // An admin saves the two buckets first. After this step every page with {{UtaiteUnit}} or
  // {{UtaiteUnitMember}} has to refresh, then the gadgets go out, then group-gallery.
  'group-rows': [
    ['Bucket:Utaite groups', 'wiki/buckets/Utaite groups.json'],
    ['Bucket:Group members', 'wiki/buckets/Group members.json'],
    ['Module:GroupGallery', 'wiki/modules/GroupGallery.lua'],
    ['Module:GroupGallery/doc', 'wiki/modules/GroupGallery/doc.wikitext'],
    ['Module:UtaiteUnitMember', 'wiki/modules/UtaiteUnitMember.lua'],
    ['Template:UtaiteUnit', 'wiki/templates/UtaiteUnit.wikitext'],
  ],
  // The template before the module: the module needs the name of the category from it
  'group-categories': [
    ['Template:UtaiteGroupGallery', 'wiki/templates/UtaiteGroupGallery.wikitext'],
    ['Module:GroupGallery', 'wiki/modules/GroupGallery.lua'],
    ['Module:GroupGallery/doc', 'wiki/modules/GroupGallery/doc.wikitext'],
    ['Template:UtaiteGroupGallery/doc', 'wiki/templates/UtaiteGroupGallery/doc.wikitext'],
  ],
  'group-gallery': [
    ['Template:UtaiteGroupGallery/styles.css', 'wiki/templates/UtaiteGroupGallery/styles.css.css'],
    ['Template:UtaiteGroupGallery/doc', 'wiki/templates/UtaiteGroupGallery/doc.wikitext'],
    ['Template:UtaiteGroupCard/doc', 'wiki/templates/UtaiteGroupCard/doc.wikitext'],
    ['Template:UtaiteGroupCard', 'wiki/templates/UtaiteGroupCard.wikitext'],
    ['Template:UtaiteGroupGallery', 'wiki/templates/UtaiteGroupGallery.wikitext'],
  ],
  cards: [
    ['Template:UtaiteUnitMember/styles.css', 'wiki/templates/UtaiteUnitMember/styles.css.css'],
    ['Module:UtaiteUnitMember', 'wiki/modules/UtaiteUnitMember.lua'],
    ['Template:UtaiteUnitMember/doc', 'wiki/templates/UtaiteUnitMember/doc.wikitext'],
  ],
  'birthday-switch': [
    ['Template:ProcessSingerPage/Birthday', 'wiki/templates/ProcessSingerPage/Birthday.wikitext'],
    ['Template:ProcessSingerPage/Birthday/doc', 'wiki/templates/ProcessSingerPage/Birthday/doc.wikitext'],
  ],
};

/** Without differences in line endings; JSON pages without differences in layout. */
function clean(s: string): string {
  try { return JSON.stringify(JSON.parse(s)); } catch { return s.replace(/\r/g, '').trimEnd(); }
}
function base(file: string): string | null {
  try {
    return execFileSync('git', ['show', `${BASE}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return null; }
}

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);

process.loadEnvFile(option('env') ?? '.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${new URL(process.env.WIKI_API_URL!).host}`);

if (step && !STEPS[step]) throw new Error(`Unknown step ${step}`);
for (const [page, file] of step ? STEPS[step] : ['icons', 'modules', 'switch', 'docs'].flatMap((k) => STEPS[k])) {
  const text = readFileSync(file, 'utf8');
  const live: string | null = await bot.read(page, { redirects: false }).then((r) => (r.missing ? null : r.revisions?.[0]?.content ?? null));
  const old = base(file);
  // Module:Utaite was a redirect to Module:UtaiteParameter
  const expected = page === 'Module:Utaite' && BASE === 'ba7f617' ? 'return require [[Module:UtaiteParameter]]' : old;
  const same = live !== null && clean(live) === clean(text);
  const edited = live !== null && !same && (expected === null || clean(live) !== clean(expected));
  const state = same ? 'same' : live === null ? 'new' : edited ? 'EDITED ON THE WIKI' : 'changes';
  // Bots can't edit the Bucket namespace of the live wiki: an admin has to save that page
  if (WRITE && !same && page === option('skip')) { console.log(`skipped  ${page}`); continue; }
  if (!WRITE || same) { console.log(`${state.padEnd(8)} ${page}`); continue; }
  if (edited && !FORCE) {
    console.log(`STOPPED: ${page} was edited on the wiki. Nothing after it was saved.`);
    process.exitCode = 1;
    break;
  }
  const r = await bot.save(page, text, SUMMARY);
  console.log(`saved    ${page} → ${r.newrevid}`);
}
