/**
 * Publishes {{Box}} and the templates made from it: licenses, notices, notes and WIP.
 * Dry run by default: prints what would change. --write saves it.
 *
 *   node dev-sync/deploy-box.ts --env=.env --step=code|licenses|notices|staff|docs [--write] [--force]
 *
 * code has to go out first. It stops at a page that is neither the new version nor the one
 * from before this work (BASE): then somebody has edited it. --force saves it anyway.
 */
import { Mwn } from 'mwn';
import { execFileSync } from 'node:child_process';
import dns from 'node:dns';
import { existsSync, readFileSync } from 'node:fs';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const step = option('step') ?? '';
const WRITE = process.argv.includes('--write');
const FORCE = process.argv.includes('--force');
const BASE = execFileSync('git', ['log', '-1', '--format=%H', '--grep=copies of the notice templates as they are on live'], { encoding: 'utf8' }).trim();

const T = (...names: string[]) => names.map((n) => `Template:${n}`);
const STEPS: Record<string, { summary: string; pages: string[] }> = {
  code: {
    summary: 'One box for licenses, notices and notes',
    pages: ['Template:Box/styles.css', 'Module:Box', 'Module:License/data', 'Module:License', 'Template:Box/doc', 'Template:Box'],
  },
  licenses: {
    summary: 'License boxes with Module:License',
    pages: T('Fairuse', 'PD', 'Self', 'Permission', 'Other free', 'From Wikimedia', 'No license', 'Cc-by-4.0', 'Cc-by-sa-4.0', 'Cc-by-nc-4.0', 'Cc-by-nc-sa-4.0', 'Cc-by-sa-3.0',
      'Official Avatars', 'Youtaite Official Avatars', 'Real Life Photos', 'Youtaite Real Life Photos', 'Song Avatars', 'Youtaite Song Avatars', 'Anikora Thumbnail', 'Single and Album Covers',
      'Music Video Thumbnails', 'Famous Utattemita Song Pictures', 'Event Thumbnails', 'Fan Depictions', 'Icons and Logos', 'Avatar Illustrators', 'Guides and Tutorials Images', 'User profile',
      'Copyright Free Materials', 'LicenseBox', 'WikiaLicense'),
  },
  notices: {
    summary: 'Notices with Template:Box',
    pages: T('Notice', 'Notice/AI', 'Notice/deprecated', 'Notice/Outdated', 'Notice/Outdated/2', 'Notice/uptodate', 'Notice/maintenance', 'Notice/maintenance/2', 'Notice/maintenance/performance',
      'Notice/maintenance/tobeadded', 'Notice/missingcontent', 'Notice/important', 'Notice/forbidreprints', 'Optimize', 'Note', 'WIP'),
  },
  staff: {
    summary: 'Template:Box instead of the MediaWiki message boxes',
    pages: [...T('MessageBox', 'Documentation subpage', 'Archived', 'Archive', 'Sandbox', 'Used in system', 'Module rating'), 'Module:Lua banner', 'Module:Uses TemplateStyles'],
  },
  docs: { summary: 'Documentation for Template:Box', pages: ['Module:Box/doc', 'Module:License/doc', 'Template:Notice/doc', 'Template:MessageBox/doc'] },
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
