# Utaodo Collection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. If neither is installed, follow the tasks in order. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** All ten seasons of Utaodo Collection as searchable, read-only pages, with names linked to articles by Nico Nico account, and results that articles can show.

**Architecture:** An import in TypeScript turns the old CSV files, three live pages and the official site into one JSON page per season. `Module:Utaodo Collection` draws the season page from that JSON, asks `Bucket:Social accounts` whose accounts they are, and saves every place in `Bucket:Utaodo results`. The overview and the results in articles read only Bucket.

**Tech Stack:** Scribunto Lua 5.1, Bucket, TabberNeue, the existing `Datatables` gadget, Node with TypeScript, Jest with fengari, mwn.

**Spec:** `docs/superpowers/specs/2026-12-31-utaodo-collection-design.md`

## Global Constraints

- **All rankings of a season on one page, in tabs.** If it is slow, make it faster first. Split only after telling the user.
- A name alone never makes a link. Never a red link. If two articles have the same account, no link.
- Romanized names and titles are optional everywhere. An empty one never blocks or warns.
- Season labels say "Autumn", not "Fall". Up to `2025-spring` the event's name is "Utattemita Collection", from `2025-autumn` on "Utaodo Collection".
- Everything from Nico Nico is shown through `mw.text.nowiki`. Videos match `^[sn][mo]%d+$`, accounts `^%d+$`.
- `C:/Users/sinta/projects/getplaylistdata` is read only.
- Requests to Nico Nico: one per second at most, user agent `utaite-wiki-tools/1.0`, no personal details.
- Nothing is saved on the live wiki before Task 9, and Task 9 needs the user's OK. Nothing old is deleted.
- Work in a git worktree on branch `feat/utaodo-collection`: other sessions use this folder. Stage files by path. End commit messages with the attribution line.
- No `require` at the top level of a module (test harness). No new packages.
- Edit summaries stay neutral.

## Review Focus

1. Titles with `[[`, `{{`, `|`, `<script>`, a leading `=` or a URL: shown as typed, table intact (Task 2).
2. An utaite with two Nico Nico accounts, one of them marked deleted: both count, results are merged (Tasks 2 and 4).
3. `LAN` and `LaN`: Bucket mixes them up, results must not (Task 4).
4. A row without an account, a season without dates, an award without a video: no "nil", no broken link (Tasks 2 and 3).
5. A second import after somebody filled in `article` or a romanized title on the wiki: it stays (Task 6).

## Files

| File | Job |
|---|---|
| `wiki/modules/Utaodo Collection.lua` (new) | Season page, overview, results, saving rows |
| `wiki/modules/Utaodo Collection/seasons.lua` (new, written by the import) | List of seasons |
| `wiki/buckets/Utaodo results.json` (new) | Bucket fields |
| `wiki/templates/Utaodo Collection season.wikitext`, `… seasons.wikitext`, `… results.wikitext`, each with `/doc` (new) | Call the module |
| `wiki/templates/Utaodo Collection/styles.css.css` (new) | Styles, classes start with `udc-` |
| `wiki/pages/Utaodo Collection.wikitext` (new) | Text of the overview |
| `dev-utils/utaodo/seasons.ts`, `read.ts`, `accounts.ts`, `build.ts`, `import-cli.ts` (new) | Import |
| `dev-utils/utaodo/awards-2026.csv` (new) | Awards collected by hand |
| `dev-sync/deploy-utaodo.ts` (new) | Publishing |
| `dev-utils/lua-test/utaodo.test.ts`, `dev-utils/utaodo/*.test.ts` (new) | Tests |
| `dev-utils/lua-test/lua-harness.ts` (changed) | A real `nowiki` |
| `src/gadgets/contents/utacolle/` → `archive/unused-gadgets/utacolle/` | Switched-off gadget |

Results of the import go to `utaodo.local/` (ignored by git): `<slug>.json`, `accounts.json` (cache), `links.tsv`.

## Shared shapes

```ts
// dev-utils/utaodo/build.ts
interface Row { rank: number; video: string; uploader: string; title: string; user?: string;
  uploader_romaji?: string; title_romaji?: string; article?: string }
interface Award extends Omit<Row, 'rank'> { award: string; tier: string }
interface Ranking { id: string; label: string; rows: Row[] }
interface SeasonData { season: string; name: string; start?: string; end?: string; url?: string;
  rankings: Ranking[]; awards: Award[] }
```

`Bucket:Utaodo results`: `season`, `ranking` (the label), `award`, `tier`, `singer`, `account`, `article` are TEXT; `place` is INTEGER; `video` and `title` are TEXT without index. `article` holds only a page typed in the data. An account is matched when it is read, so that a new article finds its old results.

`Module:Utaodo Collection/seasons` returns a list, newest first:
`{ slug = '2026-autumn', page = 'Utaodo Collection/2026/Autumn', name = 'Utaodo Collection', label = 'Autumn 2026', start = '2026-09-24', finish = '2026-09-28', url = '…' }`

---

### Task 1: One page can hold a season

Settles the riskiest assumption first, on the local wiki. Nothing from this task is kept except the Bucket page.

**Files:** Create `wiki/buckets/Utaodo results.json`

- [ ] Create the worktree. Write the Bucket page with the fields above and save it on the local wiki.
- [ ] Save a throwaway module and page there: 400 rows with 80-character Japanese titles in 6 tabs, 400 Bucket rows, and the account query (`where('site', 'niconico').limit(5000)`).
- [ ] Check: `bucket('utaodo_results').select('place').limit(5000).run()` through the API gives 400 rows, and there is no Bucket error on the page.
- [ ] Measure: "Real time usage" in the parser report, HTML size, and in the browser the time until all tables are set up, on desktop and at 375px. Aim: under 3 s to parse, under 1 s for the tables.
- [ ] If the tables are too slow, note it for Task 7: set up a table when its tab opens. If saving 400 rows fails, stop and tell the user.
- [ ] Delete the throwaway pages on the local wiki. Commit the Bucket file: `feat(utaodo): bucket for results`

**Result (2026-12-31, Autumn 2025, 400 rows):** 0.16 s to build, 400 rows in Bucket, 140 KB of HTML, 0.75 s for all six tables on desktop. On phones a table is already set up only when its tab opens. No change needed. MediaWiki rewrites text that isn't NFC, so the import normalizes it.

### Task 2: Rows and tables

**Files:** Create `wiki/modules/Utaodo Collection.lua`, `dev-utils/lua-test/utaodo.test.ts`; modify `dev-utils/lua-test/lua-harness.ts`

**Produces:**
- `p._accounts(rows)` → table: account → page name, or `false` if two pages have it. Rows: `{ page_name, account_key }`
- `p._article(row, accounts)` → page name or nil; second value `true` if two articles share the account
- `p._singer(row, accounts)`, `p._video(row)` → wikitext
- `p._table(ranking, accounts)`, `p._awards(awards, accounts)` → wikitext tables

- [ ] Give the harness a `mw.text.nowiki` that encodes `" & ' < = > [ ] { | }` as `&#nn;` and `://` as `&#58;//`, like Scribunto. Run `pnpm tests dev-utils/lua-test`: all existing Lua tests still pass. If one relied on the old stub, correct its expectation, not the module.
- [ ] Write the failing tests:

```ts
const acc = `M._accounts({ {page_name='Glutamine',account_key='5390149'}, {page_name='A',account_key='7'}, {page_name='B',account_key='7'}, {page_name='Tsukimi',account_key='1'}, {page_name='Tsukimi',account_key='2'} })`;
const singer = (row: object) => m.eval(`(M._singer(${toLua(row)}, ${acc}))`);
it('links by account, Japanese name below', () => expect(singer({ uploader: 'ぐるたみん', user: '5390149' }))
  .toBe('[[Glutamine]]<div class="udc-sub" lang="ja">ぐるたみん</div>'));
it('a name alone never links', () => expect(singer({ uploader: 'Glutamine' })).toBe('Glutamine'));
it('unknown account: plain, with the romanized name below if there is one', () => {
  expect(singer({ uploader: 'あられ', user: '99' })).toBe('あられ');
  expect(singer({ uploader: 'あられ', user: '99', uploader_romaji: 'Arare' })).toBe('あられ<div class="udc-sub">Arare</div>');
});
it('two articles, one account: no link', () => expect(singer({ uploader: 'x', user: '7' })).toBe('x'));
it('both accounts of one utaite', () => expect(singer({ uploader: 'つき', user: '2' })).toContain('[[Tsukimi]]'));
it('a typed article wins', () => expect(singer({ uploader: 'x', user: '5390149', article: 'Sou' })).toContain('[[Sou]]'));
it('the name only once', () => expect(m.eval(`(M._singer({uploader='Sou',article='Sou'}, {}))`)).toBe('[[Sou]]'));
it.each(['[[File:x.png]]', '{{Delete}}', 'a|b', '<script>alert(1)</script>', '=x=', 'https://evil.example'])('title %j is only text', (title) => {
  const out = m.eval(`M._video(${toLua({ video: 'sm9', title })})`);
  expect(out.startsWith('[https://www.nicovideo.jp/watch/sm9 ')).toBe(true);
  for (const c of ['[[', '{{', '|', '<script', '://evil']) expect(out).not.toContain(c);
});
it('odd or missing videos are not linked', () => {
  expect(m.eval(`M._video({video='sm9]x',title='T'})`)).toBe('T');
  expect(m.eval(`M._video({title='T'})`)).toBe('T');
});
it('a table', () => {
  const t = m.eval(`M._table({label='Top 100',rows={{rank=1,video='sm9',uploader='A',title='T'}}}, {})`);
  expect(t).toMatch(/^\{\| class="wikitable dataTable udc-table" data-order='\[\[0, "asc"\]\]'/);
  expect(t).toContain('! class="dt-type-numeric" | No.\n! Singer\n! Video');
  expect(t).not.toContain('nil');
});
it('awards without a video', () => expect(m.eval(`M._awards({{award='NRC賞',tier='優秀賞',video='',uploader='A',title='T'}}, {})`)).not.toMatch(/nil|nicovideo/));
```

- [ ] Run `pnpm tests dev-utils/lua-test/utaodo.test.ts`: fails, the module doesn't exist.
- [ ] Implement. An article is only linked when `p._article` gives it. Award columns: Award, Prize, Singer, Song.
- [ ] Run it again: passes. Commit: `feat(utaodo): rows and tables`

### Task 3: The season page

**Files:** Modify the module and its test; create `wiki/templates/Utaodo Collection season.wikitext` and `/doc`, `wiki/templates/Utaodo Collection/styles.css.css`, a first `wiki/modules/Utaodo Collection/seasons.lua` with two seasons

**Consumes:** Task 2. **Produces:**
- `p._dates(start, finish)` → string
- `p._winners(data, accounts)` → wikitext: the row with rank 1 of each ranking
- `p._bucketRows(data)` → list of rows for `Bucket:Utaodo results`
- `p._around(seasons, slug)` → previous and next season
- `p.season(frame)` → the page

- [ ] Write the failing tests:

```ts
it.each([
  ['2026-09-24', '2026-09-28', '24–28 September 2026'], ['2025-02-27', '2025-03-02', '27 February – 2 March 2025'], [undefined, undefined, ''],
])('dates %j %j', (a, b, out) => expect(m.eval(`M._dates(${toLua(a)}, ${toLua(b)})`)).toBe(out));
it('rows for Bucket', () => expect(m.json(`M._bucketRows(${toLua({ season: '2026-autumn',
  rankings: [{ id: 'top100', label: 'Top 100', rows: [{ rank: 2, video: 'sm1', uploader: 'あ', user: '5', title: 'T' }] }],
  awards: [{ award: 'NRC賞', tier: '優秀賞', uploader: 'い', title: 'U' }] })})`)).toEqual([
  { season: '2026-autumn', ranking: 'Top 100', place: 2, video: 'sm1', singer: 'あ', account: '5', title: 'T' },
  { season: '2026-autumn', award: 'NRC賞', tier: '優秀賞', singer: 'い', title: 'U' }]));
it('one winner per ranking', () => expect(m.eval(`M._winners(${toLua({ rankings: [
  { label: 'Top 100', rows: [{ rank: 1, uploader: 'A', title: 'T' }, { rank: 2, uploader: 'B', title: 'U' }] }, { label: 'Rookie', rows: [] }] })}, {})`))
  .toMatch(/^(?=.*Top 100)(?=.*A)(?!.*Rookie)(?!.*B)/s));
```

- [ ] Implement. `p.season` reads `<this page>/data.json` with `getContent`, asks for the accounts, calls `os.date('!%H')` so that the page refreshes hourly, saves the rows (main namespace only, inside `pcall`, as in `Module:GroupGallery`), and builds: `DISPLAYTITLE`, date, official link and neighbors, winners, tabs with `frame:extensionTag('tabber', …)`. Tabs: one per ranking in the order of the data, then Awards if there are any.
- [ ] A missing or broken data page shows `<strong class="error">` with its name. Shared accounts add `[[Category:Utaodo Collection pages with accounts to check]]`, a Bucket error `[[Category:Utaite with Bucket errors]]`.
- [ ] Tests pass. On the local wiki, a season made by hand with 3 rows per ranking renders with links, tabs and rows in Bucket. Commit: `feat(utaodo): season page`

### Task 4: Overview and results in articles

**Files:** Modify the module and its test; create the templates `seasons` and `results` with `/doc`, and `wiki/pages/Utaodo Collection.wikitext`

**Consumes:** `p._accounts`, `p._singer`, `p._video`. **Produces:**
- `p._sortResults(rows)` → newest season first (autumn after spring within a year), then place, awards last
- `p._mine(rows, page)` → rows whose `article` is exactly `page`
- `p._results(rows, seasons)` → wikitext, or `''`
- `p.seasons(frame)`, `p.results(frame)`, `p.missing(frame)`

- [ ] Write the failing tests:

```ts
const slugs = (rows: object[]) => (m.json(`M._sortResults(${toLua(rows)})`) as any[]).map((r) => `${r.season} ${r.place ?? r.award}`);
it('newest first, awards last', () => expect(slugs([{ season: '2025-spring', place: 1 }, { season: '2025-autumn', award: 'X' },
  { season: '2025-autumn', place: 9 }, { season: '2025-autumn', place: 2 }])).toEqual(['2025-autumn 2', '2025-autumn 9', '2025-autumn X', '2025-spring 1']));
it('LAN is not LaN', () => expect(m.json(`M._mine({{article='LAN',place=1},{article='LaN',place=2}}, 'LaN')`)).toEqual([{ article: 'LaN', place: 2 }]));
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ season: '2025-autumn', ranking: 'Top 100', place: i + 1, title: 'T', video: 'sm1' }));
it('folds after 8', () => {
  expect(m.eval(`M._results(${toLua(rows(8))}, {})`)).not.toContain('mw-collapsible');
  expect(m.eval(`M._results(${toLua(rows(11))}, {})`)).toContain('3 more');
});
it('nothing to show', () => expect(m.eval(`M._results({}, {})`)).toBe(''));
```

- [ ] Implement `p.results`: the accounts of the page are its rows in `social_accounts` with site `niconico` **and exactly this `page_name`**, deleted ones included. Then one query per account, plus one for `article`. The same video in the same ranking counts once. Argument 1 names another page. With no results, `mw.addWarning`.
- [ ] Implement `p.seasons`: one row per season with date, and the winners of Top 100, Rookie and Group from the rows with `place = 1`.
- [ ] Implement `p.missing` for the template's documentation: articles that have results and whose text doesn't contain `{{Utaodo Collection results`. Each with its number of results.
- [ ] Write the overview text: what the event is, that it was called Utattemita Collection until Spring 2025, that the wiki covers the utattemita side, then `{{Utaodo Collection seasons}}`. Facts only from the official "about" page, with the reference.
- [ ] Tests pass. Commit: `feat(utaodo): overview and results in articles`

### Task 5: Reading the sources

**Files:** Create `dev-utils/utaodo/seasons.ts`, `read.ts`, `read.test.ts`, `awards-2026.csv`

**Produces:**
- `SEASONS: SeasonInfo[]` with `slug`, `name`, `label`, `page`, `start?`, `end?`, `url?`, `source?` and `rankings: { id, label, expected, from }[]`
- `parseCsv(text): Record<string, string>[]`, `rowsFromCsv(records): Row[]`, `rowsFromLive(json): Row[]`, `rowsFromSite(html): Row[]`, `awardsFromCsv(records): Award[]`

- [ ] Write the failing tests:

```ts
it('older files keep the Japanese name in uploader_rom', () => expect(rowsFromCsv([{ rank: '2', video_id: 'sm40378252', uploader_raw: '', uploader_rom: 'あらき', title_raw: 'T', title_rom: '' }]))
  .toEqual([{ rank: 2, video: 'sm40378252', uploader: 'あらき', title: 'T' }]));
it('newer files have both', () => expect(rowsFromCsv([{ rank: '1', video_id: 'sm1', uploader_raw: 'あ', uploader_rom: 'A', title_raw: 'T', title_rom: 'R' }])[0])
  .toMatchObject({ uploader: 'あ', uploader_romaji: 'A', title_romaji: 'R' }));
it('leftover brackets go', () => expect(rowsFromCsv([{ rank: '1', video_id: 'sm1', uploader_raw: '', uploader_rom: '[[NG。[ノイズガアル。]]]', title_raw: 'T', title_rom: '' }])[0].uploader).toBe('NG。[ノイズガアル。]'));
it('live pages: ufu is the romanized name', () => expect(rowsFromLive([{ ranking: '1', song_title: 'T', utaite: '[[つきみぐー、]]', video_id: 'sm1', ufu: 'Tsukimi' }])[0])
  .toEqual({ rank: 1, video: 'sm1', uploader: 'つきみぐー、', title: 'T', uploader_romaji: 'Tsukimi' }));
it('the official site: desktop grid only, rank from the class', () => expect(rowsFromSite(SITE_SAMPLE).map((r) => [r.rank, r.video, r.uploader])).toEqual([[1, 'sm46816694', 'あられ'], [2, 'sm1', 'A & B']]));
it('CSV with quotes, commas, line breaks and a BOM', () => expect(parseCsv('\ufeffa,b\n"x, ""y""","1\n2"\n')).toEqual([{ a: 'x, "y"', b: '1\n2' }]));
```

  `SITE_SAMPLE` is a trimmed copy of the real page: a winner card before the ranking, `section.final-ranking` with `.final-ranking-grid.is-pc` (two `div.ranked-card.is-rank-N`), then the phone grid with the same two cards.
- [ ] Implement. `rowsFromSite` needs no HTML library: take the part between `final-ranking-grid is-pc` and the next `final-ranking-grid`, then one `ranked-card is-rank-N` at a time.
- [ ] Fill in `SEASONS`. Expected rows: Top 100 and Rookie 100; Group and Producer 30 in `2022-spring`, otherwise 50; collaboration 50 in `2025-autumn`, 28 in `2026-spring`, 38 in `2026-autumn`. Labels: Top 100, Rookie, Group, Hiiragi Magnetite, MikitoP, 164, doriko, marasy, Nem, Namiguru, Natsushiro Takaaki, Ine, kemu, Minami no Minami, halyosy, Jin, Yukino Ito, buzzG, Chinozo, Kairiki Bear, Irucaice, Maiki P, Utsu-P, Uta × Odo Collab. Use the wiki's own article title where the producer has one.
- [ ] Look up the dates of each season on official pages (the event sites, `blog.nicovideo.jp`, `info.nicovideo.jp`) and write the address into `source`. Leave out what has none.
- [ ] Collect the 2026 awards into `awards-2026.csv`, columns as in the old `_awards.csv` plus `source`: Spring from `/2026-spring/award/{pjsekai,smash,saikaigi}/` and `niconews/2865`, Autumn from `/2026-autumn/{echo,muv-luv,gate2,araki,compass}/` and `niconews/7438`. Only utattemita and collaboration winners. Read the pages again afterwards and compare every line.
- [ ] Tests pass. Commit: `feat(utaodo): read the sources`

### Task 6: Accounts, checks and the import

**Files:** Create `dev-utils/utaodo/accounts.ts`, `build.ts`, `import-cli.ts`, `accounts.test.ts`, `build.test.ts`; write `wiki/modules/Utaodo Collection/seasons.lua`

**Consumes:** Task 5. **Produces:**
- `parseThumbInfo(xml): { user: string } | { gone: true }`; anything else throws
- `lookUp(videos: string[], cacheFile: string, get: (url: string) => Promise<string>, wait: number): Promise<Record<string, string | null>>`
- `problems(ranking: Ranking, expected: number): string[]`
- `keepEdits(fresh: SeasonData, live: SeasonData | null): SeasonData`
- `seasonsLua(seasons: SeasonInfo[]): string`

- [ ] Write the failing tests:

```ts
const r = (rank: number, video = `sm${rank}`, uploader = 'A'): Row => ({ rank, video, uploader, title: 'T' });
it.each([
  ['fine', [r(1), r(2)], []], ['a gap', [r(1), r(3)], ['rank 2 is missing']], ['a rank twice', [r(1), r(1, 'sm9')], ['rank 1 is there twice', 'rank 2 is missing']],
  ['a video twice', [r(1), r(2, 'sm1')], ['sm1 is there twice']], ['no name', [r(1), r(2, 'sm2', '')], ['rank 2 has no name']], ['too few', [r(1)], ['1 row instead of 2']],
])('%s', (_n, rows, out) => expect(problems({ id: 'x', label: 'X', rows }, 2)).toEqual(out));
it('edits on the wiki stay', () => {
  const s = (row: object) => ({ season: 's', name: 'n', awards: [], rankings: [{ id: 'x', label: 'X', rows: [{ ...r(1), ...row }] }] });
  expect(keepEdits(s({ title: 'New' }), s({ article: 'Sou', title_romaji: 'R' })).rankings[0].rows[0]).toMatchObject({ title: 'New', article: 'Sou', title_romaji: 'R' });
});
const xml = (id: string) => `<thumb><user_id>${id}</user_id></thumb>`;
// `file` is a new temporary file for each test; `saved()` reads it as JSON
it('continues where it stopped, and asks once per video', async () => {
  writeFileSync(file, '{"sm1":"5"}');
  const asked: string[] = [];
  const out = await lookUp(['sm1', 'sm2', 'sm2'], file, async (url) => { asked.push(url); return xml('6'); }, 0);
  expect(asked).toEqual(['https://ext.nicovideo.jp/api/getthumbinfo/sm2']);
  expect(out).toEqual({ sm1: '5', sm2: '6' });
  expect(saved()).toEqual({ sm1: '5', sm2: '6' });
});
it('a failed request is not saved as "no account"', async () => {
  await expect(lookUp(['sm1', 'sm2'], file, async (url) => { if (url.endsWith('sm2')) throw new Error('503'); return xml('5'); }, 0)).rejects.toThrow('503');
  expect(saved()).toEqual({ sm1: '5' });
});
it('a deleted video has no account', () => expect(parseThumbInfo('<error><code>DELETED</code></error>')).toEqual({ gone: true }));
```

- [ ] All text is normalized to NFC and loses control characters, so that a second import shows no differences.
- [ ] Implement. `problems` lists in the order: number of rows (only if no other problem explains it), ranks, videos, names. The cache is written after every answer.
- [ ] `import-cli.ts --env=… [--write] [--season=slug]`: reads the sources, stops on any problem, adds the accounts, keeps edits from the wiki, checks that every page typed in `article` exists (otherwise it stops and names it), writes `utaodo.local/` and `seasons.lua`, then shows per season what differs from the wiki. Only `--write` saves the data pages, with content model `json`.
- [ ] Carry over from the live `2024/Fall/top100/en/data.json`: `utaite` where `ufu` is filled as `uploader_romaji`, `song_title` as `title_romaji` where it differs from the Japanese one.
- [ ] Run the whole import in the background (the lookup takes about an hour). Expected: 10 seasons, 3,556 places, no problems, about 2% without an account.
- [ ] Write `links.tsv`: account, article, all names it had in the rankings, number of places. Read it: every line where the name and the article clearly differ is checked on Nico Nico.
- [ ] Compare the first and last three rows of each ranking with the source, by a script that reads the sources again.
- [ ] Tests pass. Commit: `feat(utaodo): import`

### Task 7: On the local wiki

**Files:** Create `dev-sync/deploy-utaodo.ts`; modify styles and module as needed

- [ ] Write the script after `dev-sync/deploy-utaite-infobox.ts`: dry run by default, `--step=code|data|pages|redirects|articles|menu`, and it stops at a page that somebody edited since `utaodo.local/before/` was saved. The dry run saves that copy.
- [ ] Publish `code`, `data`, `pages` locally. Refresh the season pages, then the overview.
- [ ] Measure the biggest season as in Task 1. If it misses the aim: first take what costs most out of the rows, then set up tables when their tab opens. Measure again.
- [ ] Look at the overview, Autumn 2025, Spring 2022 (no awards) and an article with `{{Utaodo Collection results}}`: desktop and 375px, all five themes, Citizen 4 preview on and off, without JavaScript, keyboard only. Search for `ぐるたみん` and for `Glutamine`: both find the same rows.
- [ ] Check that Yuuki Aoi shows place 2 in Autumn 2024, and that ゆーき and key are not linked to Lis and Riseha.
- [ ] Move the gadget to the archive, remove its entry from `gadgets-definition.yaml`, and add a line to the README there.
- [ ] Run all checks at the same time: `pnpm tests`, `pnpm typecheck`, `pnpm build`. Commit: `feat(utaodo): publishing script, styles`

### Task 8: The user looks

- [ ] Give the user the local addresses of the overview, two seasons and one article, and `links.tsv` as a readable list with the doubtful ones first.
- [ ] Change what they want changed. Ask for the OK to publish, and which articles get the results first (at most five).

### Task 9: Live, only after the OK

- [ ] Merge to `main` as the user prefers. Dry run against live. Say what goes out.
- [ ] The user saves `Bucket:Utaodo results` (bots can't). Then `code`, `data`, `pages`. Check the number of rows in Bucket: 3,556 plus the awards.
- [ ] `redirects`: `Festival/Utattemita Collection`, its `2024/Fall`, `2024/Spring` and `2025/Spring` with their ranking pages (not the `data.json` pages), `Festival/Utacolle`, `Festival/Utakore`, `Utacolle`, `Utattemita Collection`. In `Festival`, only the link changes.
- [ ] `articles`: the template in the chosen articles. Look at each one.
- [ ] `menu`: `** Utaodo Collection|Utaodo Collection` at the end of the Events column of `MediaWiki:Sidebar`.
- [ ] Look at the live pages signed out, on desktop and phone.
- [ ] Update the memory notes `idea-parking` and `local-wiki-playground`, and the shared note of this group of sessions. List what is unused now (`{{FUCE}}`, `{{UtaColle/Table}}`, `{{UtaColle/Row}}`, the old `data.json` pages) and ask before removing anything.
