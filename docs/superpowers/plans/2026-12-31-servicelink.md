# ServiceLink Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `{{ServiceLink}}` replaces `{{L}}`, `{{Sl}}`, `{{LType2}}` and `{{LL}}`, which stay as redirects.

**Architecture:** `Module:ServiceLink/sites` holds the list of sites and nothing else. `Module:ServiceLink` reads the parameters into one table, then draws it in one of three styles; it also draws the site tables of the documentation. A small script adds `style` to the few pages that need it, and another publishes everything in steps.

**Tech Stack:** Lua (Scribunto), Jest with fengari (`dev-utils/lua-test/lua-harness.ts`), TypeScript run by Node, mwn.

**Spec:** `docs/superpowers/specs/2026-12-31-servicelink-design.md`

## Global Constraints

- `{{Ll}}` (mediawiki.org help links) is another template. Never touch it. On Windows `LL.wikitext` and `Ll.wikitext` are the same file name; only `LL.wikitext` and `Ll/doc.wikitext` exist in the repository.
- Parameters: `1` site, `2` id or address, `3` note (`booth`: store; `00`: name), `4` note for `booth` and `00`, second note for the others, `style` = `logo` (default), `icon`, `text`.
- Logos are 120px, icons 12px, the icon of the `text` style 16px. The globe is `World.png`.
- Addresses are those of today's `Module:ServiceLink`, unless the spec lists the case.
- Nothing is required when `ServiceLink.lua` loads, so that the tests can load it. Lua files use tabs, like `SNS.lua`.
- Edit summaries are neutral: what changed, nothing about people or opinions.
- Work on branch `feat/servicelink`. Live gets only reviewed work from `main`.

## Review Focus

Tests for these are in Task 2.

1. An address with `=` in it (`{{sl|smapa|http://smapa.shop-pro.jp/?pid=35472632||JP}}`): MediaWiki reads it as a named parameter. The link must work, with the note `JP`.
2. `booth` without a store, and `booth` with a store but no id: a working Booth address, never `www.booth.pm` or an empty item.
3. A note with `=` in it (`MAD=KAN's photo`): the link still shows; only the note is missing, and the page is in the tracking category.
4. An address with spaces, quotes or square brackets: encoded, so the link doesn't break off.
5. A whole link in the first parameter (`{{l|[http://… Shinseido]}}`, `{{sl|https://buzzg.booth.pm/items/1495327}}`): shown and linked.

---

### Task 1: The list of sites

**Files:**
- Create: `wiki/modules/ServiceLink/sites.lua`
- Test: `dev-utils/lua-test/servicelink.test.ts`

**Interfaces:**
- Produces: a table `{ kinds = { { key, header } }, sites = { Site } }`. `Site` = `{ key, name, kind, url, logo?, icon?, invert?, names? }`.
  - `url` has one `%s` for the id. `names` are other codes for the site, in lower case.
  - `logo` / `icon`: left out = `<key> logo.png` / `<key>.png`; a text = that file; `false` = there is no file.

- [ ] **Step 1: Write the failing tests**

```ts
const SITES = 'wiki/modules/ServiceLink/sites.lua';
const { sites, kinds } = loadLuaModule(SITES).json('M') as { sites: Site[]; kinds: { key: string }[] };
const site = (key: string) => sites.find((s) => s.key === key);

it('has the kinds in order', () => expect(kinds.map((k) => k.key)).toEqual(['shop', 'music', 'video']));
it('every code means one site', () => {
  const codes = sites.flatMap((s) => [s.key, ...(s.names ?? [])]);
  expect(new Set(codes).size).toBe(codes.length);
  codes.forEach((c) => expect(c).toBe(c.toLowerCase()));
});
it('every site has a name, a known kind and one place for the id', () => sites.forEach((s) => {
  expect(s.name).toBeTruthy();
  expect(kinds.map((k) => k.key)).toContain(s.kind);
  if (s.key !== '00') expect(s.url.match(/%s/g)).toHaveLength(1);
}));
it.each([
  ['amazon', 'shop', 'http://www.amazon.co.jp/dp/%s'],
  ['spotify', 'music', 'https://open.spotify.com/intl-ja/album/%s'],
  ['sixfonia', 'shop', 'https://shop.sixfonia.com/products/%s'],
  ['yt', 'video', 'https://www.youtube.com/watch?v=%s'],
  ['nn', 'video', 'https://www.nicovideo.jp/watch/%s'],
  ['bb', 'video', 'https://www.bilibili.com/video/%s'],
  ['pp', 'music', 'https://piapro.jp/t/%s'],
  ['sc', 'music', 'https://soundcloud.com/%s'],
  ['tm', 'music', 'http://tmbox.net/pl/%s'],
])('%s', (key, kind, url) => expect(site(key)).toMatchObject({ kind, url }));
it.each([['sp', 'spotify-track'], ['youtube', 'yt'], ['external', '00'], ['other', '00'], ['other shop', '00'], ['other shops', '00']])(
  '%s means %s', (code, key) => expect(site(key)?.names).toContain(code));
it.each(['nicochokuhan', '7net2', 'toranoana2', 'nn', 'bb', 'pp', 'sc', 'tm', '00'])(
  '%s has no logo', (key) => expect(site(key)?.logo).toBe(false));
it.each(['7net2', 'gamers2', 'toranoana2', 'sofmap', 'chrono store', 'voising-store', 'cielkocka', 'amatsuki', 'rakutenmusic', 'linemusic', 'awa-track', 'amiami', 'dwango'])(
  '%s has no icon', (key) => expect(site(key)?.icon).toBe(false));
```

- [ ] **Step 2: Run** `pnpm tests dev-utils/lua-test/servicelink.test.ts`. Expected: FAIL, the file is missing.
- [ ] **Step 3: Write `sites.lua`.** Carry over all entries of `services` in `wiki/modules/ServiceLink.lua` with name, address, `invert` and logo file (`gamers2`: `logo = false`). The commented-out `ireisu` stays out. `booth` has `url = 'https://%s.booth.pm'` and is handled by the module. Icons that aren't named after their code: `nn` `Nnd32.png`, `bb` `Bilibili2.png`, `pp` `Piapro.png`, `00` `World.png`. Kinds: streaming and download services (Amazon Music, AWA, YouTube Music, LINE MUSIC, Rakuten Music, iTunes, Spotify, mora, Ototoy, RecoChoku, Dwango, piapro, SoundCloud, TmBox) are `music`; `yt`, `nn`, `bb` and `00` are `video`, with the header "Videos and other links"; the rest are `shop`. Start the file with a comment that explains the fields, like `SNS/sites.lua`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(servicelink): list of sites`

### Task 2: The module

**Files:**
- Modify: `wiki/modules/ServiceLink.lua` (rewrite)
- Test: `dev-utils/lua-test/servicelink.test.ts`

**Interfaces:**
- Consumes: the table from Task 1.
- Produces:
  - `p._index(list)` → table from code (lower case) to site
  - `p._read(args, index)` → `nil` when there is nothing to show, else `{ site?, name, url?, note?, style, check }`
  - `p._draw(link)` → wikitext
  - `p.link(frame)`: reads `frame:getParent().args`, loads `Module:ServiceLink/sites` with `mw.loadData`, adds `[[Category:Service links to check]]` when `check` is true
  - `p.sites(frame)`: `{{#invoke:ServiceLink|sites|shop}}` gives a `wikitable` for one kind with the columns Code, Site, Address, Logo, Icon

- [ ] **Step 1: Write the failing tests**

```ts
const m = loadLuaModule('wiki/modules/ServiceLink.lua', 'M', { modules: { 'Module:ServiceLink/sites': SITES } });
/** [1, 2, 3, 4] as positional parameters, plus named ones. */
const draw = (args: string[], named: Record<string, string> = {}) => m.eval(
  `(function() local a = ${toLua(args)}; for k, v in pairs(${toLua(named)}) do a[k] = v end
    local l = M._read(a, M._index(require('Module:ServiceLink/sites'))); return l and M._draw(l) .. (l.check and ' CHECK' or '') or '' end)()`);

it.each([
  // logo
  [['spotify', 'X'], {}, '[[File:spotify logo.png|120px|link=https://open.spotify.com/intl-ja/album/X|Spotify]]'],
  [['Spotify ', ' X'], {}, '[[File:spotify logo.png|120px|link=https://open.spotify.com/intl-ja/album/X|Spotify]]'],
  [['amazon', 'X', 'Type A'], {}, '[[File:amazon logo.png|120px|link=http://www.amazon.co.jp/dp/X|class=skin-invert|Amazon (Type A)]]'],
  [['fasic', 'X', '', 'JP'], {}, '[[File:fasic logo.png|120px|link=http://shop.fasic.jp/?pid=X|Fasic (JP)]]'],
  [['fasic', 'X', 'CD', 'JP'], { style: 'big' }, '[[File:fasic logo.png|120px|link=http://shop.fasic.jp/?pid=X|Fasic (CD, JP)]]'],
  // icon
  [['spotify-track', 'X'], { style: 'icon' }, '[[File:spotify-track.png|12px|link=https://open.spotify.com/intl-ja/track/X|Spotify]]&nbsp;'],
  [['amiami', 'X'], { style: 'Icon' }, '[[File:World.png|12px|link=https://www.amiami.jp/top/detail/detail?gcode=X|amiami]]&nbsp;'],
  // text, and sites without a logo
  [['yt', 'X', 'Official'], { style: 'text' }, '[[File:yt.png|16px|link=https://www.youtube.com/watch?v=X|YouTube]] [https://www.youtube.com/watch?v=X YouTube] <small>(Official)</small> '],
  [['nn', 'sm1'], {}, '[[File:Nnd32.png|16px|link=https://www.nicovideo.jp/watch/sm1|Niconico]] [https://www.nicovideo.jp/watch/sm1 Niconico] '],
  // any address
  [['00', 'http://a.jp/x', 'Shop A', 'CD'], {}, '[[File:World.png|16px|link=http://a.jp/x|Shop A]] [http://a.jp/x Shop A] <small>(CD)</small> '],
  [['other shop', 'http://www.a.jp/x'], {}, '[[File:World.png|16px|link=http://www.a.jp/x|a.jp]] [http://www.a.jp/x a.jp] '],
  [['VoxWave', 'http://a.fr/x', 'CD'], { style: 'icon' }, '[[File:World.png|12px|link=http://a.fr/x|VoxWave (CD)]]&nbsp;'],
  [['Amazon', 'http://www.amazon.de/dp/X'], {}, '[[File:amazon logo.png|120px|link=http://www.amazon.de/dp/X|class=skin-invert|Amazon]]'],
  [['comiczin', '123'], {}, '[[File:World.png|16px|link=|comiczin]] comiczin  CHECK'],
  // booth
  [['booth', '1', 'relu', 'DL'], {}, "[[File:booth logo.png|120px|link=https://relu.booth.pm/items/1|relu's Booth (DL)]]"],
  [['booth', '1'], {}, '[[File:booth logo.png|120px|link=https://booth.pm/en/items/1|Booth]]'],
  [['booth', '', 'relu', 'JP'], { style: 'icon' }, "[[File:booth.png|12px|link=https://relu.booth.pm|relu's Booth (JP)]]&nbsp;"],
  [['BOOTH', 'https://booth.pm/ja/items/1', '', 'JP'], {}, '[[File:booth logo.png|120px|link=https://booth.pm/ja/items/1|Booth (JP)]]'],
  // = in the values: MediaWiki gives these as named parameters
  [['smapa', '', 'JP'], { 'http://smapa.jp/?pid': '35' }, '[[File:World.png|16px|link=http://smapa.jp/?pid=35|smapa]] [http://smapa.jp/?pid=35 smapa] <small>(JP)</small> '],
  [['other', 'Shop A', 'CD'], { 'http://a.jp/?id': '3' }, '[[File:World.png|16px|link=http://a.jp/?id=3|Shop A]] [http://a.jp/?id=3 Shop A] <small>(CD)</small> '],
  [['amazon', 'X'], { 'gift: MAD': 'KAN' }, '[[File:amazon logo.png|120px|link=http://www.amazon.co.jp/dp/X|class=skin-invert|Amazon]] CHECK'],
  // characters that end a link
  [['00', 'http://a.jp/x y[1]"', 'A'], {}, '[[File:World.png|16px|link=http://a.jp/x%20y%5B1%5D%22|A]] [http://a.jp/x%20y%5B1%5D%22 A] '],
  // everything in the first parameter
  [['https://buzzg.booth.pm/items/1'], {}, '[[File:World.png|16px|link=https://buzzg.booth.pm/items/1|buzzg.booth.pm]] [https://buzzg.booth.pm/items/1 buzzg.booth.pm] '],
  [['[http://a.jp Shinseido]'], {}, '[http://a.jp Shinseido]'],
  // nothing to show
  [['itunes', ''], {}, ''], [['google', ''], {}, ''], [[''], {}, ''],
])('%j %j', (args, named, expected) => expect(draw(args, named)).toBe(expected));

it('draws a table of one kind', () => {
  const table = m.eval("M.sites({ args = { 'video' } })");
  expect(table).toContain('<code>nn</code>');
  expect(table).toContain('<code>yt</code>, <code>youtube</code>');
  expect(table).not.toContain('<code>amazon</code>');
});
```

- [ ] **Step 2: Run the tests.** Expected: FAIL, `_read` is missing.
- [ ] **Step 3: Rewrite `ServiceLink.lua`** with the functions above. When the name of a named parameter starts with `http://`, `https://` or `//`, the address is `name=value`, and the numbered parameters after the site have moved up by one: `2` is then read as `3`, and `3` as `4`. Any other named parameter except `style` sets `check`. Two notes are joined with `, `.
- [ ] **Step 4: Run** `pnpm tests dev-utils/lua-test`. Expected: PASS, also for the album tests.
- [ ] **Step 5: Commit** `feat(servicelink): logo, icon and text links in one module`

### Task 3: Template, redirects and documentation

**Files:**
- Create: `wiki/templates/ServiceLink.wikitext`, `wiki/templates/ServiceLink/doc.wikitext`, `wiki/categories/Service links to check.wikitext`, `wiki/modules/ServiceLink/sites/doc.wikitext`
- Modify: `wiki/modules/ServiceLink/doc.wikitext`, `wiki/modules/SNS/doc.wikitext`, `wiki/templates/External/doc.wikitext`, `wiki/templates/SongBox/doc.wikitext`, `wiki/templates/Archive/SongPage/Preload.wikitext`, `wiki/templates/Album/doc.wikitext`, `wiki/templates/Album/preload.wikitext`, `wiki/templates/UtaiteUnit/preload.wikitext`
- Replace with a redirect: `wiki/templates/{L,Sl,LL,LType2}.wikitext`, `wiki/templates/{L,Sl,LType2}/doc.wikitext`

**Interfaces:**
- Consumes: `link` and `sites` from Task 2.

- [ ] **Step 1: Template:** `<includeonly>{{#invoke:ServiceLink|link}}</includeonly><noinclude>{{documentation}}</noinclude>`
- [ ] **Step 2: Documentation of the template:** the two tables of the spec (parameters, styles) with a live example for each style; one table per kind through `{{#invoke:ServiceLink|sites|…}}`; the line that `{{l}}`, `{{sl}}`, `{{LType2}}` and `{{LL}}` are short names for it, and that `{{Ll}}` is something else; a pointer to `{{SNS}}` for a person's accounts; `templatedata` for `1` to `4` and `style`, with `logo`, `icon` and `text` as suggested values.
- [ ] **Step 3: Module documentation:** how to add a site (the fields, and which two files to upload). The hand-written table of sites goes. `SNS/doc` gets one line pointing to `Module:ServiceLink` for products, albums and videos.
- [ ] **Step 4: Redirects:** `#REDIRECT [[Template:ServiceLink]]`, and `#REDIRECT [[Template:ServiceLink/doc]]` for the documentation pages.
- [ ] **Step 5: Examples and preloads:** `LType2` becomes `ServiceLink`; `{{LL|nn|1}}` becomes `{{ServiceLink|nn|1|style=text}}`. `External/doc` gets a first line saying that `{{ServiceLink}}` replaces it.
- [ ] **Step 6: Category page:** what puts a page there (an unknown site without an address, or a value with `=` in it), how to fix it, `__HIDDENCAT__`.
- [ ] **Step 7: Check** `grep -rn "LType2" wiki/templates wiki/modules`. Expected: only the redirects, and sentences that name the old templates.
- [ ] **Step 8: Commit** `feat(servicelink): template, documentation and redirects`

### Task 4: Page edits and publishing

**Files:**
- Create: `dev-utils/servicelink/style.ts`, `dev-sync/deploy-servicelink.ts`
- Test: `dev-utils/servicelink/style.test.ts`

**Interfaces:**
- Produces: `addStyle(text: string, templates: string[], style: 'icon' | 'text'): string`. Adds `|style=…` before the closing braces of calls of these templates that aren't inside `{{Album}}` or `{{AlbumType2}}`, have no `style` yet, and aren't in a comment or `<nowiki>`. The first letter of a template name may be either case, the rest is exact: `LL` never matches `Ll`.
- Produces: `deploy-servicelink.ts --env= --step=code|styles|redirects|docs [--write] [--force]`, with the same dry run, "edited on the wiki" stop and messages as `dev-sync/deploy-utaite-infobox.ts`, and `BASE = '723b0a3'`.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([
  ['# "A" {{yt|x}}{{sl|spotify-track|y}} (z)', '# "A" {{yt|x}}{{sl|spotify-track|y|style=icon}} (z)'],
  ['{{Album|shops = {{sl|amazon|y}}}}{{Sl|itunes|1}}', '{{Album|shops = {{sl|amazon|y}}}}{{Sl|itunes|1|style=icon}}'],
  ['{{Playlist|content = {{sl|itunes|1}}}}', '{{Playlist|content = {{sl|itunes|1|style=icon}}}}'],
  ['{{sl|itunes|1|style=icon}}', '{{sl|itunes|1|style=icon}}'],
  ['<!-- {{sl|itunes|1}} --><nowiki>{{sl|itunes|1}}</nowiki>', '<!-- {{sl|itunes|1}} --><nowiki>{{sl|itunes|1}}</nowiki>'],
])('%s', (text, expected) => expect(addStyle(text, ['L', 'Sl'], 'icon')).toBe(expected));
it('LL is not Ll', () => expect(addStyle('{{LL|yt|1}}{{Ll|Help:A}}', ['LL'], 'text')).toBe('{{LL|yt|1|style=text}}{{Ll|Help:A}}'));
```

- [ ] **Step 2: Run** `pnpm tests dev-utils/servicelink`. Expected: FAIL.
- [ ] **Step 3: Write `style.ts`,** then run the tests. Expected: PASS.
- [ ] **Step 4: Write `deploy-servicelink.ts`.** Steps, in the order they go out:
  - `code`: `Module:ServiceLink/sites`, `Module:ServiceLink`, `Template:ServiceLink/doc`, `Template:ServiceLink`, `Category:Service links to check`
  - `styles`: reads each page from the wiki, runs `addStyle` and prints every changed line. Icon: `Category:XYZ`, `Cristina Vee`, `DAYBREAK FRONTLINE/Male Utaite`, `Gazelle`, `Hanatan/Songs`, `Meramipop`, `Meramipop/Songs`, `ꜱᴜᴄʜ`, `Yuuki Aoi`. Text: `Category:Hexenring`, `Amatsuki/Songs/Original/Heartful Edge`.
  - `redirects`: the four templates and three documentation pages
  - `docs`: the other files of Task 3
- [ ] **Step 5: Dry run on live:** `node dev-sync/deploy-servicelink.ts --env=.env --step=styles`. Expected: 11 pages; 135 icon links and 2 text links change, and nothing else.
- [ ] **Step 6: Commit** `feat(servicelink): publishing steps`

### Task 5: Compare every link, on the local wiki

**Files:**
- Create: `dev-utils/servicelink/compare-cli.ts`

**Interfaces:**
- Consumes: the published `code` step on the local wiki.
- Produces: `node dev-utils/servicelink/compare-cli.ts`, read-only on live. It takes every call of the four templates from the live pages, renders the old call with the API of the live wiki and the same call as `{{ServiceLink}}` on the local wiki (`action=parse` by POST, 200 calls each, four requests at a time) and writes the differences in address to `.scratch/servicelink/differences.txt`, grouped by reason. It finishes in about a minute.

Run this before the `code` step goes live: afterwards live no longer has the old module.

- [ ] **Step 1:** Ask before starting Ubuntu if it is stopped. Publish `code` to the local wiki: `WIKI_API_URL=http://utaite.localhost/w/api.php node dev-sync/deploy-servicelink.ts --env=.env.local --step=code --write` (the variable is needed when `.env.local` has another host).
- [ ] **Step 2: Write the tool and run it.** Expected reasons, and no others: unknown site, capitals, no id, address with `=`, `booth` without store or id, and for `L` and `Sl` also the Spotify, Sixfonia and THREE! addresses. Any other difference is a bug: fix it in Task 2 with a test.
- [ ] **Step 3:** Publish `redirects` and `docs` to the local wiki. Look at these, on desktop and phone, in light and dark, with the Citizen 4 preview on and off: an album card that had icons (`Nodoame`), one that had logos (`Hyadain`), a page that mixes them (`Araki/Discography`), `Hanatan/Songs` with `style=icon`, `Category:Hexenring` and Heartful Edge with `style=text`, and `Template:ServiceLink`. Import the pages that aren't on the local wiki first.
- [ ] **Step 4: Run** `pnpm tests` and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(servicelink): compare old and new links`

### Task 6: Publish

- [ ] **Step 1:** Review the branch, merge it into `main`, and tell the user what goes out.
- [ ] **Step 2: `--step=code --write`.** Check `Hyadain`: same logos as before. Check that `Anima` now shows its Surugaya link.
- [ ] **Step 3: `--step=styles --write`.** Check `Hanatan/Songs`: looks the same.
- [ ] **Step 4: `--step=redirects --write`,** then `--step=docs --write`. Check `Nodoame` (logos), `Hanatan/Songs` (still icons), `Category:Hexenring` (icon and name) and `Template:Ll/doc` (unchanged).
- [ ] **Step 5:** When the job queue has worked through the pages, look at `Category:Service links to check` and report its size.
- [ ] **Step 6:** Tell the user that nothing uses `Template:External` any more, so they can delete it, and note the result in the spec.

If something is wrong after step 4, save the old text of the four templates again (`git show 723b0a3:wiki/templates/Sl.wikitext`): the pages go back to what they were.
