/**
 * Publishes {{Navbox}}, {{Navbar}} and the navboxes made with them.
 * Dry run by default: prints what would change. --write saves it.
 *
 *   node dev-sync/deploy-navbox.ts --env=.env --step=code|boxes|docs|staff|articles [--write] [--force]
 *
 * code has to go out first, and boxes before articles. It stops at a page that is neither the
 * new version nor the one published last (BASE): then somebody has edited it. --force
 * saves it anyway. articles puts the navboxes on the pages they link to; it reads each page
 * right before and adds nothing where the box is already.
 */
import { Mwn } from 'mwn';
import { execFileSync } from 'node:child_process';
import dns from 'node:dns';
import { existsSync, readFileSync } from 'node:fs';
import { pagesOf, TRANSCLUDED, withNavbox } from '../dev-utils/navbox/articles.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const step = option('step') ?? '';
const WRITE = process.argv.includes('--write');
const FORCE = process.argv.includes('--force');
const BASE = '5931a36'; // what is on live since 2026-12-31

const T = (...names: string[]) => names.map((n) => `Template:${n}`);
const ARTICLE_BOXES = ['STPR navbox', 'VOISING navbox', 'SIXFONIA navbox', 'UraShimaSakataSen navbox', 'Utattemita Tours navbox', 'Kagerou Project navbox'];
const BOXES = [...ARTICLE_BOXES, 'Utaodo Collection navbox'];
const STEPS: Record<string, { summary: string; pages: string[] }> = {
  code: { summary: 'New navbox and navbar', pages: ['Template:Navbox/styles.css', 'Module:Navbox', ...T('Navbox', 'Navbar')] },
  boxes: { summary: 'Navbox', pages: T(...BOXES.flatMap((n) => [`${n}/doc`, n]), 'Utaodo Collection season') },
  docs: { summary: 'Documentation for Template:Navbox', pages: [...T('Navbox/doc', 'Navbar/doc'), 'Module:Navbox/doc'] },
  staff: { summary: 'Template:Navbox instead of the old navigation', pages: T('Policy navbox', 'Status Templates', 'TemplateData header', 'TemplateData header/doc', 'Escape template list', 'Flatlist/doc') },
  articles: { summary: 'Add a navbox', pages: [] },
};

function file(page: string): string {
  const [ns, name] = [page.slice(0, page.indexOf(':')), page.slice(page.indexOf(':') + 1)];
  const path = `wiki/${ns === 'Module' ? 'modules' : 'templates'}/${name}`;
  return [`${path}.lua`, `${path}.css`, `${path}.wikitext`].find((f) => existsSync(f)) ?? `${path}.wikitext`;
}
const clean = (s: string) => s.replace(/\r/g, '').trim();
function base(path: string): string | null {
  try {
    return execFileSync('git', ['show', `${BASE}:${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return null; }
}

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);

if (!STEPS[step]) throw new Error(`Unknown step ${step}`);
process.loadEnvFile(option('env') ?? '.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${new URL(process.env.WIKI_API_URL!).host}`);
async function read(page: string): Promise<{ text: string | null; at?: string }> {
  const r = await bot.read(page, { redirects: false });
  return { text: r.missing ? null : r.revisions?.[0]?.content ?? null, at: r.revisions?.[0]?.timestamp };
}
if (WRITE && step !== 'code') {
  for (const page of STEPS.code.pages) {
    if (clean((await read(page)).text ?? '') !== clean(readFileSync(file(page), 'utf8'))) throw new Error(`${page} isn't published yet: run --step=code first`);
  }
}
if (step === 'articles') {
  for (const name of ARTICLE_BOXES) {
    const navbox = readFileSync(file(`Template:${name}`), 'utf8');
    if (WRITE && clean((await read(`Template:${name}`)).text ?? '') !== clean(navbox)) throw new Error(`Template:${name} isn't published yet: run --step=boxes first`);
    const pages = pagesOf(navbox);
    // A dry run may read them all at once; before saving, each is read again
    const all = WRITE ? [] : await bot.read(pages, { redirects: false });
    for (const page of pages) {
      const live = WRITE ? await read(page) : { text: all.find((r) => r.title === page)?.revisions?.[0]?.content ?? null, at: undefined };
      if (live.text === null || /^\s*#redirect/i.test(live.text)) { console.log(`${live.text === null ? 'MISSING ' : 'REDIRECT'} ${page}`); continue; }
      const text = withNavbox(live.text, name, TRANSCLUDED.test(page));
      if (text === live.text) { console.log(`same     ${page}`); continue; }
      if (!WRITE) {
        const at = text.indexOf(`{{${name}}}`);
        console.log(`changes  ${page}  ${JSON.stringify(text.slice(Math.max(0, at - 50), at + 90))}`);
        continue;
      }
      const r = await bot.save(page, text, `${STEPS.articles.summary}: [[Template:${name}|${name}]]`, { basetimestamp: live.at });
      console.log(`saved    ${page} → ${r.newrevid}`);
    }
  }
}
for (const page of STEPS[step].pages) {
  const text = readFileSync(file(page), 'utf8').replace(/\r/g, '');
  const live = await read(page);
  const old = base(file(page));
  const same = live.text !== null && clean(live.text) === clean(text);
  const edited = live.text !== null && !same && (old === null || clean(live.text) !== clean(old));
  const state = same ? 'same' : live.text === null ? 'new' : edited ? 'EDITED ON THE WIKI' : 'changes';
  if (!WRITE || same) { console.log(`${state.padEnd(8)} ${page}`); continue; }
  if (edited && !FORCE) {
    console.log(`STOPPED: ${page} was edited on the wiki. Nothing after it was saved.`);
    process.exitCode = 1;
    break;
  }
  // The time of the version we read: the wiki refuses to overwrite a newer one
  const r = await bot.save(page, text, STEPS[step].summary, live.at ? { basetimestamp: live.at } : { createonly: true });
  console.log(`saved    ${page} → ${r.newrevid}`);
}
