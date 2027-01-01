/**
 * Helps to retire templates and modules. Reads the wiki and never deletes or edits a page there.
 *
 *   node dev-utils/retire/cli.ts check --list=.scratch/retire/list.txt
 *   node dev-utils/retire/cli.ts clean --list=.scratch/retire/list.txt [--write]
 *
 * The list has one page per line, with its namespace.
 *
 * check: before the deletion. Sorts the pages into "used", "look at these" and "nothing found", and
 *   writes the last group to <list>.ready.txt. Uses by other pages in the list don't count.
 * clean: after the deletion. Asks the live wiki whether every page is gone, and removes the copies
 *   under wiki/ with their entries in _manifest.json and _redirects.tsv. Without --write it only
 *   shows them. It stages and commits nothing, and leaves files with uncommitted changes alone.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { candidates } from '../../dev-sync/lib/pages.ts';
import { chunk, createClient, queryAll } from '../wiki-audit/lib/api.ts';
import { mentions } from './mentions.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const command = process.argv[2];
const list = option('list');
if (!['check', 'clean'].includes(command) || !list) throw new Error('Usage: cli.ts check|clean --list=<file>');
const titles = [...new Set(readFileSync(list, 'utf8').split('\n').map((l) => l.trim().replace(/_/g, ' ')).filter(Boolean))];
const odd = titles.filter((t) => !/^(Template|Module|MediaWiki|Category|Utaite Wiki):./.test(t));
if (!titles.length || odd.length) throw new Error(`No usable namespace: ${odd.join(', ') || 'the list is empty'}`);
const listed = new Set(titles);
const live = createClient('https://utaite.wiki/w/api.php', 'WikiRetirePages/1.0 (read-only)');

const there = new Set<string>();
for (const some of chunk(titles, 50)) {
  const { query } = await live.query({ action: 'query', titles: some.join('|') });
  for (const p of query.pages) if (!p.missing) there.add(p.title);
}

if (command === 'check') {
  const gone = titles.filter((t) => !there.has(t));
  if (gone.length) console.log(`Not on the wiki (deleted already, or misspelled): ${gone.join(', ')}\n`);
  const code: { title: string; text: string }[] = [];
  for (const namespace of ['8', '10', '828']) {
    code.push(...await queryAll(live, { action: 'query', generator: 'allpages', gapnamespace: namespace, gaplimit: '50', prop: 'revisions', rvprop: 'content', rvslots: 'main' },
      (d) => (d.query?.pages ?? []).filter((p: any) => p.revisions).map((p: any) => ({ title: p.title, text: p.revisions[0].slots.main.content }))));
  }
  for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (/\.(ts|js|less|css|vue|yaml)$/.test(file)) code.push({ title: `src/${file.replace(/\\/g, '/')}`, text: readFileSync(`src/${file}`, 'utf8') });
  }
  console.log(`Searched ${code.length} pages and files of code\n`);

  const used: string[] = [];
  const look: string[] = [];
  const ready: string[] = [];
  const short = (names: Iterable<string>) => { const all = [...new Set(names)]; return `${all.slice(0, 6).join(', ')}${all.length > 6 ? ` and ${all.length - 6} more` : ''}`; };
  for (const title of titles.filter((t) => there.has(t))) {
    // Its own documentation shows every template
    const others = (d: any[]) => d.map((p) => p.title).filter((t) => !listed.has(t) && t !== `${title}/doc`);
    const [shown, linked, written] = await Promise.all([
      live.query({ action: 'query', list: 'embeddedin', eititle: title, eilimit: '500' }).then((d) => others(d.query.embeddedin)),
      live.query({ action: 'query', list: 'backlinks', bltitle: title, bllimit: '500' }).then((d) => others(d.query.backlinks)),
      live.query({ action: 'query', list: 'search', srsearch: `insource:"${title}"`, srnamespace: '*', srlimit: '50', srprop: '' }).then((d) => others(d.query.search)),
    ]);
    const found = code.filter((c) => !listed.has(c.title) && c.title !== `${title}/doc`).map((c) => ({ title: c.title, ...mentions(c.text, title) }));
    const calls = found.filter((f) => f.sure).map((f) => f.title);
    const words = found.filter((f) => f.word && !f.sure).map((f) => f.title);
    if (shown.length || calls.length) used.push(`${title}\n    ${[shown.length ? `shown on: ${short(shown)}` : '', calls.length ? `named in code: ${short(calls)}` : ''].filter(Boolean).join('\n    ')}`);
    else {
      const texts = [...linked, ...written];
      const brief = title.slice(title.indexOf(':') + 1).length <= 3;
      if (texts.length || words.length || brief) look.push(`${title}\n    ${[texts.length ? `linked or written on: ${short(texts)}` : '', words.length ? `the word is in: ${short(words)}` : '', brief ? 'the name is too short to search for as a word' : ''].filter(Boolean).join('\n    ')}`);
      else ready.push(title);
    }
  }
  console.log(`USED (${used.length})\n${used.join('\n')}\n\nLOOK AT THESE (${look.length})\n${look.join('\n')}\n\nNOTHING FOUND (${ready.length})\n${ready.join('\n')}`);
  writeFileSync(`${list}.ready.txt`, ready.length ? `${ready.join('\n')}\n` : '');
  console.log(`\n→ ${list}.ready.txt`);
} else {
  const WRITE = process.argv.includes('--write');
  if (there.size) console.log(`Still on the wiki, so their copies stay: ${[...there].join(', ')}\n`);
  const gone = new Set(titles.filter((t) => !there.has(t)));
  const raw = readFileSync('wiki/_manifest.json', 'utf8');
  const manifest = JSON.parse(raw);
  const paths = new Map<string, string>(manifest.entries.map((e: any) => [e.title, e.path]));
  const changed = new Set(execFileSync('git', ['-c', 'core.quotepath=off', 'status', '--porcelain', '-z', '--', 'wiki'], { encoding: 'utf8' }).split('\0').filter(Boolean).map((l) => l.slice(3)));
  const kept = new Set<string>();
  let files = 0;
  for (const title of gone) {
    for (const file of new Set([paths.get(title), ...candidates(title)].filter((f): f is string => !!f && existsSync(f)))) {
      if (changed.has(file)) { console.log(`KEPT, it has uncommitted changes: ${file}`); kept.add(title); continue; }
      console.log(`${WRITE ? 'removed' : 'would remove'} ${file}`);
      files++;
      if (WRITE) unlinkSync(file);
    }
  }
  const drop = (title: string) => gone.has(title) && !kept.has(title);
  const entries = manifest.entries.filter((e: any) => !drop(e.title));
  const lines = readFileSync('wiki/_redirects.tsv', 'utf8').split('\n');
  const redirects = lines.filter((l) => !drop(l.split('\t')[0]));
  const dangling = redirects.filter((l) => drop((l.split('\t')[1] ?? '').trim()));
  console.log(`${files} files, ${manifest.entries.length - entries.length} manifest entries, ${lines.length - redirects.length} redirects ${WRITE ? 'removed' : 'would be removed'}`);
  if (dangling.length) console.log(`These redirects still lead to a deleted page:\n  ${dangling.join('\n  ')}`);
  if (WRITE) {
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const indent = /\n(\s+)"/.exec(raw)?.[1] ?? '  ';
    writeFileSync('wiki/_manifest.json', JSON.stringify({ ...manifest, entries }, null, indent).replace(/\n/g, eol) + (/\n$/.test(raw) ? eol : ''));
    writeFileSync('wiki/_redirects.tsv', redirects.join('\n'));
  }
  const tracked = execFileSync('git', ['ls-files', '-z', 'wiki', 'docs', 'src', 'dev-sync', 'dev-utils', 'CLAUDE.md'], { encoding: 'utf8' }).split('\0')
    .filter((f) => f && existsSync(f) && !/^wiki\/_|\.(png|webp|svg|woff2?)$/.test(f));
  const named = tracked.flatMap((f) => { const text = readFileSync(f, 'utf8'); const names = [...gone].filter((t) => mentions(text, t).sure); return names.length ? [`${f}: ${names.join(', ')}`] : []; });
  if (named.length) console.log(`\nStill named in the repository:\n  ${named.join('\n  ')}`);
}
