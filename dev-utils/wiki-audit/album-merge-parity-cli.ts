/**
 * Renders every page that uses {{Album}} or {{AlbumType2}} twice — as it is
 * now, and with every such call pointed at the merged sandbox template — and
 * reports anything the current render shows that the sandbox render lacks.
 * See album-merge-parity.ts for what is compared and what may differ.
 *
 * The current render comes from action=parse&page=, which is served from the
 * parser cache; only the sandbox render is an uncached parse. The comparison is
 * of link targets, files, categories and ids, which do not depend on the render
 * mode (album-parity-cli.ts compares display text, which does). Parses run one
 * at a time with a delay: batching uncached parses of these pages returned
 * HTTP 503 during research.
 *
 * Read-only. No write method is imported.
 *
 * Usage:
 *   node --env-file=.env dev-utils/wiki-audit/album-merge-parity-cli.ts [--limit=N] [--from=N]
 *
 * Articles and categories: many group pages are categories.
 */
import { writeFile } from 'fs/promises';
import { createClient, queryAll, chunk } from './lib/api.ts';
import { createProgress, formatDuration } from './lib/progress.ts';
import { extractFacts, compareRenders, retarget, albumTypes, type MergeDiff } from './album-merge-parity.ts';

const UA = 'UtaiteWikiAlbumMergeParity/1.0 (repo tooling; read-only)';
const DELAY_MS = 1500;
const SANDBOX = 'User:Arknomahounorobotto/sandbox/Album';
const PROPS = 'text|externallinks|images|links|categories';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const arg = (name: string): number | undefined => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? Number(a.slice(name.length + 3)) : undefined;
};

interface Result extends MergeDiff {
  page: string;
}

async function main(): Promise<void> {
  const apiUrl = process.env.WIKI_API_URL;
  if (!apiUrl) {
    console.error('WIKI_API_URL is not set. Run with: node --env-file=.env …');
    process.exitCode = 1;
    return;
  }
  const client = createClient(apiUrl, UA);

  const titles = new Set<string>();
  for (const t of ['Template:Album', 'Template:AlbumType2']) {
    const ei = await queryAll(
      client,
      { action: 'query', list: 'embeddedin', eititle: t, einamespace: '0|14', eilimit: '500', eifilterredir: 'nonredirects' },
      (d) => d.query.embeddedin,
    );
    for (const e of ei) titles.add(e.title);
  }
  const from = arg('from') ?? 0;
  const all = [...titles].sort().slice(from, arg('limit') ? from + arg('limit')! : undefined);

  // Sources are cheap: 50 per request.
  const source = new Map<string, string>();
  for (const batch of chunk(all, 50)) {
    const d = await client.query({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|') });
    for (const p of d.query.pages) source.set(p.title, p.revisions?.[0]?.slots?.main?.content ?? '');
  }

  console.log(`${all.length} pages. Sandbox: ${SANDBOX}\n`);
  const progress = createProgress(all.length);
  const started = Date.now();

  const failures: Result[] = [];
  const errors: { page: string; error: string }[] = [];
  const indirect: string[] = [];
  const allowed = new Map<string, number>();
  const added = new Map<string, number>();
  const tally = (m: Map<string, number>, items: string[]) => {
    // Bucketed by kind and reason, so the summary stays readable; categories
    // are few enough to name.
    for (const it of items) {
      const key = it.startsWith('categories: ') ? it : it.replace(/^(\w+): .*?( \(.*\))?$/, '$1$2');
      m.set(key, (m.get(key) ?? 0) + 1);
    }
  };

  for (const page of all) {
    const wikitext = source.get(page) ?? '';
    const candidateText = retarget(wikitext, SANDBOX);
    if (!candidateText) {
      // Transcludes an album only through another page; that page is checked itself.
      indirect.push(page);
      console.log(progress.line('skip (indirect)', page));
      continue;
    }

    try {
      const now = await client.query({ action: 'parse', page, prop: PROPS, disablelimitreport: '1' });
      await sleep(DELAY_MS);
      const next = await client.query({
        action: 'parse', title: page, text: candidateText, prop: PROPS,
        contentmodel: 'wikitext', disablelimitreport: '1',
      });
      await sleep(DELAY_MS);

      const types = albumTypes(wikitext);
      const diff = compareRenders(extractFacts(now.parse), extractFacts(next.parse), {
        singersMayDrop: types.length > 0 && types.every((t) => t === 'collab' || t === 'unit'),
      });
      tally(allowed, diff.allowed);
      tally(added, diff.added);
      if (diff.missing.length) failures.push({ page, ...diff });
      console.log(progress.line(diff.missing.length ? `MISSING (${diff.missing.length})` : 'ok', page));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push({ page, error: message });
      console.log(progress.line(`ERROR ${message}`, page));
      // A 503 means we are pushing too hard; back off before continuing.
      await sleep(DELAY_MS * 4);
    }
  }

  await writeFile('album-merge-parity.json', JSON.stringify({ failures, errors, indirect }, null, 1));

  console.log(`\nFinished in ${formatDuration(Date.now() - started)}.`);
  console.log(`${failures.length} of ${all.length - indirect.length} pages lose something; ${indirect.length} skipped as indirect.`);
  if (errors.length) console.log(`${errors.length} pages could not be checked.`);
  console.log('\nExpected losses:');
  for (const [k, n] of allowed) console.log(`  ${String(n).padStart(5)}  ${k}`);
  console.log('\nAdditions:');
  for (const [k, n] of added) console.log(`  ${String(n).padStart(5)}  ${k}`);
  for (const f of failures) {
    console.log(`\n${f.page}`);
    for (const d of f.missing) console.log(`  - ${d}`);
  }

  if (failures.length || errors.length) process.exitCode = 1;
}

await main();
