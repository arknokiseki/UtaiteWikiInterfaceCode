/**
 * Checks the tutorial against the limits in docs/superpowers/specs/2026-12-31-tutorial-design.md.
 * Only reads. Links and buttons are checked on the live wiki, the pages on the one given.
 * Heights and widths need a browser: paste dev-sync/check-tutorial-browser.js into its console.
 *
 *   node dev-sync/check-tutorial.ts [--wiki=http://utaite.localhost/w/api.php]
 */
import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { MOVED, TUTORIAL } from './tutorial-pages.ts';

const LIVE = 'https://utaite.wiki/w/api.php';
const WIKI = process.argv.find((a) => a.startsWith('--wiki='))?.slice(7) ?? LIVE;
const MAX = { firstSteps: 4, firstWords: 120, steps: 5, words: 150, kilobytes: 40, pictures: 1 };
let failed = 0;
const say = (ok: boolean, what: string): void => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`); };

function api(url: string, params: Record<string, string>): Promise<any> {
  const at = new URL(url);
  const body = new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString();
  const local = at.hostname.endsWith('.localhost'); // Windows doesn't find the name by itself
  return new Promise((resolve, reject) => {
    const request = (at.protocol === 'https:' ? https : http).request(at, {
      method: 'POST', ...(local && { hostname: '127.0.0.1' }),
      headers: { Host: at.host, 'User-Agent': 'utaite-wiki tutorial check', 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    }, (response) => {
      let text = '';
      response.setEncoding('utf8').on('data', (part) => { text += part; }).on('end', () => {
        try { resolve(JSON.parse(text)); } catch { reject(new Error(`${at.host}: HTTP ${response.statusCode}`)); }
      });
    });
    request.on('error', reject).end(body);
  });
}
const count = (html: string, what: RegExp): number => (html.match(what) ?? []).length;
const words = (html: string): number => html
  .replace(/<(style|script|pre|form)\b[^]*?<\/\1>|<!--[^]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

const pages = await Promise.all(TUTORIAL.map(async (title) => {
  const { parse, error } = await api(WIKI, { action: 'parse', page: title, prop: 'text|links' });
  if (error) throw new Error(`${title}: ${error.info}`);
  return { title, html: parse.text.replace(/<!--[^]*?-->/g, '') as string, links: parse.links as { title: string }[] };
}));

console.log('\nLength and weight');
for (const { title, html } of pages) {
  const name = title.replace('Utaite Wiki:', '');
  const home = title === TUTORIAL[0];
  const top = html.split(home ? /<h2 id="What/ : /<div class="tut-more/)[0];
  const steps = top.split('class="tut-steps"').slice(1).reduce((n, part) => n + count(part, /<li\b/g), 0);
  const most = home ? [MAX.firstSteps, MAX.firstWords] : [MAX.steps, MAX.words];
  const size = Buffer.byteLength(html) / 1024;
  say(steps <= most[0] && words(top) <= most[1], `${name}: ${steps} steps, ${words(top)} words on top (at most ${most.join(' and ')})`);
  say(size <= MAX.kilobytes && count(html, /<img\b/g) <= MAX.pictures, `${name}: ${size.toFixed(0)} KB, ${count(html, /<img\b/g)} pictures`);
}

for (const { title, html } of pages) {
  // MobileFrontend folds what comes after a heading that is directly on the page
  const outside = html.split(/<div class="(?:tut-heading|tut-more)[^>]*>/).some((part, i) => i === 0 && /<h[1-6]\b/.test(part));
  if (outside) say(false, `${title}: phones fold a section in the short part`);
}

console.log('\nLinks');
const wanted = [...new Set(pages.flatMap((p) => p.links.map((l) => l.title)))].filter((t) => !TUTORIAL.includes(t));
const batches = Array.from({ length: Math.ceil(wanted.length / 50) }, (_, i) => wanted.slice(i * 50, i * 50 + 50));
const missing = (await Promise.all(batches.map((b) => api(LIVE, { action: 'query', titles: b.join('|') }))))
  .flatMap((r) => r.query.pages.filter((p: any) => p.missing || p.invalid).map((p: any) => p.title));
say(!missing.length, `${wanted.length} linked pages exist on the live wiki${missing.length ? `, but not ${missing.join(', ')}` : ''}`);
for (const { title, html } of pages) {
  const lost = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => decodeURIComponent(m[1]).replace(/&#0?39;/g, "'"))
    .filter((id) => !html.replace(/&#0?39;/g, "'").includes(`id="${id}"`));
  if (lost.length) say(false, `${title}: no place called ${lost.join(', ')}`);
}
for (const [from, to] of Object.entries(MOVED)) if (!TUTORIAL.includes(to.split('#')[0])) say(false, `${from} leads to ${to}, which doesn't exist`);

console.log('\nButtons');
const template = readFileSync('wiki/templates/Tutorial/Button.wikitext', 'utf8');
const messages = [...template.matchAll(/\{\{int:([^}]+)\}\}/g)].map((m) => m[1]);
const found = (await api(LIVE, { action: 'query', meta: 'allmessages', ammessages: [...messages, 'visualeditor-ca-editsource'].join('|'), amlang: 'en' })).query.allmessages;
for (const m of found) say(!m.missing, `${m.name}: ${m.content ?? 'gone'}`);
say(found.find((m: any) => m.name === 'visualeditor-ca-editsource')?.content === 'Edit source', 'Edit source');
const songlist = ['SonglistCRUD/SonglistViewSwitch.ts', 'SonglistEdit/SonglistEditGrid.ts'].map((f) => readFileSync(`src/gadgets/contents/${f}`, 'utf8')).join('');
for (const label of ['List', 'Table', 'Edit', '+ Add row', 'Commit', 'Review']) say(songlist.includes(`'${label}'`), `song list: ${label}`);
say(/>\s*Check\s*<|'Check'/.test(readFileSync('src/gadgets/backstage/BackstageCore/app.ts', 'utf8')), 'upload: Check');
const kinds = ['Official Avatars', 'Song Avatars', 'Real Life Photos', 'Single and Album Covers', 'Fairuse'];
const gone = (await api(LIVE, { action: 'query', titles: kinds.map((k) => `Template:${k}`).join('|') })).query.pages.filter((p: any) => p.missing);
say(!gone.length, `upload: ${kinds.length} license templates${gone.length ? `, missing ${gone.map((p: any) => p.title)}` : ''}`);
const lists = (await Promise.all(['primary', 'secondary'].map((l) => api(LIVE, { action: 'parse', page: `MediaWiki:PreloadTemplates/${l}`, prop: 'wikitext' })))).map((r) => r.parse.wikitext);
say(/\|Cover List/.test(lists[0]), 'preload menu 1: Cover List');
for (const name of ['Lyrics', 'Anikora', 'Utattemita Tour']) say(lists[1].includes(`|${name}\n`), `preload menu 2: ${name}`);

console.log('\nExamples');
await Promise.all(TUTORIAL.map(async (title) => {
  const source = readFileSync(`wiki/project/${title.replace('Utaite Wiki:', '')}.wikitext`, 'utf8').replace(/\r/g, '');
  const examples = [...source.matchAll(/<syntaxhighlight[^>]*>\n([^]*?)\n<\/syntaxhighlight>/g)].map((m) => m[1]).filter((e) => !e.startsWith('#REDIRECT'));
  const results = await Promise.all(examples.map(async (example) => {
    // Some examples are only lines of a template or rows of a table
    const has = (field: string): string => (example.includes(`|${field}=`) ? '' : `|${field}=Test\n`);
    const song = title.endsWith('Original Songs');
    const whole = example.startsWith('|-') ? `{{ColorCodedLyrics}}\n{| class="ccl-lyrics"\n! Japanese !! Romaji !! English\n${example}\n|}`
      : example.startsWith('|') ? (song ? `{{OriginalSong\n${example}\n}}` : `{{Album\n|datereleased=December 31, 2026\n${has('albumtitle')}${has('t1title')}${example}\n}}`)
        : example === '<ref name="profile"/>' ? `<ref name="profile">Test</ref>${example}` : example;
    const { parse } = await api(WIKI, { action: 'parse', text: whole, title: song ? 'SIXFONIA/Songs/Test (Test)' : 'Test', contentmodel: 'wikitext', prop: 'text|categories|parsewarnings' });
    const bad = [...parse.text.matchAll(/class="[^"]*\b(?:error|scribunto-error)\b[^"]*"[^>]*>([^<]*)/g)].map((m: any) => m[1] || 'an error')
      .concat(parse.categories.map((c: any) => c.category).filter((c: string) => /unknown|unreadable|error|to_check|twice/i.test(c)), parse.parsewarnings ?? []);
    if (bad.length) console.log(`      ${title}: ${example.split('\n').slice(0, 2).join(' ')} … ${[...new Set(bad)].join('; ').slice(0, 300)}`);
    return !bad.length;
  }));
  if (results.length) say(results.every(Boolean), `${title.replace('Utaite Wiki:', '')}: ${results.length} examples`);
}));

console.log(failed ? `\n${failed} failed` : '\nEverything fits');
process.exitCode = failed ? 1 : 0;
