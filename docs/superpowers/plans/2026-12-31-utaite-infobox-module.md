# Utaite Infobox Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. If neither is installed, follow the tasks in order. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the whole `{{Utaite}}` infobox into Lua, with any number of accounts per site, and no article edits needed.

**Architecture:** `Module:SNS/sites` is the list of sites (data only). `Module:SNS` reads, cleans, sorts and draws accounts. `Module:Utaite` builds everything else and hands the values to PortableInfobox through a child frame. Pure helpers are tested with Jest; the result is compared with today's template on all 608 articles before anything is published.

**Tech Stack:** Scribunto Lua 5.1, PortableInfobox 0.8, Bucket 2.1.1, WikiSEO, Jest with fengari, a PHP maintenance script on the local wiki, mwn.

**Spec:** `docs/superpowers/specs/2026-12-31-utaite-infobox-module-design.md` (sections are cited as "spec 5.2")

## Global Constraints

- No article needs an edit to keep working. An account that shows today must still show. The box must look the same.
- Stay with PortableInfobox: `theme="utaite-infobox"`, colors from `uaca` and `utca`.
- Values go to PortableInfobox through `args` and `<data source>`, never pasted into the markup.
- `Template:TmBox` and `Template:Tmbox` are different templates. The icon is `TmBox`; the repo file is `wiki/templates/TmBox icon.wikitext`.
- Categories, SEO and Bucket in the main namespace only.
- Fields that aren't accounts or samples keep their exact spelling.
- Nothing is saved on the live wiki before Task 11, and Task 11 needs the user's OK. Never touch `Module:SpeciallyCursed/*` or the ManageWiki backup.
- **Work in a git worktree** on branch `feat/utaite-infobox`: other sessions use this folder, so never switch its branch. Stage files by path.
- No `require` at the top level of a module (test harness). Lua 5.1 only.
- Run slow, independent checks at the same time. End commit messages with the attribution line.

## Review Focus

1. An article with no accounts, or only empty fields: no SNS heading, no error (Task 4).
2. A `<ref>`, a link or an HTML comment inside a note or an account: never reaches a hover text, URL or Bucket as junk (Task 3).
3. URLs as people really paste them: `http`, `www.`, `m.`, `twitter.com` for X, `?si=...` at the end (Task 3).
4. Previewing a new page, and using the template on a user or template page: no error, no categories (Tasks 4 and 7).
5. Very long numbers such as `x99999999999999999999` and its neighbor: two accounts, in the right order (Task 2).

## Files

| File | Job |
|---|---|
| `wiki/modules/SNS/sites.lua` (new) | `Module:SNS/sites` |
| `wiki/modules/SNS.lua` (new) | `Module:SNS` |
| `wiki/modules/Utaite.lua` (new) | `Module:Utaite` |
| `wiki/buckets/Social accounts.json` (new) | Bucket fields |
| `wiki/templates/Utaite.wikitext` (change) | One `#invoke`, plus documentation |
| `wiki/templates/{Litlink,Ameba,TuneCore,Apple Music,Chzzk,Piapro}.wikitext` and `/doc` (new) | New icons |
| `wiki/templates/{Tiktok,Line,Nicovideo,BBSpace,Twitcast,Spotify,Marshmallow,Fanbox}.wikitext`, `Pixiv/2.wikitext` (change) | Deleted look; Twitcast shows its note |
| `wiki/templates/SNS users.wikitext` and `/doc` (new) | Who is on a site |
| `src/mediawiki/Common.ts` (change) | Google data reads the new attribute |
| `dev-utils/lua-test/lua-harness.ts` (change) | `require` and JSON output |
| `dev-utils/lua-test/{sns,utaite}.test.ts` (new) | Unit tests |
| `dev-utils/utaite-parity/{render.php,parity.ts,parity.test.ts,cli.ts}` (new) | Old against new |
| `dev-sync/deploy-utaite-infobox.ts` (new) | Publishing |

---

### Task 1: Test harness and the site list

**Files:** modify `dev-utils/lua-test/lua-harness.ts`; create `wiki/modules/SNS/sites.lua`, `dev-utils/lua-test/sns.test.ts`

**Interfaces, produces:**
- `loadLuaModule(path, globalName?, { modules?: Record<string, string> })`: `modules` maps a wiki title to a file, for `require` and `mw.loadData` in tests.
- `LuaModule.json(expr: string): unknown`: a Lua value as JSON. Tables with keys 1..n become arrays.
- The stub also gets `mw.addWarning` (collected in `_WARNINGS`), `mw.text.split`, `mw.text.killMarkers` and `mw.text.decode`.
- `Module:SNS/sites` returns `{ groups = {...}, sites = {...} }`. The order of `sites` is the order of the icons. One site:

```lua
{ key = 'twitter', name = 'Twitter', group = 'sns', fields = { 'Twitter', 'x' },
  template = 'Twitter', url = 'https://x.com/%s',
  hosts = { ['x.com'] = '^/([%w_]+)', ['twitter.com'] = '^/([%w_]+)' }, id = '^[%w_]+$' }
```

| Option | Meaning |
|---|---|
| `group` | `sns`, `mylist` or `community` (the three headings of today) |
| `fields` | Accepted names. The first is the old name; it is used for `data-source` |
| `noteFields` | Names that only exist with `info`: `{ 'YT' }` for YouTube user (`YTinfo`, `YT2info`) |
| `args` | Fixed template parameters: `{ [3] = 'username' }`, `{ size = '16px' }` |
| `deletedArg` | Default `deleted`; `4` with value `true` for `YtC`. False when the site is closed |
| `prefix` | `@` for a YouTube handle |
| `code` | The ID is only a code (hover rule, spec 5.4) |
| `case` | Upper and lower case differ: YouTube channel, Spotify, LINE |
| `keepAt`, `firstWord`, `closed` | LINE QR; YouTube channel; nicommu, Voiceblog, TmBox |

- [ ] **Step 1:** Create the worktree and branch and run `pnpm install --offline` in it. Move the spec and this plan into it (they aren't committed on `main` yet, and leftover copies would block the merge), and commit both: `docs(utaite): design and plan for the infobox module`.
- [ ] **Step 2: Write the failing tests** in `sns.test.ts`:

```ts
const { sites } = m.json('M') as { sites: Site[] };
it('has the approved order', () => expect(sites.map((s) => s.key)).toEqual([
  'youtube-channel', 'youtube-user', 'youtube-handle', 'niconico', 'bilibili',
  'twitter', 'instagram', 'tiktok', 'line', 'line-page', 'line-qr', 'threads', 'weibo', 'bluesky', 'ameba', 'pixiv',
  'twitcast', 'twitch', 'chzzk', 'spotify', 'soundcloud', 'nana', 'applemusic', 'tunecore', 'piapro',
  'booth', 'marshmallow', 'fanbox', 'litlink', 'other', 'voiceblog', 'tmbox',
  'mylist', 'nicommu', 'niconico-channel']));
it('no field name means two things', () => {
  const all = sites.flatMap((s) => s.fields.map((f) => f.toLowerCase()));
  const read = all.flatMap((f) => ['', 'i', 'd', 'info', 'deleted'].map((e) => f + e));
  expect(new Set(read).size).toBe(read.length);
});
it('has every name of spec 5.2', () => { /* one expect per row of the table in spec 5.2 */ });
it('no name ends in a digit', () => sites.flatMap((s) => s.fields).forEach((f) => expect(f).not.toMatch(/\d$/)));
```

- [ ] **Step 3:** Run `pnpm exec jest dev-utils/lua-test/sns.test.ts`. Expected: FAIL, file not found.
- [ ] **Step 4:** Extend the harness, then write the site list from spec 5.2 and 5.3 and the links in the existing icon templates. Templates of the new sites: `Litlink`, `Ameba`, `TuneCore`, `Apple Music`, `Chzzk`, `Piapro`, `Pixiv/2`, `Fanbox`. URLs of the new sites: `https://lit.link/%s`, `https://ameblo.jp/%s`, `https://www.tunecore.co.jp/artists/%s`, `https://music.apple.com/jp/artist/%s`, `https://chzzk.naver.com/%s`, `https://piapro.jp/%s`, `https://www.pixiv.net/users/%s`, `https://%s.fanbox.cc`.
- [ ] **Step 5:** Run the same test and `dev-utils/lua-test/harness.test.ts`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(sns): one list of social sites, and require in the Lua test harness`.

### Task 2: Reading field names

**Files:** create `wiki/modules/SNS.lua`; test `sns.test.ts`

**Interfaces, produces:**
- `p._index(sites) -> index`
- `p._parseField(name, index) -> { site = key, number = '' | digits, part = 'account' | 'info' | 'deleted' } | nil`. `number` stays text, so long numbers aren't rounded.
- `p._numberLess(a, b) -> boolean`: `''` first, then by length, then by text.

- [ ] **Step 1: Write the failing tests:**

```ts
it.each([
  ['x', 'twitter', '', 'account'], ['X2', 'twitter', '2', 'account'], ['x0', 'twitter', '0', 'account'],
  ['xi', 'twitter', '', 'info'], ['x1i', 'twitter', '1', 'info'], ['x2d', 'twitter', '2', 'deleted'],
  ['Twitter6767info', 'twitter', '6767', 'info'], ['yth2i', 'youtube-handle', '2', 'info'],
  ['YTHinfo', 'youtube-handle', '', 'info'], ['YThandle2info', 'youtube-handle', '2', 'info'],
  ['YTinfo', 'youtube-user', '', 'info'], ['YT2info', 'youtube-user', '2', 'info'],
  ['YTchannel2deleted', 'youtube-channel', '2', 'deleted'], ['LineQRpage', 'line-qr', '', 'account'],
  ['Twitcasting', 'twitcast', '', 'account'], ['mylist1info', 'mylist', '1', 'info'],
  ['NNDchannel', 'niconico-channel', '', 'account'], ['othersns5', 'other', '5', 'account'],
])('%s', (name, site, number, part) => expect(parse(name)).toEqual({ site, number, part }));
it.each(['x002', 'x01i', 'Twitter 3', 'YTHinfo2', 'YThandledeleted2', 'NNDuserpag e', 'yt', 'yt2', 'yti', 'tc', 'image', '1'])(
  'rejects %s', (name) => expect(parse(name)).toBeNull());
it('sorts long numbers', () => expect(sorted(['99999999999999999999', '10', '', '99999999999999999998', '2', '0']))
  .toEqual(['', '0', '2', '10', '99999999999999999998', '99999999999999999999']));
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement. Lower the name, take off the ending (longest first), then the number, then look up what is left. `number` must match `^0$` or `^[1-9]%d*$`.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(sns): read account fields with short names, numbers and i / d`.

### Task 3: Cleaning values

**Files:** modify `SNS.lua`; test `sns.test.ts`

**Interfaces, produces:**
- `p._plain(text) -> string`: no strip markers, comments, references, tags or link brackets; spaces collapsed.
- `p._clean(siteKey, raw, index) -> { site, id, note?, url?, problem? } | nil`. `problem` is `'strange'` or `'othersite'`; with `'othersite'` there is no `id`. `site` can differ from `siteKey` (YouTube kinds, plain `othersns` URLs).
- `p._isDeleted(raw) -> boolean, unclear: boolean`

- [ ] **Step 1: Write the failing tests:**

```ts
it.each([
  ['twitter', ' @xouzli ', 'twitter', 'xouzli'],
  ['twitter', 'https://twitter.com/foo_1?s=20', 'twitter', 'foo_1'],
  ['twitter', 'http://www.x.com/foo_1/', 'twitter', 'foo_1'],
  ['twitcast', 'boost_solt/', 'twitcast', 'boost_solt'],
  ['marshmallow', 'https://marshmallow-qa.com/robo_frostor', 'marshmallow', 'robo_frostor'],
  ['line-qr', '@soraru', 'line-qr', '@soraru'], ['line-qr', '%40xin3297h', 'line-qr', '%40xin3297h'],
  ['youtube-channel', '@koolizm_', 'youtube-handle', 'koolizm_'],
  ['youtube-user', '@UTOCHAMA', 'youtube-handle', 'UTOCHAMA'],
  ['youtube-handle', 'https://m.youtube.com/channel/UCODkGvSCCPw19ibnqP1qn4w', 'youtube-channel', 'UCODkGvSCCPw19ibnqP1qn4w'],
  ['youtube-channel', 'https://www.youtube.com/@name?si=abc', 'youtube-handle', 'name'],
  ['niconico', '15383688/video', 'niconico', '15383688'],
  ['applemusic', 'https://itunes.apple.com/jp/artist/jyakusansei/1606646915', 'applemusic', '1606646915'],
  ['ameba', 'http://ameblo.jp/dasog/', 'ameba', 'dasog'], ['litlink', 'https://lit.link/en/ssry', 'litlink', 'ssry'],
  ['other', 'https://lit.link/chomaiyo', 'litlink', 'chomaiyo'],
])('%s: %s', (site, raw, toSite, id) => expect(clean(site, raw)).toMatchObject({ site: toSite, id }));
it('takes the note from a channel ID with text after it', () =>
  expect(clean('youtube-channel', 'UCP4QyPybi43ui0C99SxpR_w izu channel')).toMatchObject({ id: 'UCP4QyPybi43ui0C99SxpR_w', note: 'izu channel' }));
it('leaves out a URL of another site', () =>
  expect(clean('instagram', 'https://x.com/foo')).toEqual({ site: 'instagram', problem: 'othersite' }));
it('keeps a strange ID', () => expect(clean('twitter', 'foo bar')).toMatchObject({ id: 'foo bar', problem: 'strange' }));
it('keeps hand-made othersns as it is', () => {
  const raw = '[[File:Litlink.png|link=https://lit.link/a]]';
  expect(clean('other', raw)).toEqual({ site: 'other', id: raw });
});
it('gives an unknown othersns URL a link', () =>
  expect(clean('other', 'https://glumusic.net/a')).toEqual({ site: 'other', id: 'https://glumusic.net/a', url: 'https://glumusic.net/a' }));
it.each([['with [[ZERO]]', 'with ZERO'], ['[[a|b]] c', 'b c'], ['with [http://hx3.example Hx3 Project]', 'with Hx3 Project'],
  ['main<ref name="a">x</ref>', 'main'], ["main\x7f'\"`UNIQ--ref-00000002-QINU`\"'\x7f", 'main'], ['a<!-- b --> c', 'a c'], ['朱色[syuiro]', '朱色[syuiro]'],
])('plain: %s', (raw, out) => expect(plain(raw)).toBe(out));
it.each([['true', true, false], ['Yes', true, false], ['1', true, false], ['false', false, false], ['no', false, false],
  ['0', false, false], ['', false, false], ['2019', false, true]])('deleted: %s', (raw, yes, unclear) => expect(deleted(raw)).toEqual([yes, unclear]));
it('empty is nothing', () => expect(clean('twitter', '  ')).toBeNull());
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement. URL steps: drop the scheme, `www.` and `m.`; look the host up in `hosts` of all sites; `%s.booth.pm` and `%s.fanbox.cc` need a pattern for the subdomain. Cut `?` and `#` before matching the path.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(sns): clean accounts, pasted URLs and notes`.

### Task 4: Sorting, duplicates and warnings

**Files:** modify `SNS.lua`; test `sns.test.ts`

**Interfaces, produces:**
- `p._collect(args, list) -> { accounts, warnings, unknown, check, rest }`. `args` is a plain table, `list` the site list. `rest` holds the names that aren't account fields, for the caller to judge. `unknown` and `check` are booleans for the two categories.
- One account: `{ site, name, group, field, number, id, key, note, deleted, closed, url, hover }`. `field` names the field the account was written in: the old name plus number (`Twitter2`), or the name as written if that is taken (`Twitter` and `x` both filled in). It is unique, because it is the `<data source>`. `key` is the ID for comparing, `url` is nil when deleted or closed.
- YouTube accounts sort by the field they were written in, even if the value turns out to be another kind, as today. A plain `othersns` URL sorts with the site it belongs to.
- `p._repeated(wikitext, templateNames) -> string[]`: fields written twice with a value at the top level of the call.
- `p.warn(messages)`: sends each to `mw.addWarning`.

- [ ] **Step 1: Write the failing tests:**

```ts
it('sorts by site, then number', () => expect(fields({ x10: 'd', ig: 'z', x2: 'c', x: 'a', x0: 'b', yth: 'y' }))
  .toEqual(['YThandle', 'Twitter', 'Twitter0', 'Twitter2', 'Twitter10', 'Instagram']));
it('x and x1 are two accounts with their own notes', () =>
  expect(collect({ x: 'a', xi: 'main', x1: 'b', x1i: 'staff' }).accounts.map((a) => [a.id, a.note])).toEqual([['a', 'main'], ['b', 'staff']]));
it('Twitter and x both show, Twitter first', () => expect(ids({ x: 'b', Twitter: 'a' })).toEqual(['a', 'b']));
it('the same account shows once, with the note that is there', () => {
  const r = collect({ Twitter: 'ehscse', Twitter2: 'EHSCSE', Twitter2info: 'sub' });
  expect(r.accounts).toHaveLength(1);
  expect(r.accounts[0]).toMatchObject({ field: 'Twitter', note: 'sub' });
  expect(r.check).toBe(true);
});
it('channel IDs keep their case', () => expect(ids({ ytc: 'UCaaaaaaaaaaaaaaaaaaaaaa', ytc2: 'UCaaaaaaaaaaaaaaaaaaaaaA' })).toHaveLength(2));
it('nothing filled in', () => expect(collect({ x: '', x2i: '' })).toMatchObject({ accounts: [], warnings: [], unknown: false, check: false }));
it('a note without an account', () => expect(collect({ NNDuserpage: '1', NNDuserpage1info: 'a' })).toMatchObject({ unknown: true }));
it('deleted has no link', () => {
  const [a] = collect({ x: 'a', xd: 'yes' }).accounts;
  expect(a.deleted).toBe(true);
  expect(a.url).toBeUndefined();
});
it('closed sites have no link', () => expect(collect({ nicommu1: 'co1' }).accounts[0].url).toBeUndefined());
it('every account has its own field', () => {
  expect(fields({ x: 'b', Twitter: 'a' })).toEqual(['Twitter', 'x']);
  expect(fields({ ytc: '@a', yth: 'b' })).toEqual(['YTchannel', 'YThandle']);
});
it('a plain othersns URL sorts with its site', () =>
  expect(ids({ othersns: 'https://x.com/z', ig: 'b', x: 'a' })).toEqual(['a', 'z', 'b']));
it('hands back the other fields', () => expect(collect({ x: 'a', image: 'b', x002: 'c' }).rest.sort()).toEqual(['image', 'x002']));
it.each([[{ x: 'a' }, '@a'], [{ x: 'a', xi: 'main' }, '@a, main'], [{ nnd: '12', nndi: 'main' }, 'main'], [{ nnd: '12' }, '12'],
  [{ x: 'a', xd: '1', xi: 'old' }, 'old']])('hover %#', (args, hover) => expect(collect(args).accounts[0].hover).toBe(hover));
it('finds a field written twice', () => expect(repeated(
  '{{Uptodate|x=1|x=2}}{{Utaite\n|x=a<!-- |ig=q -->\n|note={{T|x=5}} [[a|x=6]]\n| x = b\n|ig=\n|ig=c\n}}{{Other|x=7|x=8}}', ['Utaite'])).toEqual(['x']));
it('no call, no result', () => expect(repeated('text', ['Utaite'])).toEqual([]));
```

`hover` is `@` and the ID for named accounts; sites with `code` show the note, or the ID without one. For deleted accounts `hover` is only the note, because the icon templates add `Deleted: name` themselves.

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement. `_repeated` walks the text once, skipping comments and `<nowiki>`, and counts `{{`, `[[` depth.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(sns): sort accounts, show each once and collect warnings`.

### Task 5: Icons

**Files:** the icon templates in the file table; modify `SNS.lua`

**Interfaces, produces:** `p.icon(frame, account) -> wikitext`, `p.box(accounts, group, draw) -> values, markup` where `draw(account)` returns the icon. `markup` is one `<group>` with its heading and one `<data source="FIELD"/>` per account, or `''` for none. `values[FIELD]` is `<center>ICON</center>`.

- [ ] **Step 1: Write the failing test** with `draw = function(a) return a.id end`:

```ts
expect(box({ x: 'a', x2: 'b' }, 'sns')).toEqual([{ Twitter: '<center>a</center>', Twitter2: '<center>b</center>' },
  '<group collapse="open" row-items="7"><header>SNS</header><data source="Twitter"/><data source="Twitter2"/></group>']);
expect(box({}, 'sns')).toEqual([{}, '']);
```

Headings and folding come from `groups`: `SNS` open, `NND Mylist` open, `NND Community & Channel` closed.

- [ ] **Step 2:** Run it, expected FAIL. Implement `box` and `icon` (`frame:expandTemplate` with the ID, the hover, `args` and the deleted parameter). A plain unknown URL is a `fa-solid fa-globe` icon with the link. Run it, expected PASS.
- [ ] **Step 3:** Create the six new templates like `Template:Bento`: parameters `1`, `2`, `size`, `deleted`, category `SNS Template`, and a `/doc` with TemplateData. Files: `Litlink.png`, `Ameba-icon.png`, `Tunecore.png`, `Applemusic.svg`, `Chzzk.png`, `Piapro.png`.
- [ ] **Step 4:** Give the templates in the file table a `deleted` parameter: no link, `dead-icon-link` class, title `Deleted: {{{1}}}, {{{2}}}`, as `{{Twitter}}` has. `{{Twitcast}}` also shows parameter 2 as its title. Without `deleted`, their output must not change except for that title.
- [ ] **Step 5:** Save the templates on the **local** wiki. For each, compare `action=parse` of `{{T|abc|note}}` before and after (same, except Twitcast's title), then check `{{T|abc|note|deleted=1}}` has no `href`.
- [ ] **Step 6:** Commit: `feat(sns): icons for six more sites, and a deleted look for every site`.

### Task 6: Everything else, as testable pieces

**Files:** create `wiki/modules/Utaite.lua`, `dev-utils/lua-test/utaite.test.ts`

**Interfaces, produces** (`today` is `{ year, month, day }` in JST, `page` the page name):
- `p._gender(raw) -> string`, `p._caption(args, page) -> string`, `p._birth(args, today, cite) -> string`
- `p._seo(args, page) -> table`, `p._categories(args, today, sns, repeated) -> string[]` (names without `Category:`)
- `p._schema(args, accounts, page) -> html`, `p._rows(args, accounts, page) -> { utaite = row, accounts = row[] }`
- `p._known(name) -> boolean`: all other fields of today's template, plus `site`, `cat`, `age`, `name`, `sign-invert`

- [ ] **Step 1: Write the failing tests:**

```ts
expect(gender('Male<ref>a</ref>')).toBe('Male');
expect(caption({ imagesong: '[[A]]', songfeat: '[[B]]', gender: 'Male' }, 'Ado')).toBe('Ado&nbsp;as seen in his [[B]] cover of [[A]]');
expect(caption({ imagedescr: 'at home', imagesong: 'x', officialillustrator: 'C' }, 'Ado')).toBe('Ado&nbsp;at home, illust. by C');
expect(caption({ pagename: 'P', imagegroup: 'G', otherillustrator: 'D' }, 'Ado')).toBe('P&nbsp;as seen in G');
const today = { year: 2026, month: 12, day: 31 };
expect(birth({ birthmonth: '04', birthday: '5', birthyear: '2000', birthref: 'R' }, today, 'CITE')).toBe('April&nbsp;5, 2000&nbsp;(age 26)R');
expect(birth({ birthmonth: '12', birthday: '31' }, today, 'CITE')).toBe('December&nbsp;31CITE');
expect(birth({ birthyear: '2000' }, today, 'CITE')).toBe('');
// a normal utaite whose birthday is today
expect(categories({ gender: 'Male', birthmonth: '12', birthday: '31', birthref: 'R', status: 'Inactive' }, today, sns({ nnd: '1' }), []))
  .toEqual(expect.arrayContaining(['Male Utaite', 'Birthday/12/31', "Today's Birthdays", 'Inactive Singers', 'Has NND', 'Utaite', 'Page with Utaite Template']));
expect(categories({ birthmonth: '4', birthday: '5' }, today, sns({}), [])).toContain('Utaite with Missing Birth Reference');
expect(categories({}, today, sns({ x: 'foo bar', x002: 'a' }), ['x'])).toEqual(expect.arrayContaining(
  ['Utaite with accounts to check', 'Utaite with unknown fields', 'Utaite with a field filled in twice']));
expect(rows({ gender: 'Male<ref>a</ref>', image: 'a.png' }, sns({ X: 'Foo', x2: 'b', x2d: '1' }).accounts, 'Ado')).toMatchObject({
  utaite: { name: 'Ado', image: 'a.png', category: 'Male Utaite', has_profile: true },
  accounts: [{ name: 'Ado', profile: 'utaite', site: 'twitter', account: 'Foo', account_key: 'foo', url: 'https://x.com/Foo', deleted: false, position: 1 },
    { account: 'b', deleted: true, position: 2 }] });
expect(rows({}, sns({ othersns: '[[File:A.png]]' }).accounts, 'Ado').accounts).toEqual([]);
expect(schema({}, sns({ x: 'a', x2: 'b', x2d: '1', nicommu1: 'co1' }).accounts, 'Ado')).toContain('data-sameas="https://x.com/a"');
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement from `git show ded31af:wiki/templates/Utaite.wikitext`, which is the exact reference for wording and conditions. Use `Module:TextCleaner` for the names in SEO. The age of deceased utaite is calculated as today.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(utaite): birthday, caption, SEO, categories and rows in Lua`.

### Task 7: Putting it together

**Files:** modify `Utaite.lua`, `Utaite.wikitext`, `src/mediawiki/Common.ts`; create `wiki/buckets/Social accounts.json`

**Interfaces, produces:** `p.main(frame)`. Reads `frame:getParent().args`.

- [ ] **Step 1:** Write `p.main`: collect accounts, build the child frame (spec 4), put the rows in today's order, wrap it in `<div class="blacklist-pPreview">`, add schema data, SEO, categories, both Buckets (each in `pcall`) and warnings. Sample fields accept any case. Categories, SEO and Bucket only when the namespace is 0. `_repeated` gets the text of the current page, or nothing if there is none.
- [ ] **Step 2:** Make `Template:Utaite` one `{{#invoke:Utaite|main}}` and keep its `noinclude` parts. Drop the Semantic MediaWiki span.
- [ ] **Step 3:** Write the Bucket file from the table in spec 7 (`"index": false` for `url` and `info`).
- [ ] **Step 4:** In `Common.ts`, use `data-sameas` (URLs separated by spaces) for `sameAs` when it is there, otherwise the code of today.
- [ ] **Step 5:** Save everything on the local wiki (`Module:SNS/sites`, `SNS`, `Utaite`, the Bucket page, the template). Check with `action=parse` on `Hanatan`: the infobox shows, no `Script error`.
- [ ] **Step 6:** Check with `action=parse&preview=1`: `x=a|x=b` on a page that doesn't exist gives the "filled in twice" warning (proven possible on 2026-12-31 with `Module:ForAllUtaite`); on `User:TestUser` there are no categories and no Bucket rows.
- [ ] **Step 7:** Commit: `feat(utaite): the infobox is made by Module:Utaite`.

### Task 8: Old against new on all 608 articles

**Files:** create `dev-utils/utaite-parity/{render.php,parity.ts,parity.test.ts,cli.ts}`

**Interfaces, produces:**
- `render.php`: a maintenance script. `--articles=FILE --overrides=FILE --shard=1/4 --out=FILE`. Parses only the `{{Utaite}}` call of each article under its real title, with the pages in `overrides` (title → text) and the article's full text supplied through `ParserOptions::setCurrentRevisionRecordCallback`. **It saves nothing.** Output per page: HTML, categories, SEO properties, Bucket puts, warnings.
- `parity.ts`: `facts(output) -> Facts`, `diff(a, b) -> { kind, detail }[]`. Kinds: `icon`, `hover`, `row`, `category`, `seo`, `schema`, `bucket`, `junk-link`, `check-category`.
- `cli.ts`: gets the live text of all 608 articles (reading only, 50 per request, kept in `.scratch/`), renders old (`git show ded31af:` for changed pages) and new in four parallel runs, prints the differences.

- [ ] **Step 1: Write failing tests for `parity.ts`:** same HTML gives `[]`; a missing icon, a changed link and swapped icons give `icon`; a changed title gives `hover`; whitespace differences give `[]`. Run, implement, run.
- [ ] **Step 2:** Write `render.php` and `cli.ts`. The class must extend `MediaWiki\Maintenance\Maintenance` and do its work in `execute()`.
- [ ] **Step 3:** Run old against old on all articles. Expected: `0 differences`. This proves the comparison itself.
- [ ] **Step 4:** Run old against new. Fix until only these are left, each looked at:
  - `hover`, `junk-link` and `check-category` anywhere
  - `icon` and `schema` for accounts that come back: Sakuya., Kame, Ariwo, Shito, Katou Kazuki, Ikasan, Mega, NORISTRY, +*Mirin, Tedy; samples of Shamuon and Rishe
  - `icon` for an account listed twice: Samurai-man, DEATH Hime, ꜱᴜᴄʜ, Rika
  - `icon` for links that are now right: Robo Frostor, Xai, Kurosaki Sen, Reon-kun, Solt, Koyo Tempest, Tsukimi
  - `category` and `bucket` for the four articles with a `<ref>` in `gender`
  - `bucket` for the new `social_accounts` rows, and `schema` for the new attribute

  Any other difference is a bug, or goes to the user.
- [ ] **Step 5:** Speed: render `Mafumafu`, `Hyon` and the article with the most accounts ten times each, old and new. Expected: new isn't slower.
- [ ] **Step 6:** Commit: `test(utaite): compare the old and new infobox on every article`.

### Task 9: Documentation and the list template

**Files:** modify `Utaite.lua`, `Utaite/doc.wikitext`, `Utaite/preload.wikitext`; create `SNS users.wikitext` and `/doc`, `wiki/modules/{SNS,Utaite}/doc.wikitext`

**Interfaces, produces:** `Module:Utaite` `p.docs(frame)` (field table and `<templatedata>`), `Module:SNS` `p.users(frame)`.

- [ ] **Step 1: Write failing tests:** `p._templateData()` has each site once under its shortest name with the others as aliases, no field with a number, and "add a number right after the name for more, like `x2`" in the description of each site; `image` and the other fields keep their texts from today's TemplateData. Run, implement, run.
- [ ] **Step 2:** In the documentation, replace the hand-made account tables with `{{#invoke:Utaite|docs}}`. Add the `x` / `xi` / `x1` / `x1i` example word for word from spec 5.1, what isn't accepted, and the three check categories.
- [ ] **Step 3:** Preload: one line per site with short names, the same example in a comment.
- [ ] **Step 4:** `{{SNS users|bsky}}` lists utaite and accounts by name from Bucket; without a site, totals per site. Query with a limit of 5000 and continue with an offset, because there are about 4,500 rows already. An unknown site gives a short message.
- [ ] **Step 5:** On the local wiki: VisualEditor's template window for `{{Utaite}}` shows the fields, and `{{SNS users}}` works for `bsky`, for no site and for `nope`.
- [ ] **Step 6:** Commit: `docs(utaite): fields from the site list, short names in the preload, SNS users`.

### Task 10: Look at it

- [ ] **Step 1:** Save everything on the local wiki and add the articles needed: one with 21 icons, one without accounts, one with `uaca` / `utca`, one deceased, one with a signature.
- [ ] **Step 2:** Compare old and new side by side: desktop and phone; Automatic, Light, Dark, Black and Ocean; `?citizenpreview=4` and `0`. Also the link preview, folding the groups, and an edit preview with a mistake in it.
- [ ] **Step 3:** Run in parallel: all Lua tests, the other Jest tests, `pnpm typecheck`, `pnpm build`. Expected: all pass.
- [ ] **Step 4:** Review the whole branch and fix what it finds. Show the user the local result and ask for the OK to publish.

### Task 11: Publish (only after the user's OK)

**Files:** create `dev-sync/deploy-utaite-infobox.ts`, after `deploy-original-song.ts`: dry run by default, `--write`, `--only=`. It also stops when the live text isn't the repo's version from before this branch, because then the wiki is newer.

- [ ] **Step 1:** Merge to `main` after the user's OK. Dry run; say what goes out.
- [ ] **Step 2:** Icon templates. Then the Bucket page, `Module:SNS/sites`, `Module:SNS`, `Module:Utaite`.
- [ ] **Step 3:** Render 20 real articles with `templatesandboxtitle=Template:Utaite` and the new text, one after another, and compare with `parity.ts`. Expected: only allowed differences.
- [ ] **Step 4:** `Common.js` and the icon sizes (`pnpm run sync --siteinterface "Common" --gadget "citizen"`), then `Template:Utaite`.
- [ ] **Step 5:** Documentation, preload, `SNS users`, and the three category pages with a short explanation and `__HIDDENCAT__`.
- [ ] **Step 6:** Check at once: five articles, the main page birthdays, the utaite lists. If something is broken, revert `Template:Utaite` first and look for the cause after.
- [ ] **Step 7:** When the articles have refreshed: 608 rows in `Bucket:Utaite`, no junk in `category`, account rows for the articles that have accounts, and a look at the check categories.
- [ ] **Step 8:** Ask the user to give the three modules the protection of `Template:Utaite`, and for the OK to fix by hand: LaN, Rika, Tigusakun, NORISTRY, Chano, Aoru, Denirow, and what the categories show.
- [ ] **Step 9:** Save what was learned to memory, and list round 2 (spec 11) as the next step.
