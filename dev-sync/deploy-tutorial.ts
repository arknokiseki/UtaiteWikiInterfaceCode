/**
 * Publishes the tutorial: its templates, its pages, the redirects from the old subpages and
 * the links on other pages that led into the old tabs. The list is in tutorial-pages.ts.
 * Dry run by default: prints what would change. --write saves it, but only when the account
 * may edit every page: half a tutorial would show old and new pages mixed.
 *
 *   node dev-sync/deploy-tutorial.ts --env=.env [--write]
 */
import { Mwn } from 'mwn';
import dns from 'node:dns';
import { readFileSync } from 'node:fs';
import { LINKS, MOVED, PAGES } from './tutorial-pages.ts';

const WRITE = process.argv.includes('--write');
const env = process.argv.find((a) => a.startsWith('--env='))?.slice(6) ?? '.env';
const SUMMARY = 'New tutorial: one short page for each task';

// Windows doesn't find the local wiki's name by itself
const lookup = dns.lookup;
(dns as any).lookup = (host: string, ...rest: any[]) => (lookup as any)(host.endsWith('.localhost') ? '127.0.0.1' : host, ...rest);

process.loadEnvFile(env);
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});
console.log(`${WRITE ? 'Saving to' : 'Dry run on'} ${new URL(process.env.WIKI_API_URL!).host}`);

const now: Record<string, { text: string; edited: string } | null> = {};
const titles = [...Object.keys(PAGES), ...Object.keys(MOVED), ...Object.keys(LINKS)];
for (const page of await bot.read(titles, { redirects: false }) as any[]) {
  const revision = page.revisions?.[0];
  now[page.title] = revision ? { text: revision.content.trim(), edited: revision.timestamp } : null;
}

const changes: [string, string][] = [];
function put(title: string, text: string): void {
  if (now[title]?.text === text) { console.log(`same     ${title}`); return; }
  console.log(`${now[title] ? `changes  ${title} (last edit ${now[title]!.edited})` : `new      ${title}`}`);
  changes.push([title, text]);
}

for (const [title, file] of Object.entries(PAGES)) put(title, readFileSync(file, 'utf8').replace(/\r/g, '').trim());
for (const [from, to] of Object.entries(MOVED)) {
  if (now[from]) put(from, `#REDIRECT [[${to}]]`);
  else console.log(`skipped  ${from} (not on this wiki)`);
}
for (const [title, links] of Object.entries(LINKS)) {
  if (!now[title]) { console.log(`skipped  ${title} (not on this wiki)`); continue; }
  put(title, links.reduce((text, [old, next]) => text.replace(old, next), now[title]!.text));
}

const refused: string[] = [];
for (let i = 0; i < changes.length; i += 50) {
  const { query } = await bot.request({ action: 'query', prop: 'info', intestactions: 'edit', titles: changes.slice(i, i + 50).map(([title]) => title).join('|') }) as any;
  refused.push(...query.pages.filter((page: any) => !page.actions.edit).map((page: any) => page.title));
}
if (refused.length) {
  console.log(`\nThis account may not edit ${refused.length} of them, so nothing is saved:\n  ${refused.join('\n  ')}`);
  process.exitCode = 1;
} else if (WRITE) {
  for (const [title, text] of changes) {
    try {
      await bot.save(title, text, SUMMARY);
    } catch (error: any) { // not the whole error: it has the login token in it
      console.log(`\nStopped at ${title}: ${error.code ?? ''} ${error.info ?? error.message}`);
      process.exit(1);
    }
  }
  console.log(`\nSaved ${changes.length} pages`);
}
