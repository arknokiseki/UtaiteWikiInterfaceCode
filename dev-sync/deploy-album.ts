/**
 * Targeted deploy for the album work's wiki pages (Module:Album, AlbumType2,
 * Track), which live in wiki/ and which `sync.ts` does not handle.
 *
 * It used to push three gadget pages too (citizen-templates.css,
 * datatables-helper.js and an append-only block in Datatables.css), because
 * the repo's gadget source was behind live at the time. Since the 2026-10-03
 * reconciliation src/ matches live and those pages go through `sync.ts` like
 * every other gadget; pushing them here would bypass that check, and the
 * append-only block would be added a second time (the build strips the
 * comments that marked it).
 *
 * Runs a dry run by default. Pass --write to actually save.
 *
 *   node --env-file=.env dev-sync/deploy-album.ts
 *   node --env-file=.env dev-sync/deploy-album.ts --write
 *   node --env-file=.env dev-sync/deploy-album.ts --write --only=Module:Album
 *   node --env-file=.env dev-sync/deploy-album.ts --sandbox --write
 */
import { Mwn } from 'mwn';
import { readFile } from 'fs/promises';

const WRITE = process.argv.includes('--write');
/** --sandbox saves the repo's module and template to sandbox pages instead. */
const SANDBOX = process.argv.includes('--sandbox');
/** --only=<page>[,<page>...] limits the run to those pages, to stage a deploy. */
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice('--only='.length)
  .split(',').map((s) => s.trim()).filter(Boolean);

interface Target {
  page: string;
  file: string;
  /** 'replace' overwrites the page. */
  mode: 'replace';
  summary: string;
  /** Rewrites the file's text before it is saved. */
  transform?: (text: string) => string;
}

const SANDBOX_TEMPLATE = 'User:Arknomahounorobotto/sandbox/Album';

// Scribunto only invokes pages in the Module namespace, so the module sandbox
// cannot live in user space with the rest.
const SANDBOX_TARGETS: Target[] = [
  {
    page: 'Module:Album/sandbox',
    file: 'wiki/modules/Album.lua',
    mode: 'replace',
    summary: 'Sandbox for merging Template:Album into the main design',
  },
  {
    page: SANDBOX_TEMPLATE,
    file: 'wiki/templates/Album.wikitext',
    mode: 'replace',
    summary: 'Sandbox copy of the merged Template:Album, invoking Module:Album/sandbox',
    transform: (text) => text
      .replace('{{#invoke:Album|main}}', '{{#invoke:Album/sandbox|main}}')
      .replace(/<noinclude>[\s\S]*<\/noinclude>/,
        '<noinclude>Sandbox copy of the merged [[Template:Album]]; invokes [[Module:Album/sandbox]]. Used by the merge parity check.</noinclude>'),
  },
  {
    page: 'User:Arknomahounorobotto/sandbox/Album/testcases',
    file: 'wiki/sandbox/album-merge-testcases.wikitext',
    mode: 'replace',
    summary: 'Test cases for the Template:Album merge',
  },
];

const TARGETS: Target[] = [
  // What Template:Album was before the merge, first, so that nothing is only in a page history
  {
    page: 'Template:Archive/Album/doc',
    file: 'wiki/templates/Archive/Album/doc.wikitext',
    mode: 'replace',
    summary: 'Archive of Template:Album/doc before the merge with AlbumType2',
  },
  {
    page: 'Template:Archive/Album',
    file: 'wiki/templates/Archive/Album.wikitext',
    mode: 'replace',
    summary: 'Archive of Template:Album before the merge with AlbumType2',
  },
  {
    page: 'Template:Archive/Album/preload',
    file: 'wiki/templates/Archive/Album/preload.wikitext',
    mode: 'replace',
    summary: 'Archive of Template:Album/preload before the merge with AlbumType2',
  },
  // A doc page goes out before its template: saved the other way round, the template's page
  // keeps saying that it has no documentation until it is purged.
  // The merge of Template:Album into the main design, in this order. The
  // module change is additive (legacy pages look the same), so it goes first;
  // Template:Album then switches its pages (309 articles and the group categories). Rolling that back is one edit:
  // put |variant=legacy back into Template:Album.
  {
    page: 'Category:Albums with unreadable SoundCloud links',
    file: 'wiki/categories/Albums with unreadable SoundCloud links.wikitext',
    mode: 'replace',
    summary: 'Tracking category for the crossfadesc parameter of Template:Album',
  },
  {
    // The repo is authoritative for this one: it originated here and every
    // live revision so far was pasted from it. The dry run still reports any
    // line that would be lost, which would reveal an edit made on-wiki.
    page: 'Module:Album',
    file: 'wiki/modules/Album.lua',
    mode: 'replace',
    summary: 'Album: read the first release date in any common format, for the list of collab albums',
  },
  // Before Template:Album: it reads the old form of the saved dates as well as the new one
  {
    page: 'Template:CA-row/doc',
    file: 'wiki/templates/CA-row/doc.wikitext',
    mode: 'replace',
    summary: 'The rows come from Template:Album now, not Template:CA',
  },
  {
    page: 'Template:CA-row',
    file: 'wiki/templates/CA-row.wikitext',
    mode: 'replace',
    summary: 'Show its own documentation',
  },
  {
    page: 'Template:CA/doc',
    file: 'wiki/templates/CA/doc.wikitext',
    mode: 'replace',
    summary: 'No longer used: Template:Album does this with type=collab',
  },
  {
    page: 'Template:Collab Album/preload',
    file: 'wiki/templates/Collab Album/preload.wikitext',
    mode: 'replace',
    summary: 'Use the short parameter names',
  },
  {
    page: 'Template:UtaiteUnit/preload',
    file: 'wiki/templates/UtaiteUnit/preload.wikitext',
    mode: 'replace',
    summary: 'Use the short parameter names',
  },
  {
    page: 'Template:Album/doc',
    file: 'wiki/templates/Album/doc.wikitext',
    mode: 'replace',
    summary: 'Document which release dates can be read',
  },
  {
    page: 'Template:Album',
    file: 'wiki/templates/Album.wikitext',
    mode: 'replace',
    summary: 'Save the release date as 2019-08-02 for the list of collab albums',
  },
  {
    page: 'Template:Album/preload',
    file: 'wiki/templates/Album/preload.wikitext',
    mode: 'replace',
    summary: 'Use the short parameter names',
  },
  {
    page: 'Category:Units with Albums or Singles',
    file: 'wiki/categories/Units with Albums or Singles.wikitext',
    mode: 'replace',
    summary: 'Category for {{Album|type=unit}}',
  },
  {
    page: 'Template:AlbumType2/doc',
    file: 'wiki/templates/AlbumType2/doc.wikitext',
    mode: 'replace',
    summary: 'Merged into Template:Album/doc',
  },
  {
    page: 'Template:AlbumType2',
    file: 'wiki/templates/AlbumType2.wikitext',
    mode: 'replace',
    summary: 'Merged into Template:Album',
  },
  {
    page: 'Template:AlbumType2/preload',
    file: 'wiki/templates/AlbumType2/preload.wikitext',
    mode: 'replace',
    summary: 'Merged into Template:Album/preload',
  },
];

async function initBot(): Promise<Mwn> {
  const bot = new Mwn({
    apiUrl: process.env.WIKI_API_URL,
    username: process.env.BOT_USERNAME,
    password: process.env.BOT_PASSWORD,
    userAgent: process.env.BOT_USERAGENT,
    OAuth2AccessToken: process.env.BOT_OAUTH_ACCESS_TOKEN,
    silent: true,
    retryPause: 5000,
    maxRetries: 5,
  });

  if (process.env.BOT_USERNAME && process.env.BOT_PASSWORD) {
    await bot.login({
      apiUrl: process.env.WIKI_API_URL,
      username: process.env.BOT_USERNAME,
      password: process.env.BOT_PASSWORD,
    });
  } else {
    bot.initOAuth();
    await bot.getTokensAndSiteInfo();
  }
  return bot;
}

async function main(): Promise<void> {
  const bot = await initBot();
  console.log(`logged in as ${process.env.BOT_USERNAME}`);
  console.log(WRITE ? 'MODE: write\n' : 'MODE: dry run (pass --write to save)\n');

  for (const target of SANDBOX ? SANDBOX_TARGETS : TARGETS) {
    if (ONLY.length && !ONLY.includes(target.page)) continue;
    const built = await readFile(target.file, 'utf8');
    const live = (await bot.read(target.page))?.revisions?.[0]?.content ?? '';

    const next = target.transform ? target.transform(built) : built;

    const liveLines = live.split('\n');
    const nextLines = next.split('\n');
    const nextSet = new Set(nextLines.map((l) => l.trimEnd()));
    const lost = liveLines.filter((l) => l.trim() !== '' && !nextSet.has(l.trimEnd()));

    console.log(`${target.page}`);
    console.log(`   mode ${target.mode}  live ${liveLines.length} -> ${nextLines.length} lines`);
    console.log(`   lines present live but not in the new text: ${lost.length}`);

    if (live.replace(/\r\n/g, '\n').trimEnd() === next.replace(/\r\n/g, '\n').trimEnd()) {
      console.log('   unchanged, skipping\n');
      continue;
    }

    if (!WRITE) {
      console.log('   would save\n');
      continue;
    }

    await bot.save(target.page, next, target.summary);
    console.log('   saved\n');
  }
}

await main();
