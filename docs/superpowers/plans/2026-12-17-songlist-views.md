# Song list views (classic and table) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the server-rendered list the default view of `{{SonglistTable}}`, add a "List | Table" switcher, and redesign both views as specified in `docs/superpowers/specs/2026-12-17-songlist-views-design.md`.

**Architecture:** `Module:SonglistFromJson` keeps rendering the list into the page (Ctrl+F works, no JS needed). The template wraps the list and the empty DataTables table in a `.songlist-views` block; CSS shows the list and hides the table. Three small gadget scripts in the existing `SonglistCRUD` gadget add the switcher (`SonglistViewSwitch.ts`), a reader toolbar (`SonglistToolbar.ts`), and keep the editor tools (`SonglistCRUD.ts`). The table is set up only when a reader first opens it, through a new `mw.hook('datatables.init')` in `datatables-helper.ts`.

**Tech Stack:** Scribunto Lua (tested with fengari through `dev-utils/lua-test/lua-harness.ts`), TypeScript gadgets built by Vite, LESS, DataTables 2, Jest (jsdom), mwn for deploys.

---

## Ground rules for this repo

- Work on branch `feat/songlist-views` (already created; the spec is committed there).
- **Never `git add -A` or `git add .`.** About 100 files show as modified only because of line endings. Add the exact paths each task lists.
- Prod is the source of truth: Task 1 checks that the local module and template match the live pages before anything is edited.
- `pnpm run build` can fail with `ERR_PNPM_IGNORED_BUILDS` (pnpm 11). If it does, run `node node_modules/vite/bin/vite.js build` instead.
- Gadget files start with `// @keep-use-strict` and are IIFEs ending in `export {};`. Keep that shape. Never use a free `module` identifier in gadget code.
- `tsconfig` has `noUnusedLocals` and `noUnusedParameters`: prefix unused callback parameters with `_`.
- Run single test files with `pnpm run tests -- <path>`.

## File map

| File | Responsibility |
|---|---|
| `dev-sync/deploy-songlist-views.ts` (new) | Dry-run/save `Module:SonglistFromJson` and `Template:SonglistTable`; purge the pages that use the template |
| `wiki/modules/SonglistFromJson.lua` | Owner matching, new list row, year counts, scroll wrapper, `--long` class |
| `wiki/templates/SonglistTable.wikitext` | `.songlist-views` block: list plus hidden four-column table |
| `src/gadgets/contents/SonglistMobile/SonglistMobile.less` | Which view shows, list row layout (desktop and phone), soft-tint chips, scroll container, print |
| `src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts` | Four table columns, owner hiding, blank empty values, footer options; legacy six columns for not-yet-reparsed pages |
| `src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts` (new) | Switcher, stored preference, lazy table start |
| `src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts` (new) | Search, type chips, year menu for every reader; editor slot |
| `src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts` | Editor buttons go into the toolbar slot; icon row actions; column indices; list refresh |
| `src/gadgets/contents/SonglistCRUD/SonglistCRUD.less` | Switcher, toolbar, chips, icon actions, footer |
| `src/gadgets/core/datatables/datatables-helper.ts` | `datatables.init` hook; no column-visibility control on song lists |
| `src/gadgets/gadgets-definition.yaml` | Register the two new scripts |
| `dev-utils/lua-test/songlist.test.ts` (new) | Lua tests |
| `dev-utils/gadget-test/songlist-renderer.test.ts` (new) | Renderer tests |
| `dev-utils/gadget-test/songlist-viewswitch.test.ts` (new) | Switcher tests |
| `dev-utils/gadget-test/songlist-toolbar.test.ts` (new) | Toolbar filter tests |

### Why the renderer keeps the old six columns for a while

About 50 pages use `{{SonglistTable}}`. After the template changes, each page shows the new markup only once it is re-parsed. A page still showing old HTML (six `<th>`) with the new four-column renderer would make DataTables throw "Requested unknown parameter" alerts. So `getOptions` returns the old column set when the table is not inside `.songlist-views`. The deploy (Task 15) purges every page that uses the template, so that window is minutes. Removing the legacy columns is a later cleanup.

---

### Task 1: Deploy script and live parity check

**Files:**
- Create: `dev-sync/deploy-songlist-views.ts`

- [ ] **Step 1: Write the script**

```ts
/**
 * Saves the song-list pages from wiki/ (sync.ts only handles gadgets), then
 * purges every page that uses {{SonglistTable}} so they re-render with the
 * new markup. Dry run by default: prints which pages differ from the wiki.
 *
 *   node dev-sync/deploy-songlist-views.ts
 *   node dev-sync/deploy-songlist-views.ts --write
 *   node dev-sync/deploy-songlist-views.ts --purge
 */
import { Mwn } from 'mwn';
import { readFileSync } from 'node:fs';

const WRITE = process.argv.includes('--write');
const PURGE = process.argv.includes('--purge');

const TARGETS: { page: string; file: string; summary: string }[] = [
  { page: 'Module:SonglistFromJson', file: 'wiki/modules/SonglistFromJson.lua', summary: 'Song list: classic view rows, year counts, owner hidden from featured artists' },
  { page: 'Template:SonglistTable', file: 'wiki/templates/SonglistTable.wikitext', summary: 'Song list: list and table views' },
];

process.loadEnvFile('.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});

let failed = 0;
for (const t of TARGETS) {
  const text = readFileSync(t.file, 'utf8');
  let live = '';
  try { live = (await bot.read(t.page)).revisions?.[0]?.content ?? ''; } catch { live = ''; }
  const same = live.replace(/\r/g, '').trimEnd() === text.replace(/\r/g, '').trimEnd();
  if (!WRITE) { console.log(`${same ? 'same   ' : 'differs'} ${t.page}`); continue; }
  if (same) { console.log(`unchanged ${t.page}`); continue; }
  try {
    const r = await bot.save(t.page, text, t.summary);
    console.log(`saved ${t.page} → ${r.newrevid}`);
  } catch (e) {
    failed++;
    console.log(`FAILED ${t.page}: ${(e as Error).message}`);
  }
}

if (PURGE) {
  const res = await bot.request({
    action: 'query', list: 'embeddedin', eititle: 'Template:SonglistTable',
    eilimit: 'max', einamespace: '0',
  });
  const titles: string[] = (res.query?.embeddedin ?? []).map((p: { title: string }) => p.title);
  for (let i = 0; i < titles.length; i += 20) {
    await bot.purge(titles.slice(i, i + 20), { forcelinkupdate: true });
  }
  console.log(`purged ${titles.length} pages`);
}
process.exitCode = failed ? 1 : 0;
```

- [ ] **Step 2: Run the dry run**

Run: `node dev-sync/deploy-songlist-views.ts`
Expected:
```
same    Module:SonglistFromJson
same    Template:SonglistTable
```
If either says `differs`, stop: someone edited the live page. Fetch the live text into the repo file first (`curl -s "https://utaite.wiki/w/index.php?title=<Page>&action=raw" -o <file>`), commit that as `chore: reconcile <Page> with live`, and continue.

- [ ] **Step 3: Commit**

```bash
git add dev-sync/deploy-songlist-views.ts
git commit -m "chore(deploy): script for the song-list module and template"
```

---

### Task 2: Lua owner matching

**Files:**
- Modify: `wiki/modules/SonglistFromJson.lua` (Helpers section, after `sanitiseArtist`; test seams at the bottom)
- Create: `dev-utils/lua-test/songlist.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { loadLuaModule, type LuaModule } from './lua-harness.ts';

const MODULE = 'wiki/modules/SonglistFromJson.lua';

/** JS value → Lua table literal, enough for songs.json rows. */
export function toLua(v: unknown): string {
  if (v === null || v === undefined) return 'nil';
  if (Array.isArray(v)) return `{${v.map(toLua).join(',')}}`;
  if (typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `[${JSON.stringify(k)}]=${toLua(x)}`).join(',')}}`;
  }
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  return JSON.stringify(v);
}

/** A frame whose preprocess returns the wikitext unchanged. */
export const FRAME = '{ preprocess = function(_, s) return s end }';

describe('Module:SonglistFromJson owner matching', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const isOwner = (artist: string, owner: string) =>
    m.eval(`M._isOwnerArtist(${JSON.stringify(artist)}, ${JSON.stringify(owner)})`);

  it('matches a linked name', () => {
    expect(isOwner('[[Rinu]]', 'Rinu')).toBe('true');
  });
  it('matches plain text, ignoring case', () => {
    expect(isOwner('rinu', 'Rinu')).toBe('true');
  });
  it('matches the link target with underscores', () => {
    expect(isOwner('[[Light_Akarui|Akarui Light]]', 'Light Akarui')).toBe('true');
  });
  it('matches the display text', () => {
    expect(isOwner('[[Light Akarui|Akarui Light]]', 'Akarui Light')).toBe('true');
  });
  it('matches through the legacy {{!}} pipe', () => {
    expect(isOwner('[[Light Akarui{{!}}Akarui Light]]', 'Akarui Light')).toBe('true');
  });
  it('does not match someone else', () => {
    expect(isOwner('Jel', 'Rinu')).toBe('false');
  });
  it('does not match a longer name that contains the owner', () => {
    expect(isOwner('[[Rinu-chan]]', 'Rinu')).toBe('false');
  });
  it('never matches an empty owner', () => {
    expect(isOwner('', '')).toBe('false');
  });
  it('takes the owner from the first path segment', () => {
    expect(m.eval('M._ownerOf("Rinu/Songs/songs.json")')).toBe('Rinu');
    expect(m.eval('M._ownerOf("Ado")')).toBe('Ado');
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm run tests -- dev-utils/lua-test/songlist.test.ts`
Expected: FAIL, `attempt to call a nil value (field '_isOwnerArtist')`.

- [ ] **Step 3: Implement**

In `wiki/modules/SonglistFromJson.lua`, directly after the `end` that closes `local function sanitiseArtist( s )`, add:

```lua
local ulower = ( mw.ustring and mw.ustring.lower ) or string.lower

--- Normalise a page or artist name for comparison: '_' → ' ', trimmed,
--- lowercased.
local function normName( s )
    s = tostring( s or '' ):gsub( '_', ' ' )
    return ulower( s:match( '^%s*(.-)%s*$' ) )
end

--- The artist a songs.json page belongs to: its first path segment
--- ('Rinu' for 'Rinu/Songs/songs.json'). Same root getOptions() derives.
local function ownerOf( jsonPage )
    return tostring( jsonPage or '' ):match( '^([^/]*)' ) or ''
end

--- True when a featured_artists entry names the page's own artist.
--- '[[Target|Display]]' matches on either part; anything else matches on
--- the whole value. Variant spellings and aliases do not match, on purpose:
--- they stay visible rather than risk hiding someone else.
--- Mirrors SonglistRenderer.isOwnerArtist().
local function isOwnerArtist( artist, owner )
    local o = normName( owner )
    if o == '' then return false end
    local s = tostring( artist or '' ):gsub( '{{!}}', '|' )
    local target, display = s:match( '^%s*%[%[([^%]|]+)|?([^%]]*)%]%]%s*$' )
    if target then
        return normName( target ) == o or ( display ~= '' and normName( display ) == o )
    end
    return normName( s ) == o
end
```

At the bottom, next to the other test seams (before `return p`), add:

```lua
p._isOwnerArtist   = isOwnerArtist
p._ownerOf         = ownerOf
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `pnpm run tests -- dev-utils/lua-test/songlist.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add wiki/modules/SonglistFromJson.lua dev-utils/lua-test/songlist.test.ts
git commit -m "feat(songlist): match the page owner in featured artists"
```

---

### Task 3: Lua list row

**Files:**
- Modify: `wiki/modules/SonglistFromJson.lua` (`infoContent`, `buildMobileItem`)
- Test: `dev-utils/lua-test/songlist.test.ts`

The new row markup:

```html
<li><div class="songlist-ml-row">
  <div class="songlist-ml-main">
    <span class="songlist-ml-title">"Title" <small>…</small></span>
    <span class="songlist-ml-links">{{yt|…}}{{nnd|…}}</span>   only when the song has links
    <span class="songlist-ml-info">notes and badges</span>      only when it has any
    <span class="songlist-ml-feat">{{feat|…}}…</span>           only when anyone other than the owner is featured
  </div>
  <span class="songlist-ml-date">2019-04-10</span>              empty when the date is unknown
</div></li>
```

The `<li>` stays a list item, so its number shows. Today's `li { display: flex }` is what hides the numbers on phones.

- [ ] **Step 1: Write the failing tests**

Append to `dev-utils/lua-test/songlist.test.ts`:

```ts
describe('Module:SonglistFromJson list row', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const row = (song: object, owner = 'Rinu') =>
    m.eval(`M._buildMobileItem(${FRAME}, ${toLua(song)}, 1, ${JSON.stringify(owner)})`);

  it('wraps the row in a grid div inside the li', () => {
    expect(row({ title: 'Kilmer', upload_date: '2020-05-05' }))
      .toMatch(/^<li><div class="songlist-ml-row"><div class="songlist-ml-main">/);
  });
  it('puts the date in its own span', () => {
    expect(row({ title: 'Kilmer', upload_date: '2020-05-05' }))
      .toContain('<span class="songlist-ml-date">2020-05-05</span>');
  });
  it('leaves the date empty when it is unknown', () => {
    expect(row({ title: 'Kilmer', upload_date: 'N/A' }))
      .toContain('<span class="songlist-ml-date"></span>');
  });
  it('emits links only for the sites the song has', () => {
    const html = row({ title: 'Kilmer', youtube_id: 'N2oCvXq3rOc' });
    expect(html).toContain('<span class="songlist-ml-links">{{yt|N2oCvXq3rOc}}</span>');
    expect(html).not.toContain('{{nnd');
  });
  it('omits the links span when there are no links', () => {
    expect(row({ title: 'Kilmer' })).not.toContain('songlist-ml-links');
  });
  it('puts featured artists on their own line, without the owner', () => {
    const html = row({ title: 'We Are!', featured_artists: ['Rinu', '[[Root]]', '[[Vau]]'] });
    expect(html).toContain('<span class="songlist-ml-feat">{{feat|[[Root]]}}{{feat|[[Vau]]}}</span>');
    expect(html).not.toContain('{{feat|Rinu}}');
  });
  it('omits the featured line when only the owner is listed', () => {
    expect(row({ title: 'Solo', featured_artists: ['[[Rinu]]'] })).not.toContain('songlist-ml-feat');
  });
  it('joins info parts with spaces, not line breaks', () => {
    const html = row({ title: 'Song', is_original: true, notes: ['Birthday cover'] });
    expect(html).toContain('<span class="songlist-ml-info">{{Orikyoku}} (Birthday cover)</span>');
  });
  it('omits the info span when there is nothing to say', () => {
    expect(row({ title: 'Kilmer' })).not.toContain('songlist-ml-info');
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm run tests -- dev-utils/lua-test/songlist.test.ts`
Expected: FAIL. The old row starts with `<li><span class="songlist-ml-main">`.

- [ ] **Step 3: Give `infoContent` a separator**

Change its signature line from `local function infoContent( frame, song )` to:

```lua
local function infoContent( frame, song, sep )
```

and its last line from `return #parts > 0 and table.concat( parts, '<br/>' ) or 'N/A'` to:

```lua
    return #parts > 0 and table.concat( parts, sep or '<br/>' ) or 'N/A'
```

- [ ] **Step 4: Replace `buildMobileItem`**

Delete the old function: from the comment line `--- Build one mobile list item (<li>) for a song.` down to and including the `end` after `return '<li>' .. text .. links .. '</li>'`.

The new one needs `dateSortKey`, which is defined further down, and a Lua local is only visible below its definition. So paste the new function directly **after** the `end` of `local function orderKey( song )`:

```lua
--- Build one list item (<li>) for a song. Layout is CSS's job
--- (Gadget-SonglistMobile.css): on desktop the content sits left and the
--- date right; on phones the links take their own column for 44px taps.
--- The <li> stays display:list-item so its number shows.
local function buildMobileItem( frame, song, _i, owner )
    local titleParts = { '"' .. esc( song.title or '(untitled)' ) .. '"' }
    if song.title_translation and song.title_translation ~= '' then
        table.insert( titleParts, '<small>(' .. esc( song.title_translation ) .. ')</small>' )
    end
    if song.version and song.version ~= '' then
        table.insert( titleParts, '<small>-' .. esc( song.version ) .. ' ver.-</small>' )
    end
    if song.title_note and song.title_note ~= '' then
        table.insert( titleParts, '<small>' .. esc( song.title_note ) .. '</small>' )
    end

    local linkParts = {}
    local yt  = safeId( song.youtube_id )
    local nnd = safeId( song.niconico_id )
    local bb  = safeId( song.bilibili_id )
    if yt  ~= '' then table.insert( linkParts, frame:preprocess( '{{yt|'  .. yt  .. '}}' ) ) end
    if nnd ~= '' then table.insert( linkParts, frame:preprocess( '{{nnd|' .. nnd .. '}}' ) ) end
    if bb  ~= '' then table.insert( linkParts, frame:preprocess( '{{bb|'  .. bb  .. '}}' ) ) end

    local featParts = {}
    for _, artist in ipairs( song.featured_artists or {} ) do
        if not isOwnerArtist( artist, owner ) then
            local s = sanitiseArtist( tostring( artist ) )
            if s ~= '' then
                table.insert( featParts, frame:preprocess( '{{feat|' .. s .. '}}' ) )
            end
        end
    end

    local main = { '<span class="songlist-ml-title">' .. table.concat( titleParts, ' ' ) .. '</span>' }
    if #linkParts > 0 then
        table.insert( main, '<span class="songlist-ml-links">' .. table.concat( linkParts, '' ) .. '</span>' )
    end
    local info = infoContent( frame, song, ' ' )
    if info ~= 'N/A' then
        table.insert( main, '<span class="songlist-ml-info">' .. info .. '</span>' )
    end
    if #featParts > 0 then
        table.insert( main, '<span class="songlist-ml-feat">' .. table.concat( featParts, '' ) .. '</span>' )
    end

    local date = dateSortKey( song ) == '9999-12-31' and '' or esc( song.upload_date )

    return '<li><div class="songlist-ml-row">'
        .. '<div class="songlist-ml-main">' .. table.concat( main, ' ' ) .. '</div>'
        .. '<span class="songlist-ml-date">' .. date .. '</span>'
        .. '</div></li>'
end
```

- [ ] **Step 5: Pass the owner from `renderMobile`**

In `p.renderMobile`, change

```lua
            table.insert( items, buildMobileItem( frame, song, g.start + j - 1 ) )
```

to

```lua
            table.insert( items, buildMobileItem( frame, song, g.start + j - 1, ownerOf( jsonPage ) ) )
```

(Task 4 moves this loop into `renderList`; this keeps the module working in between.)

- [ ] **Step 6: Run the tests to see them pass**

Run: `pnpm run tests -- dev-utils/lua-test/songlist.test.ts`
Expected: PASS, 18 tests.

- [ ] **Step 7: Commit**

```bash
git add wiki/modules/SonglistFromJson.lua dev-utils/lua-test/songlist.test.ts
git commit -m "feat(songlist): one-line list rows with featured artists below"
```

---

### Task 4: Lua list body (year counts, scroll wrapper)

**Files:**
- Modify: `wiki/modules/SonglistFromJson.lua` (`p.renderMobile`)
- Test: `dev-utils/lua-test/songlist.test.ts`

- [ ] **Step 1: Write the failing tests**

Append:

```ts
describe('Module:SonglistFromJson list body', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const list = (songs: object[], owner = 'Rinu') =>
    m.eval(`M._renderList(${FRAME}, ${toLua(songs)}, ${JSON.stringify(owner)})`);
  const n = (count: number, year = '2020') =>
    Array.from({ length: count }, (_, i) => ({
      title: `T${String(i).padStart(2, '0')}`,
      upload_date: `${year}-01-${String((i % 28) + 1).padStart(2, '0')}`,
    }));

  it('counts the songs in each year heading', () => {
    const html = list([...n(2, '2020'), ...n(1, '2021')]);
    expect(html).toContain('<span class="songlist-ml-yrcount">');
    expect(html).toMatch(/2020 <span class="songlist-ml-yrcount">[^<]*2 songs<\/span>/);
    expect(html).toMatch(/2021 <span class="songlist-ml-yrcount">[^<]*1 song<\/span>/);
  });
  it('keeps numbering continuous across years', () => {
    expect(list([...n(2, '2020'), ...n(1, '2021')]))
      .toContain('<ol class="songlist-mobile-list" start="3">');
  });
  it('wraps the year groups in a scroll element', () => {
    expect(list(n(3))).toContain('<div class="songlist-ml-scroll">');
  });
  it('marks lists over 20 songs as long', () => {
    expect(list(n(21))).toContain('class="songlist-ml-wrap songlist-ml-wrap--long"');
  });
  it('does not mark a 20-song list as long', () => {
    expect(list(n(20))).toContain('class="songlist-ml-wrap"');
  });
  it('hides the owner in rows', () => {
    expect(list([{ title: 'A', upload_date: '2020-01-01', featured_artists: ['Rinu', 'Jel'] }]))
      .toContain('{{feat|Jel}}');
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm run tests -- dev-utils/lua-test/songlist.test.ts`
Expected: FAIL, `attempt to call a nil value (field '_renderList')`.

- [ ] **Step 3: Extract `renderList`**

Directly above `function p.renderMobile( frame )`, add:

```lua
--- Lists longer than this get the desktop scroll box
--- (.songlist-ml-wrap--long in Gadget-SonglistMobile.css). Shorter lists
--- flow with the page.
local LONG_LIST = 20

local function songCount( n )
    return n == 1 and '1 song' or ( n .. ' songs' )
end

--- Render a decoded songs array as the list view. Sorts in place.
--- owner is the page's artist, hidden from featured-artist lines.
local function renderList( frame, songs, owner )
    table.sort( songs, songLess )

    local groups = groupByYear( songs )
    local out    = {}

    local nav = buildYearNav( groups )
    if nav ~= '' then table.insert( out, nav ) end

    -- The year groups go in their own element so the desktop scroll box
    -- leaves the year chips above it, always in view.
    local body = {}
    for _, g in ipairs( groups ) do
        local label = esc( safeId( g.label ) )
            .. ' <span class="songlist-ml-yrcount">· ' .. songCount( #g.songs ) .. '</span>'
        table.insert( body, g.anchor
            and ( '<div class="songlist-ml-yr" id="' .. g.anchor .. '">' .. label .. '</div>' )
            or  ( '<div class="songlist-ml-yr">' .. label .. '</div>' ) )

        local items = {}
        for j, song in ipairs( g.songs ) do
            table.insert( items, buildMobileItem( frame, song, g.start + j - 1, owner ) )
        end

        -- start= keeps the numbering continuous across groups, so it still
        -- matches the table's No. column.
        table.insert( body, '<ol class="songlist-mobile-list" start="' .. g.start .. '">'
            .. table.concat( items, '\n' ) .. '</ol>' )
    end
    table.insert( out, '<div class="songlist-ml-scroll">' .. table.concat( body, '' ) .. '</div>' )

    -- Back to the year chips (mobile only; see the CSS for why it is inside
    -- the wrap).
    table.insert( out, '<div class="songlist-ml-totop">[[#songlist-top|↑ Top]]</div>' )

    local cls = 'songlist-ml-wrap'
    if #songs > LONG_LIST then cls = cls .. ' songlist-ml-wrap--long' end

    -- Blocks are joined without newlines so the parser cannot open a stray
    -- <p> between them.
    return '<div class="' .. cls .. '" id="songlist-top">' .. table.concat( out, '' ) .. '</div>'
end
```

- [ ] **Step 4: Make `renderMobile` call it**

In `p.renderMobile`, replace everything from `table.sort( songs, songLess )` down to the final `return '<div class="songlist-ml-wrap" id="songlist-top">' .. table.concat( out, '' ) .. '</div>'` (including the comments between) with:

```lua
    return renderList( frame, songs, ownerOf( jsonPage ) )
```

Add the seam at the bottom:

```lua
p._renderList      = renderList
```

- [ ] **Step 5: Run all Lua tests**

Run: `pnpm run tests -- dev-utils/lua-test`
Expected: PASS (songlist plus the existing album and original-song suites).

- [ ] **Step 6: Commit**

```bash
git add wiki/modules/SonglistFromJson.lua dev-utils/lua-test/songlist.test.ts
git commit -m "feat(songlist): year counts and a scroll wrapper for long lists"
```

---

### Task 5: Template markup

**Files:**
- Modify: `wiki/templates/SonglistTable.wikitext`

- [ ] **Step 1: Replace the whole file**

```
<includeonly><div class="songlist-views">
<div class="songlist-view-list">{{#invoke:SonglistFromJson|renderMobile|json={{{json|}}}}}</div>
<div class="songlist-view-table">
{| class="songlist-dt dt-songlist-{{BASEPAGENAMEE}}" data-page-length="50" data-order='[[0, "asc"]]' data-json="{{{json|}}}"
|- class="thead"
! scope="col" class="dt-type-num" style="width: 3em;" | No.
! scope="col" | Title
! scope="col" style="width: 34%;" | Details
! scope="col" class="dt-type-date" style="width: 7em; text-align: right;" | Date
|-
|}
</div></div>
{{main other|[[Category:Pages using SonglistTable Template]]|}}</includeonly><noinclude>
{{Documentation}}
</noinclude>
```

Notes for the reviewer:
- The table has no `datatable` class, so `datatables-helper` skips it at page load. `SonglistViewSwitch` adds the class and fires `datatables.init` when a reader opens the table (Tasks 8 and 9).
- `listview`, `entrynocolwidth`, `titlecolwidth`, `sscolwidth`, `featcolwidth`, `infocolwidth` and `datecolwidth` are no longer read. Pages that pass them keep working.

- [ ] **Step 2: Check it parses**

Run: `curl -s "https://utaite.wiki/w/api.php?action=parse&format=json&contentmodel=wikitext&prop=text&title=Rinu&text=$(node -e "process.stdout.write(encodeURIComponent(require('fs').readFileSync('wiki/templates/SonglistTable.wikitext','utf8').replace(/<\/?includeonly>/g,'').replace(/<noinclude>[\s\S]*<\/noinclude>/,'')))")" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const h=JSON.parse(s).parse.text['*'];console.log(/songlist-views/.test(h), /<table class=\"songlist-dt/.test(h), (h.match(/<th/g)||[]).length)})"`
Expected: `true true 4`. This uses the live module, so the list is still the old style, which is fine here.

- [ ] **Step 3: Commit**

```bash
git add wiki/templates/SonglistTable.wikitext
git commit -m "feat(songlist): template renders list and table views"
```

---

### Task 6: List styles

**Files:**
- Modify: `src/gadgets/contents/SonglistMobile/SonglistMobile.less`

- [ ] **Step 1: Add the dark-mode helper at the top**

Insert after the file's opening comment block:

```less
// Light/Dark rules go through this helper so they also apply to Citizen's
// Automatic theme (skin-theme-clientpref-os) when the OS scheme matches.
// Copied per file: a cross-gadget @import breaks the build (commit e05de9f).
.uw-dark(@rules; @el: ~'') {
  @{el}.skin-theme-clientpref-night & { @rules(); }
  @media (prefers-color-scheme: dark) {
    @{el}.skin-theme-clientpref-os & { @rules(); }
  }
}
```

- [ ] **Step 2: Add the view rules**

Directly after the existing block that ends with `.is-mobile-device .songlist-mobile  { display: block; }`, add:

```less
/* The .songlist-desktop / .songlist-mobile rules above are for pages whose
   HTML predates the views markup. They can go once every page has been
   re-parsed.

   ── which view shows ───────────────────────────────────────────────
   The list is the default and the only view without JS. The table block
   is shown only after SonglistViewSwitch adds .songlist-views--table.
   Phones never get the table: no switcher is drawn there, and these
   rules keep a stored "table" preference from hiding the list.
   ------------------------------------------------------------------ */
.songlist-view-table { display: none; }
.songlist-views--table .songlist-view-list  { display: none; }
.songlist-views--table .songlist-view-table { display: flow-root; }

.mw-mf, .is-mobile-device {
    .songlist-views .songlist-view-list  { display: block; }
    .songlist-views .songlist-view-table { display: none; }
}
```

- [ ] **Step 3: Replace the year heading, list and tap-target rules**

Replace everything from the line `.songlist-ml-yr {` down to and including the closing `}` of the `.songlist-ml-links a {` rule with:

```less
/* flow-root: the block sits beside a floated infobox instead of running
   under it. Without it the year heading's background painted over the
   infobox on desktop. */
.songlist-ml-wrap { display: flow-root; }

.songlist-ml-yr {
    padding: 0.35em 0;
    font-weight: 700;
    background: var(--background-color-base, #fff);
    border-bottom: 2px solid var(--border-color-base, #c8ccd1);
}

.songlist-ml-yrcount {
    font-weight: 400;
    color: var(--secondary-text-color, #72777d);
}

/* ── the list ───────────────────────────────────────────────────────
   Phones: no max-height and no overflow. The list flows with the page;
   a nested scroll region is what made it unusable there.
   Desktop: lists over 20 songs (.songlist-ml-wrap--long, set by the
   module) scroll inside a 70vh box beside the infobox, with the year
   chips above it. Wheel scrolling chains to the page at either end.
   ------------------------------------------------------------------ */
.songlist-ml-wrap--long .songlist-ml-scroll {
    max-height: 70vh;
    overflow-y: auto;
    padding: 0 0.75em;
    border: 1px solid var(--border-color-base, #c8ccd1);
    border-radius: 4px;
}

/* In the box the year heading sticks to the box's top. Outside it, it
   does not stick at all on desktop: the site's sticky header would
   cover it. */
.songlist-ml-wrap--long .songlist-ml-yr {
    position: sticky;
    top: 0;
    z-index: 1;
}

.songlist-mobile-list {
    list-style: decimal;
    padding-left: 2.5em;
    margin: 0 0 0.75em;
}

/* The li stays display:list-item; a flex li loses its number. */
.songlist-mobile-list > li {
    padding: 0.3em 0;
    border-bottom: 1px solid var(--border-color-base, #c8ccd1);
    line-height: 1.5;
}

.songlist-mobile-list > li:last-child { border-bottom: none; }

/* Desktop row: content left, date right. */
.songlist-ml-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 1em;
    align-items: baseline;
}

.songlist-ml-title small,
.songlist-ml-info {
    color: var(--secondary-text-color, #54595d);
}

.songlist-ml-info { font-size: 0.9em; }
.songlist-ml-links { white-space: nowrap; }

.songlist-ml-feat {
    display: block;
    margin-top: 2px;
}

.songlist-ml-date {
    font-size: 0.9em;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--secondary-text-color, #54595d);
}

/* ── featured artists: soft tint ────────────────────────────────────
   Scoped to the song list and its table. {{feat}} is on 441 articles
   and its site-wide style (badge.css) is not changed here.
   ------------------------------------------------------------------ */
.songlist-ml-feat .orikyoku-badge__featuring,
.songlist-dt .orikyoku-badge__featuring {
    background-color: rgba(233, 30, 99, 0.14);
    color: #ad1457;
    border: none;
    box-shadow: none;
    transition: none;

    &:hover {
        background-color: rgba(233, 30, 99, 0.22);
        box-shadow: none;
        transform: none;
    }

    a { color: inherit !important; }

    .uw-dark({ color: #f48fb1; });
}

/* ── phones ─────────────────────────────────────────────────────────
   Links take their own right-hand column with 44px tap targets; the
   date goes under the title. display:contents lifts the main span's
   children into the row grid so they can be placed.
   The icons themselves stay ~19px; only the ANCHOR grows. {{yt}},
   {{nnd}} and {{bb}} are shared site-wide and are not modified.
   ------------------------------------------------------------------ */
.mw-mf, .is-mobile-device {
    .songlist-ml-wrap--long .songlist-ml-scroll {
        max-height: none;
        overflow: visible;
        padding: 0;
        border: none;
    }

    .songlist-ml-yr {
        position: sticky;
        top: 0;
        z-index: 1;
    }

    .songlist-ml-row {
        column-gap: 0.5em;
        align-items: start;
    }

    .songlist-ml-main { display: contents; }
    .songlist-ml-title { grid-column: 1; grid-row: 1; font-weight: 600; }
    .songlist-ml-date  { grid-column: 1; grid-row: 2; font-size: 0.85em; }
    .songlist-ml-info  { grid-column: 1; grid-row: 3; }
    .songlist-ml-feat  { grid-column: 1; grid-row: 4; }

    .songlist-ml-links {
        grid-column: 2;
        grid-row: 1 / span 4;
        display: flex;
        align-items: center;
    }

    .songlist-ml-links a {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 44px;
        min-height: 44px;
    }
}

@media print {
    .songlist-ml-wrap--long .songlist-ml-scroll {
        max-height: none;
        overflow: visible;
    }
}
```

- [ ] **Step 4: Build to check the LESS compiles**

Run: `pnpm run build` (or `node node_modules/vite/bin/vite.js build`)
Expected: build succeeds; `dist/gadgets/contents/SonglistMobile/SonglistMobile.css` contains `.songlist-views--table .songlist-view-table` and `.skin-theme-clientpref-night .songlist-ml-feat .orikyoku-badge__featuring`.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistMobile/SonglistMobile.less
git commit -m "feat(songlist): list layout, view rules, soft-tint featured chips"
```

---

### Task 7: Renderer (four columns, owner hiding)

**Files:**
- Modify: `src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts:288-401`
- Create: `dev-utils/gadget-test/songlist-renderer.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  g.mediaWiki = {
    util: { getUrl: (t: string) => '/wiki/' + String(t).replace(/ /g, '_') },
    config: { get: () => 'Rinu' },
  };
  g.jQuery = function () { return undefined; };
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts');
});

const R = () => g.SonglistRenderer;

describe('SonglistRenderer owner matching (mirrors the Lua tests)', () => {
  it.each([
    ['[[Rinu]]', 'Rinu', true],
    ['rinu', 'Rinu', true],
    ['[[Light_Akarui|Akarui Light]]', 'Light Akarui', true],
    ['[[Light Akarui|Akarui Light]]', 'Akarui Light', true],
    ['[[Light Akarui{{!}}Akarui Light]]', 'Akarui Light', true],
    ['Jel', 'Rinu', false],
    ['[[Rinu-chan]]', 'Rinu', false],
    ['', '', false],
  ])('isOwnerArtist(%j, %j) is %s', (artist, owner, expected) => {
    expect(R().isOwnerArtist(artist, owner)).toBe(expected);
  });

  it('takes the owner from the first path segment', () => {
    expect(R().ownerOf('Rinu/Songs/songs.json')).toBe('Rinu');
  });
});

describe('SonglistRenderer cells', () => {
  it('renders only the links a song has', () => {
    const html = R().renderLinks({ youtube_id: 'N2oCvXq3rOc' });
    expect(html).toContain('youtu.be/N2oCvXq3rOc');
    expect(html).not.toContain('dead-icon-link');
    expect(html).not.toContain('uw-nicovideo');
  });

  it('puts the links right after the title, before the translation', () => {
    const html = R().renderTitle({ title: 'Kilmer', title_translation: 'K', youtube_id: 'N2oCvXq3rOc' });
    expect(html.indexOf('youtu.be')).toBeLessThan(html.indexOf('(K)'));
  });

  it('drops the owner from featured chips', () => {
    const html = R().renderDetails({ featured_artists: ['Rinu', '[[Root]]'] }, 'Rinu');
    expect((html.match(/orikyoku-badge__featuring/g) || []).length).toBe(1);
    expect(html).toContain('>Root</a>');
  });

  it('is empty when there is nothing to say', () => {
    expect(R().renderDetails({}, 'Rinu')).toBe('');
  });

  it('shows the status text, like the Lua list', () => {
    expect(R().renderDetails({ status: 'unlisted' }, 'Rinu')).toBe('<b>(Unlisted)</b>');
  });

  it('shows no date for an unknown date but sorts it last', () => {
    expect(R().renderDate({ upload_date: 'N/A' }, 'display')).toBe('');
    expect(R().renderDate({ upload_date: 'N/A' }, 'sort')).toBe('9999-12-31');
    expect(R().renderDate({ upload_date: '2020-05-05' }, 'display')).toBe('2020-05-05');
  });
});

describe('SonglistRenderer options', () => {
  const $table = (inViews: boolean) => ({
    attr: () => 'Rinu/Songs/songs.json',
    closest: () => ({ length: inViews ? 1 : 0 }),
  });

  it('gives four columns inside the views block', () => {
    expect(R().getOptions($table(true)).columns).toHaveLength(4);
  });

  it('keeps the six legacy columns for old markup', () => {
    expect(R().getOptions($table(false)).columns).toHaveLength(6);
  });

  it('offers an All page size', () => {
    expect(R().getOptions($table(true)).lengthMenu).toEqual([[25, 50, 100, -1], [25, 50, 100, 'All']]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm run tests -- dev-utils/gadget-test/songlist-renderer.test.ts`
Expected: FAIL, `R().isOwnerArtist is not a function`.

- [ ] **Step 3: Add the helpers**

In `SonglistRenderer.ts`, directly above `(window as any).SonglistRenderer = {`, add:

```ts
    // ── Page owner ───────────────────────────────────────────────────────
    // Mirrors isOwnerArtist() in Module:SonglistFromJson, so the list and
    // the table hide the same names.
    function normName(s: any) {
        return String(s || '').replace(/_/g, ' ').trim().toLowerCase();
    }

    function ownerOf(jsonPage: any) {
        return String(jsonPage || '').split('/')[0] || '';
    }

    function isOwnerArtist(artist: any, owner: any) {
        const o = normName(owner);
        if (!o) return false;
        const s = String(artist || '').replace(/\{\{!\}\}/g, '|');
        const m = /^\s*\[\[([^\]|]+)\|?([^\]]*)\]\]\s*$/.exec(s);
        if (m) return normName(m[1]) === o || (m[2] !== '' && normName(m[2]) === o);
        return normName(s) === o;
    }

    // ── Cells ────────────────────────────────────────────────────────────
    // Links for the sites the song has. Missing sites are left out rather
    // than shown as grey icons.
    function renderLinks(row: any) {
        const parts = [];
        if (row.youtube_id) {
            const id = escapeHtml(row.youtube_id);
            parts.push(`<span class="video-link yt-link" data-yt-id="${id}" style="color:#d20438"><abbr class="no-external" title="&nbsp;${id}"><a href="https://youtu.be/${id}" target="_blank" rel="noopener noreferrer" style="color: inherit;"><i class="fa-brands fa-youtube"></i></a></abbr></span>`);
        }
        if (row.niconico_id) {
            const id = escapeHtml(row.niconico_id);
            parts.push(`<abbr class="no-external" title="&nbsp;${id}"><span class="nnd-link" data-nnd-id="${id}"><a href="https://www.nicovideo.jp/watch/${id}" target="_blank" rel="noopener noreferrer" style="color: var(--primary-color);"><i class="uw-icon uw-nicovideo uw-lg"></i></a></span></abbr>`);
        }
        if (row.bilibili_id) {
            const id = escapeHtml(row.bilibili_id);
            parts.push(`<abbr class="no-external" title="&nbsp;${id}"><a href="https://www.bilibili.com/video/${id}/" target="_blank" rel="noopener noreferrer" style="color: #74C0FC;"><i class="fa-brands fa-bilibili"></i></a></abbr>`);
        }
        (row.other_services || []).forEach(function (svc: any) {
            parts.push(renderOtherService(svc));
        });
        return parts.join('');
    }

    function renderTitle(row: any) {
        let s = `<span class="slcrud-title-text">${parseWikiMarkup(row.title || '(untitled)')}</span>`;
        if (row.version) s += `&#160;<small>-${escapeHtml(row.version)} ver.-</small>`;
        const links = renderLinks(row);
        if (links) s += ` <span class="sl-links">${links}</span>`;
        if (row.title_translation) s += `<br/><small>(${escapeHtml(row.title_translation)})</small>`;
        if (row.title_note) s += `<br/><small>${escapeHtml(row.title_note)}</small>`;
        return s;
    }

    const STATUS_TEXT: Record<string, string> = {
        community_only: '(Community only)',
        unlisted: '(Unlisted)',
        defunct: '(Defunct link)',
    };

    // Featured chips (owner left out) on their own line, then the badges
    // and notes. Empty string when there is nothing to show.
    function renderDetails(row: any, owner: any) {
        const out = [];
        const feat = (row.featured_artists || []).filter(function (a: any) {
            return a && !isOwnerArtist(a, owner);
        });
        if (feat.length) {
            out.push('<div class="sl-feat">' + feat.map(function (a: any) {
                return `<span class="orikyoku-badge__featuring">${parseWikiMarkup(a)}</span>`;
            }).join('') + '</div>');
        }

        const parts = [];
        if (row.is_original) {
            parts.push('<span class="orikyoku-badge">✨Original</span>');
            (row.orikyoku_with || []).forEach(function (w: any) {
                if (w) parts.push(`<span class="orikyoku-badge__with">${parseWikiMarkup(w)}</span>`);
            });
        }
        // Must stay byte-identical to Template:Self cover (see renderMediaBadge).
        if (row.is_self_cover) parts.push('<span class="self-cover-badge select-none">🔁Self-cover</span>');
        (row.notes || []).forEach(function (n: any) {
            if (!n) return;
            const r = parseWikiMarkup(n);
            // {{UT}}/{{YTB}} etc. already emit their own (parentheses).
            parts.push(/^\(.*\)$/.test(r) ? r : `(${r})`);
        });
        if ((row.deleted_sites && row.deleted_sites.length > 0) || row.status === 'deleted') {
            parts.push(renderMediaBadge('deleted', row.deleted_sites));
        }
        if ((row.privated_sites && row.privated_sites.length > 0) || row.status === 'private') {
            parts.push(renderMediaBadge('privated', row.privated_sites));
        }
        if (STATUS_TEXT[row.status]) parts.push(`<b>${STATUS_TEXT[row.status]}</b>`);
        if (parts.length) out.push(parts.join('<br/>'));
        return out.join('');
    }

    // Blank for an unknown date; sorts by the shared key so unknown dates
    // go last, as in the list.
    function renderDate(row: any, type: any) {
        const key = (window as any).SonglistSchema.dateSortKey(row);
        if (type === 'sort' || type === 'type') return key;
        return key === '9999-12-31' ? '' : escapeHtml(row.upload_date);
    }
```

- [ ] **Step 4: Replace the exported object**

Replace the whole `(window as any).SonglistRenderer = { ... };` statement with the following. In `legacyColumns()`, the array is the existing `columns: [ ... ]` array, cut and pasted unchanged.

```ts
    // The six columns of the pre-views template. Pages whose HTML predates
    // the views markup still carry six <th>; giving them four columns would
    // make DataTables throw. Delete once every page has been re-parsed.
    function legacyColumns() {
        return [
            // ← paste the existing six column objects here, unchanged
        ];
    }

    function viewColumns(owner: any) {
        return [
            {
                data: null,
                render: (_data: any, _type: any, _row: any, meta: any) => meta.row + 1
            },
            {
                data: 'title',
                render: (_data: any, _type: any, row: any) => renderTitle(row)
            },
            {
                data: null,
                orderable: false,
                render: (_data: any, _type: any, row: any) => renderDetails(row, owner)
            },
            {
                data: 'upload_date',
                className: 'sl-date',
                render: (_data: any, type: any, row: any) => renderDate(row, type)
            }
        ];
    }

    (window as any).SonglistRenderer = {
        parseWikiMarkup: parseWikiMarkup,
        renderMediaBadge: renderMediaBadge,
        renderOtherService: renderOtherService,
        isOwnerArtist: isOwnerArtist,
        ownerOf: ownerOf,
        renderLinks: renderLinks,
        renderTitle: renderTitle,
        renderDetails: renderDetails,
        renderDate: renderDate,
        getOptions: function ($table: any) {
            let jsonPage = $table.attr('data-json');
            if (!jsonPage) {
                const root = (mw.config.get('wgTitle') || '').split('/')[0];
                jsonPage = root + '/Songs/songs.json';
            }
            const ajax = {
                url: mw.util.getUrl(jsonPage, { action: 'raw', ctype: 'application/json' }),
                dataSrc: ''
            };

            if (!$table.closest('.songlist-views').length) {
                return { ajax: ajax, columns: legacyColumns() };
            }

            return {
                ajax: ajax,
                lengthMenu: [[25, 50, 100, -1], [25, 50, 100, 'All']],
                // The toolbar (SonglistToolbar) brings its own search box.
                layout: {
                    topStart: null,
                    topEnd: null,
                    bottomStart: ['info', 'pageLength'],
                    bottomEnd: 'paging'
                },
                language: {
                    info: '_START_–_END_ of _TOTAL_',
                    infoEmpty: 'No songs',
                    infoFiltered: '(filtered from _MAX_)',
                    lengthMenu: 'Show _MENU_',
                    zeroRecords: 'No matching songs',
                    emptyTable: 'No songs yet',
                    paginate: { first: 'First', last: 'Last', next: 'Next', previous: 'Previous' }
                },
                columns: viewColumns(ownerOf(jsonPage))
            };
        }
    };
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `pnpm run tests -- dev-utils/gadget-test/songlist-renderer.test.ts`
Expected: PASS, 18 tests.

- [ ] **Step 6: Typecheck**

Run: `pnpm run typecheck`
Expected: no errors in `SonglistRenderer.ts` or the new test file. Errors in unrelated files that were already there before this branch are not this task's concern; compare with `git stash; pnpm run typecheck; git stash pop` if unsure.

- [ ] **Step 7: Commit**

```bash
git add src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts dev-utils/gadget-test/songlist-renderer.test.ts
git commit -m "feat(songlist): four-column table renderer with owner hidden"
```

---

### Task 8: DataTables helper hooks

**Files:**
- Modify: `src/gadgets/core/datatables/datatables-helper.ts:977` and the hooks at the end

- [ ] **Step 1: No column toggles on song lists**

Change

```ts
      if (INLINE_COLUMN_TOGGLES) {
        renderInlineColumnToggles($table, dataTable);
      }
```

to

```ts
      // Song lists have four columns and nothing worth hiding.
      if (INLINE_COLUMN_TOGGLES && !isSonglist) {
        renderInlineColumnToggles($table, dataTable);
      }
```

- [ ] **Step 2: Add the `datatables.init` hook**

Change

```ts
  mw.hook('wikipage.content').add(handleContent);
```

to

```ts
  mw.hook('wikipage.content').add(handleContent);
  // Sets up tables that were left out at page load, e.g. the song-list table
  // that SonglistViewSwitch opens on demand. Unlike re-firing
  // wikipage.content, this does not re-run every other gadget on the block.
  mw.hook('datatables.init').add(handleContent);
```

- [ ] **Step 3: Build**

Run: `pnpm run build`
Expected: succeeds.

- [ ] **Step 4: Commit**

```bash
git add src/gadgets/core/datatables/datatables-helper.ts
git commit -m "feat(datatables): datatables.init hook; no colvis on song lists"
```

---

### Task 9: View switcher

**Files:**
- Create: `src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts`
- Create: `dev-utils/gadget-test/songlist-viewswitch.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;
const fired: unknown[] = [];

beforeAll(() => {
  g.mediaWiki = {
    hook: (name: string) => ({
      add: () => undefined,
      fire: (arg: unknown) => { if (name === 'datatables.init') fired.push(arg); },
    }),
  };
  g.jQuery = (x: unknown) => x;
  require('../../src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts');
});

const S = () => g.SonglistViewSwitch;

function page(): { block: HTMLElement; heading: HTMLElement } {
  document.body.innerHTML = `
    <section class="citizen-section">
      <div class="mw-heading citizen-section-heading"><h2>Songs</h2>
        <button class="citizen-section-toggle"></button></div>
      <div class="citizen-section-body">
        <div class="songlist-views">
          <div class="songlist-view-list"></div>
          <div class="songlist-view-table"><table class="songlist-dt dt-songlist-X"></table></div>
        </div>
      </div>
    </section>`;
  return {
    block: document.querySelector('.songlist-views') as HTMLElement,
    heading: document.querySelector('.citizen-section-heading') as HTMLElement,
  };
}

beforeEach(() => { localStorage.clear(); fired.length = 0; });

describe('SonglistViewSwitch preference', () => {
  it('defaults to list', () => {
    expect(S().readView()).toBe('list');
  });
  it('reads a stored table', () => {
    localStorage.setItem('songlist-view', 'table');
    expect(S().readView()).toBe('table');
  });
  it('ignores an invalid value', () => {
    localStorage.setItem('songlist-view', 'grid');
    expect(S().readView()).toBe('list');
  });
});

describe('SonglistViewSwitch init', () => {
  it('puts the switcher in the section heading, before the toggle', () => {
    const { block, heading } = page();
    S().init(block);
    const sw = heading.querySelector('.slviews-switch');
    expect(sw).not.toBeNull();
    expect(sw!.nextElementSibling!.classList.contains('citizen-section-toggle')).toBe(true);
  });

  it('starts on the list and does not set up the table', () => {
    const { block } = page();
    S().init(block);
    expect(block.classList.contains('songlist-views--table')).toBe(false);
    expect(block.querySelector('table')!.classList.contains('datatable')).toBe(false);
    expect(fired).toHaveLength(0);
  });

  it('opens the table on click, sets it up once, and remembers it', () => {
    const { block, heading } = page();
    S().init(block);
    const tableBtn = heading.querySelector('[data-view="table"]') as HTMLElement;
    tableBtn.click();
    tableBtn.click();
    expect(block.classList.contains('songlist-views--table')).toBe(true);
    expect(block.querySelector('table')!.classList.contains('datatable')).toBe(true);
    expect(fired).toHaveLength(1);
    expect(localStorage.getItem('songlist-view')).toBe('table');
    expect(tableBtn.getAttribute('aria-checked')).toBe('true');
  });

  it('starts on the table when that was stored', () => {
    localStorage.setItem('songlist-view', 'table');
    const { block } = page();
    S().init(block);
    expect(block.classList.contains('songlist-views--table')).toBe(true);
  });

  it('does not let the click reach the heading (Citizen collapses on heading clicks)', () => {
    const { block, heading } = page();
    S().init(block);
    let reached = false;
    heading.addEventListener('click', () => { reached = true; });
    (heading.querySelector('[data-view="table"]') as HTMLElement).click();
    expect(reached).toBe(false);
  });

  it('falls back to the top of the block when there is no section heading', () => {
    document.body.innerHTML = '<div class="songlist-views"><div class="songlist-view-list"></div></div>';
    const block = document.querySelector('.songlist-views') as HTMLElement;
    S().init(block);
    expect(block.firstElementChild!.classList.contains('slviews-switch--inline')).toBe(true);
  });

  it('runs only once per block', () => {
    const { block, heading } = page();
    S().init(block);
    S().init(block);
    expect(heading.querySelectorAll('.slviews-switch')).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm run tests -- dev-utils/gadget-test/songlist-viewswitch.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistViewSwitch
 * Draws the List | Table switcher for each {{SonglistTable}} block and
 * remembers the reader's choice. The list is in the page HTML and shows by
 * default. The table is set up only the first time a reader opens it:
 * this adds the `datatable` class and fires mw.hook('datatables.init'),
 * which datatables-helper listens to. Not used on phones.
 */
(function ($, mw) {
    'use strict';

    const STORE_KEY = 'songlist-view';
    const VIEWS = ['list', 'table'];
    const OPTIONS = [
        ['list', 'fa-list', 'List'],
        ['table', 'fa-table', 'Table'],
    ];

    function readView(): string {
        try {
            const v = window.localStorage.getItem(STORE_KEY);
            return v && VIEWS.indexOf(v) !== -1 ? v : 'list';
        } catch (_e) {
            return 'list';
        }
    }

    function writeView(view: string) {
        try {
            window.localStorage.setItem(STORE_KEY, view);
        } catch (_e) {
            // Private mode: the switcher still works, it just forgets.
        }
    }

    function isMobile() {
        return document.body.classList.contains('mw-mf') ||
            document.body.classList.contains('is-mobile-device');
    }

    function buildSwitcher(): HTMLElement {
        const group = document.createElement('div');
        group.className = 'slviews-switch';
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', 'Song list view');
        OPTIONS.forEach(function (o) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'slviews-switch__opt';
            b.setAttribute('role', 'radio');
            b.dataset.view = o[0];
            b.innerHTML = '<i class="fa-solid ' + o[1] + '" aria-hidden="true"></i><span>' + o[2] + '</span>';
            group.appendChild(b);
        });
        return group;
    }

    // At the end of the heading of the section that holds the block, before
    // Citizen's collapse toggle. A second block in the same section, or a
    // block with no section heading, gets the switcher at its own top.
    function placeSwitcher(block: HTMLElement, sw: HTMLElement) {
        const section = block.closest('.citizen-section');
        const heading = section && Array.prototype.find.call(section.children, function (el: Element) {
            return el.classList.contains('citizen-section-heading');
        }) as HTMLElement | undefined;
        if (heading && !heading.querySelector('.slviews-switch')) {
            heading.insertBefore(sw, heading.querySelector('.citizen-section-toggle'));
            return;
        }
        sw.classList.add('slviews-switch--inline');
        block.insertBefore(sw, block.firstChild);
    }

    function openTable(block: HTMLElement) {
        const table = block.querySelector('table.songlist-dt');
        if (!table || table.classList.contains('datatable')) return;
        table.classList.add('datatable');
        mw.hook('datatables.init').fire($(block));
    }

    function setView(block: HTMLElement, sw: HTMLElement, view: string, focus: boolean) {
        block.classList.toggle('songlist-views--table', view === 'table');
        Array.prototype.forEach.call(sw.querySelectorAll('.slviews-switch__opt'), function (b: HTMLElement) {
            const on = b.dataset.view === view;
            b.setAttribute('aria-checked', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
            if (on && focus) b.focus();
        });
        if (view === 'table') openTable(block);
    }

    function init(block: HTMLElement) {
        if (block.dataset.slviews) return;
        block.dataset.slviews = '1';

        const sw = buildSwitcher();
        placeSwitcher(block, sw);

        // Citizen collapses a section when its heading is clicked; keep the
        // switcher's clicks and keys to itself.
        sw.addEventListener('click', function (e) {
            e.stopPropagation();
            const b = (e.target as HTMLElement).closest('.slviews-switch__opt') as HTMLElement | null;
            if (!b || !b.dataset.view) return;
            writeView(b.dataset.view);
            setView(block, sw, b.dataset.view, false);
        });
        sw.addEventListener('keydown', function (e) {
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key) === -1) return;
            e.preventDefault();
            e.stopPropagation();
            const next = block.classList.contains('songlist-views--table') ? 'list' : 'table';
            writeView(next);
            setView(block, sw, next, true);
        });

        setView(block, sw, readView(), false);
    }

    function processContent($content: any) {
        if (isMobile()) return;
        $content.find('.songlist-views').each(function (this: HTMLElement) {
            init(this);
        });
    }

    (window as any).SonglistViewSwitch = {
        STORE_KEY: STORE_KEY,
        readView: readView,
        writeView: writeView,
        init: init,
    };

    mw.hook('wikipage.content').add(processContent);
})(jQuery, mediaWiki);

export {};
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `pnpm run tests -- dev-utils/gadget-test/songlist-viewswitch.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts dev-utils/gadget-test/songlist-viewswitch.test.ts
git commit -m "feat(songlist): List | Table switcher with a remembered choice"
```

---

### Task 10: Reader toolbar

**Files:**
- Create: `src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts`
- Create: `dev-utils/gadget-test/songlist-toolbar.test.ts`

The type filter and its per-page memory move here from `SonglistCRUD.ts`, unchanged in behavior, so every reader gets them. Editors' buttons go into the toolbar's end slot (Task 11).

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  g.jQuery = () => ({ on: () => undefined });
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts');
});

const T = () => g.SonglistToolbar;

describe('SonglistToolbar type filter', () => {
  const cover = { title: 'A' };
  const original = { is_original: true };
  const selfCover = { is_self_cover: true };
  const stream = { song_type: 'stream' };
  const deleted = { deleted_sites: ['yt'] };
  const privated = { status: 'private' };

  it('lets everything through on All', () => {
    [cover, original, stream, deleted].forEach((r) => expect(T().matchesType(r, 'all')).toBe(true));
  });
  it('Covered means none of the other kinds', () => {
    expect(T().matchesType(cover, 'covered')).toBe(true);
    [original, selfCover, stream, deleted, privated].forEach((r) =>
      expect(T().matchesType(r, 'covered')).toBe(false));
  });
  it.each([
    ['original', original], ['self-cover', selfCover], ['stream', stream],
    ['deleted', deleted], ['privated', privated],
  ])('%s matches its own kind', (type, row) => {
    expect(T().matchesType(row, type)).toBe(true);
    expect(T().matchesType(cover, type)).toBe(false);
  });
  it('has the seven chips in order', () => {
    expect(T().TYPES.map((t: string[]) => t[0]))
      .toEqual(['all', 'covered', 'original', 'self-cover', 'stream', 'privated', 'deleted']);
  });
});

describe('SonglistToolbar years', () => {
  it('files a song under the year of its sort key', () => {
    expect(T().yearOf({ upload_date: 'nnd-2012-10-10, yt-2021-12-13' })).toBe('2012');
  });
  it('files unknown dates under Unknown', () => {
    expect(T().yearOf({ upload_date: 'N/A' })).toBe('Unknown');
  });
  it('lists years in data order without repeats', () => {
    const rows = [{ upload_date: '2020-01-01' }, { upload_date: '2020-02-01' }, { upload_date: '2021-01-01' }];
    expect(T().yearsOf(rows)).toEqual(['2020', '2021']);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm run tests -- dev-utils/gadget-test/songlist-toolbar.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistToolbar
 * One compact row above every song-list table, for every reader: search,
 * type chips and a year menu. Editors' Spreadsheet and Add song buttons
 * are added to its end slot by SonglistCRUD.
 *
 * Built on DataTables' init.dt, which for these AJAX tables fires once the
 * songs have loaded, so the year menu can be filled straight away.
 * Not used on phones (the table is never shown there).
 */
(function ($) {
    'use strict';

    const TYPES = [
        ['all', 'All'],
        ['covered', 'Covered'],
        ['original', 'Original'],
        ['self-cover', 'Self-cover'],
        ['stream', 'Stream'],
        ['privated', 'Privated'],
        ['deleted', 'Deleted'],
    ];

    // Remembered per songs.json page for this page view, so a table that is
    // rebuilt (viewport change) keeps its filter.
    const _typeMemory: Record<string, string> = {};

    function matchesType(row: any, type: string): boolean {
        if (type === 'all') return true;
        const isDeleted = (row.deleted_sites && row.deleted_sites.length > 0) || row.status === 'deleted';
        const isPrivated = (row.privated_sites && row.privated_sites.length > 0) || row.status === 'private';
        const isOriginal = !!row.is_original;
        const isSelfCover = !!row.is_self_cover;
        const isStream = row.song_type === 'stream';
        switch (type) {
            case 'deleted': return isDeleted;
            case 'privated': return isPrivated;
            case 'original': return isOriginal;
            case 'self-cover': return isSelfCover;
            case 'stream': return isStream;
            case 'covered': return !isOriginal && !isSelfCover && !isDeleted && !isPrivated && !isStream;
            default: return true;
        }
    }

    // Same rule as yearLabel() in Module:SonglistFromJson.
    function yearOf(row: any): string {
        const key = (window as any).SonglistSchema.dateSortKey(row);
        if (key === '9999-12-31') return 'Unknown';
        const m = /^(\d{4})/.exec(key);
        return m ? m[1] : key;
    }

    function yearsOf(rows: any[]): string[] {
        const out: string[] = [];
        rows.forEach(function (r) {
            const y = yearOf(r);
            if (out.indexOf(y) === -1) out.push(y);
        });
        return out;
    }

    function isMobile() {
        return document.body.classList.contains('mw-mf') ||
            document.body.classList.contains('is-mobile-device');
    }

    function build($table: any) {
        if ($table.data('sltoolbar')) return;
        $table.data('sltoolbar', true);

        const dt = $table.DataTable();
        const jsonPage = $table.attr('data-json') || '';
        const state = { type: _typeMemory[jsonPage] || 'all', year: 'all' };

        const searchFn = function (settings: any, _data: any, _index: any, rowData: any) {
            if (settings.nTable !== $table[0]) return true;
            if (!matchesType(rowData, state.type)) return false;
            return state.year === 'all' || yearOf(rowData) === state.year;
        };
        ($.fn as any).dataTable.ext.search.push(searchFn);

        const $search = $('<input type="search" class="sltb-search" placeholder="Search songs" aria-label="Search songs">');
        const $chips = $('<div class="sltb-types" role="radiogroup" aria-label="Song type">');
        TYPES.forEach(function (t) {
            $chips.append($('<button type="button" class="sltb-chip" role="radio">')
                .attr('data-type', t[0]).text(t[1]));
        });
        const $year = $('<select class="sltb-year" aria-label="Year">');
        const $end = $('<div class="sltb-end">');
        const $bar = $('<div class="sltb">').append($search, $chips, $year, $end);
        $table.closest('.dt-container').before($bar);

        let yearKey = '';
        function fillYears() {
            const years = yearsOf(dt.rows().data().toArray());
            if (years.join('|') === yearKey) return;
            yearKey = years.join('|');
            $year.empty().append($('<option value="all">').text('All years'));
            years.forEach(function (y) { $year.append($('<option>').val(y).text(y)); });
            if (years.indexOf(state.year) === -1) state.year = 'all';
            $year.val(state.year);
        }

        function paintChips() {
            $chips.children().each(function (this: HTMLElement) {
                const on = this.getAttribute('data-type') === state.type;
                this.setAttribute('aria-checked', on ? 'true' : 'false');
                this.classList.toggle('is-on', on);
            });
        }

        fillYears();
        paintChips();

        $search.on('input', function (this: HTMLInputElement) {
            dt.search(this.value).draw();
        });
        $chips.on('click', '.sltb-chip', function (this: HTMLElement) {
            state.type = this.getAttribute('data-type') || 'all';
            _typeMemory[jsonPage] = state.type;
            paintChips();
            dt.draw();
        });
        $year.on('change', function (this: HTMLSelectElement) {
            state.year = this.value;
            dt.draw();
        });
        // An edit can add a new year; refresh the menu after each reload.
        $table.on('draw.dt', fillYears);

        $table.one('destroy.dt', function () {
            const i = ($.fn as any).dataTable.ext.search.indexOf(searchFn);
            if (i !== -1) ($.fn as any).dataTable.ext.search.splice(i, 1);
            $table.off('draw.dt', fillYears);
            $bar.remove();
            $table.removeData('sltoolbar').removeData('sltoolbarEnd');
        });

        if (state.type !== 'all') dt.draw();

        $table.data('sltoolbarEnd', $end);
        $table.trigger('sltoolbar:ready', [$end]);
    }

    (window as any).SonglistToolbar = {
        TYPES: TYPES,
        matchesType: matchesType,
        yearOf: yearOf,
        yearsOf: yearsOf,
    };

    if (isMobile()) return;

    $(document).on('init.dt', function (_e: any, settings: any) {
        const table = settings && settings.nTable;
        if (table && /(?:^|\s)dt-songlist-/.test(table.className)) build($(table));
    });
})(jQuery);

export {};
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `pnpm run tests -- dev-utils/gadget-test/songlist-toolbar.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts dev-utils/gadget-test/songlist-toolbar.test.ts
git commit -m "feat(songlist): reader toolbar with search, type chips and years"
```

---

### Task 11: Editor tools in `SonglistCRUD.ts`

**Files:**
- Modify: `src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts`

- [ ] **Step 1: Remove the filter memory**

Delete the line `    const _filterMemory = {};` (around line 44).

- [ ] **Step 2: Icon row actions**

Replace the `ACTION_CELL_HTML` definition in `injectActionsColumn` with:

```ts
        var ACTION_CELL_HTML = '<td class="slcrud-actions">' +
            '<button type="button" class="slcrud-icon-btn" data-action="edit" title="Edit song" aria-label="Edit song">' +
            '<i class="fa-solid fa-pen" aria-hidden="true"></i></button>' +
            '<button type="button" class="slcrud-icon-btn slcrud-icon-btn--danger" data-action="delete" title="Delete song" aria-label="Delete song">' +
            '<i class="fa-solid fa-trash" aria-hidden="true"></i></button>' +
            '</td>';
```

and in `refreshActionCells`, change

```ts
                $thead.append('<th class="slcrud-actions-header" style="width:110px;">Actions</th>');
```

to

```ts
                $thead.append('<th class="slcrud-actions-header" style="width:4em;"><span class="slcrud-sr">Actions</span></th>');
```

- [ ] **Step 3: Replace the filter and the old toolbar**

Delete from the comment line `        // ── Status filter ───` down to and including

```ts
        if (_restoredType !== 'all') {
            $table.DataTable().draw();
        }
```

and put in its place:

```ts
        // ── Editor tools ──────────────────────────────────────────────
        // Search, type and year live in SonglistToolbar, for every reader.
        // Editors add Spreadsheet and Add song to its end slot.
        const $toolbar = $('<div class="slcrud-editor-tools">').append(
            $('<button type="button" class="slcrud-btn slcrud-btn-sheet">⊞ Spreadsheet</button>'),
            $('<button type="button" class="slcrud-btn slcrud-btn-add">+ Add song</button>')
        );
        const $slot = $table.data('sltoolbarEnd');
        if ($slot) {
            $slot.append($toolbar);
        } else {
            $table.one('sltoolbar:ready', function (_e: any, $end: any) { $end.append($toolbar); });
        }
```

The Spreadsheet and Add handlers below it already bind through `$toolbar.on(...)`, so they keep working.

- [ ] **Step 4: Update the DOM fallback in `findSong`**

The table now has Title (1) and Date (3); links live in the title cell. Change

```ts
        // Extract Date (column 5) and Streaming HTML (column 2)
        const rowDate = $row.find('td').eq(5).text().trim();
        const streamHtml = $row.find('td').eq(2).html() || '';
```

to

```ts
        // Date is column 3; the link icons sit in the title cell (column 1).
        const rowDate = $row.find('td').eq(3).text().trim();
        const streamHtml = $tc.html() || '';
```

and in the same function change `(isUnknown(sDate) && rowDate === 'N/A')` to `(isUnknown(sDate) && rowDate === '')`.

- [ ] **Step 5: Refresh the list view after an edit**

In `refreshTable`, change

```ts
        var $currentMobile = $table.closest('.songlist-desktop').next('.songlist-mobile');
```

to

```ts
        // The list view in the views markup, or the hidden mobile list in
        // pages that predate it.
        var $views = $table.closest('.songlist-views');
        var listSelector = $views.length ? '.songlist-view-list' : '.songlist-mobile';
        var $currentMobile = $views.length
            ? $views.children('.songlist-view-list')
            : $table.closest('.songlist-desktop').next('.songlist-mobile');
```

and change `var $freshMobile = $parsed.find('.songlist-mobile').first();` to:

```ts
                var $freshMobile = $parsed.find(listSelector).first();
```

- [ ] **Step 6: Also start on `init.dt`**

A table opened from the switcher may be set up after `datatables.loaded` has already fired. Below `mw.hook('datatables.loaded').add(...)`, add:

```ts
    // Tables opened later (the song-list switcher) are set up after
    // datatables.loaded has fired; DataTables' own init event catches them.
    $(document).on('init.dt', function (_e: any, settings: any) {
        if (settings && settings.nTable) processContent($(settings.nTable).closest('.dt-container'));
    });
```

- [ ] **Step 7: Build and run all tests**

Run: `pnpm run build && pnpm run tests -- dev-utils/gadget-test dev-utils/lua-test`
Expected: build succeeds; all tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts
git commit -m "feat(songlist): editor tools join the reader toolbar; icon row actions"
```

---

### Task 12: Toolbar, switcher and action styles

**Files:**
- Modify: `src/gadgets/contents/SonglistCRUD/SonglistCRUD.less:1-49`

- [ ] **Step 1: Replace the TOOLBAR block**

Replace lines 1–49 (the `TOOLBAR` comment through the `.slcrud-filter-select:focus` rule) with:

```less
/* ══════════════════════════════════════════════════════════════════
   LIST | TABLE SWITCHER (SonglistViewSwitch)
   Sits at the end of the section heading, before Citizen's toggle.
   ══════════════════════════════════════════════════════════════════ */
.slviews-switch {
    display: inline-flex;
    flex: none;
    margin: 0 0.5em 0 auto;
    border: 1px solid var(--border-color-base, #a2a9b1);
    border-radius: 6px;
    overflow: hidden;
    font-size: 0.8125rem;
    font-weight: 400;
    line-height: 1.5;
    vertical-align: middle;
}

.slviews-switch--inline {
    float: right;
    margin: 0 0 0.5em 0.5em;
}

.slviews-switch__opt {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    padding: 0.2em 0.7em;
    border: 0;
    background: transparent;
    color: var(--color-subtle, #54595d);
    font: inherit;
    cursor: pointer;

    &:hover { background: var(--background-color-interactive-subtle, #f8f9fa); }

    &[aria-checked="true"] {
        background: var(--background-color-interactive, #eaecf0);
        color: var(--color-base, #202122);
    }

    &:focus-visible {
        outline: 2px solid var(--color-progressive, #36c);
        outline-offset: -2px;
    }
}

/* ══════════════════════════════════════════════════════════════════
   TABLE TOOLBAR (SonglistToolbar) — one compact row
   ══════════════════════════════════════════════════════════════════ */
.sltb {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5em;
    margin: 0 0 0.5em;
    font-size: 0.8125rem;
}

.sltb-search {
    height: 1.9em;
    width: 11em;
    padding: 0 0.5em;
    border: 1px solid var(--border-color-base, #a2a9b1);
    border-radius: 4px;
    background: var(--background-color-base, #fff);
    color: var(--color-base, #202122);
    font: inherit;
}

.sltb-types {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 2px;
}

.sltb-chip {
    padding: 0.1em 0.65em;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--color-subtle, #54595d);
    font: inherit;
    cursor: pointer;

    &:hover { background: var(--background-color-interactive-subtle, #f8f9fa); }

    &.is-on {
        background: var(--background-color-interactive, #eaecf0);
        color: var(--color-base, #202122);
    }
}

.sltb-year {
    height: 1.9em;
    padding: 0 1.4em 0 0.4em;
    border: 0;
    background: transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%23767676'/%3E%3C/svg%3E") no-repeat right 0.3em center;
    color: var(--color-base, #202122);
    font: inherit;
    -webkit-appearance: none;
    appearance: none;
    cursor: pointer;
}

.sltb-end {
    display: inline-flex;
    gap: 0.4em;
    margin-left: auto;
}

.sltb-end .slcrud-btn,
.sltb-end .slcrud-btn-add {
    padding: 0.15em 0.7em;
    font-size: inherit;
}

/* Footer: "1–50 of 246 · Show 50" and the page numbers, small. */
.songlist-view-table .dt-info,
.songlist-view-table .dt-length,
.songlist-view-table .dt-paging {
    font-size: 0.8125rem;
}

.songlist-view-table .dt-length select {
    height: 1.8em;
    padding: 0 0.3em;
    font-size: inherit;
}

.songlist-view-table .dt-layout-cell.dt-start {
    display: flex;
    align-items: center;
    gap: 0.75em;
}

.songlist-view-table td.sl-date,
.songlist-view-table th.dt-type-date {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.songlist-dt .sl-feat { margin-bottom: 2px; }
.songlist-dt .sl-links { white-space: nowrap; }
```

- [ ] **Step 2: Replace the actions cell styles**

Replace the `.slcrud-actions` and `.slcrud-actions-header` rules (the "ACTIONS COLUMN CELL" block) with:

```less
/* ══════════════════════════════════════════════════════════════════
   ACTIONS COLUMN CELL — icons that show on row hover or focus
   ══════════════════════════════════════════════════════════════════ */
.slcrud-actions {
    white-space: nowrap;
    text-align: right;
}

.slcrud-actions-header { text-align: right !important; }

.slcrud-icon-btn {
    padding: 0.2em 0.35em;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--color-subtle, #54595d);
    cursor: pointer;
    opacity: 0;

    &:hover {
        background: var(--background-color-interactive-subtle, #f8f9fa);
        color: var(--color-base, #202122);
    }

    &:focus-visible {
        opacity: 1;
        outline: 2px solid var(--color-progressive, #36c);
    }
}

.slcrud-icon-btn--danger:hover { color: #d33; }

.songlist-dt tbody tr:hover .slcrud-icon-btn,
.songlist-dt tbody tr:focus-within .slcrud-icon-btn {
    opacity: 1;
}

/* No hover on touch screens: always show them. */
@media (hover: none) {
    .slcrud-icon-btn { opacity: 1; }
}

.slcrud-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
```

- [ ] **Step 3: Build**

Run: `pnpm run build`
Expected: succeeds.

- [ ] **Step 4: Commit**

```bash
git add src/gadgets/contents/SonglistCRUD/SonglistCRUD.less
git commit -m "style(songlist): switcher, compact toolbar, hover row actions"
```

---

### Task 13: Register the new scripts

**Files:**
- Modify: `src/gadgets/gadgets-definition.yaml` (the `SonglistCRUD` entry)

- [ ] **Step 1: Edit the entry**

Change the `SonglistCRUD` entry's `description` and `code` to:

```yaml
    SonglistCRUD:
      description: "List | Table views for {{SonglistTable}} (switcher, reader toolbar) and Add / Edit / Delete controls for editors, reading and writing <Artist>/Songs/songs.json via the MediaWiki API. Bundles SonglistSchema (the songs.json entry shape) and SonglistRenderer (client-side rendering)."
      authors:
        - Ark
      code:
        - SonglistSchema.ts
        - SonglistRenderer.ts
        - SonglistViewSwitch.ts
        - SonglistToolbar.ts
        - SonglistCRUD.ts
        - SonglistCRUD.less
```

Leave `resourceLoader` as it is. Schema must stay before Toolbar and Renderer, since both call `SonglistSchema.dateSortKey`.

- [ ] **Step 2: Build and check the output**

Run: `pnpm run build`
Expected: succeeds; `dist/` contains `SonglistViewSwitch.js` and `SonglistToolbar.js`, and the generated `gadgets-definition.wikitext` line for SonglistCRUD lists them in that order.

- [ ] **Step 3: Commit**

```bash
git add src/gadgets/gadgets-definition.yaml
git commit -m "chore(gadgets): register SonglistViewSwitch and SonglistToolbar"
```

---

### Task 14: Full verification

- [ ] **Step 1: All tests**

Run: `pnpm run tests`
Expected: all suites pass, including the existing ones.

- [ ] **Step 2: Typecheck**

Run: `pnpm run typecheck`
Expected: no new errors in the files this plan touched.

- [ ] **Step 3: Build**

Run: `pnpm run build`
Expected: succeeds; the `no-control-chars` plugin raises nothing.

- [ ] **Step 4: Spec check**

Read `docs/superpowers/specs/2026-12-17-songlist-views-design.md` once more and tick each Decisions row against the code. Known, intended gap: the list shows YouTube, NicoNico and Bilibili links only, as it does today; other services (SoundCloud, Spotify…) stay table-only.

---

### Task 15: Deploy and check on the wiki (needs the user's go-ahead)

Deploying edits the live wiki. Ask the user before each `--write`, `--purge` and `sync`.

- [ ] **Step 1: Sync the gadgets first**

Run: `pnpm run sync -- --summary "Song list: list and table views"`
Expected: SonglistCRUD, SonglistMobile and datatables-helper pages saved, no failures. Old-markup pages keep working: the renderer gives them the six legacy columns and the toolbar.

- [ ] **Step 2: Save the module and template, then purge**

Run: `node dev-sync/deploy-songlist-views.ts --write --purge`
Expected: both pages saved; `purged N pages` with N around 50.

- [ ] **Step 3: Desktop checks** (light and dark theme each), on Ameno Kosame, Rinu, Jel and Hakka Mitsuki:
  - The list shows first; the switcher sits in the section heading; clicking it does not collapse the section.
  - Nothing overlaps the infobox in either view; table view has no gap above the rows.
  - Rinu's list scrolls inside a box with the year chips above it; a year chip scrolls the box; Ctrl+F finds a song deep inside the box (Chrome and Firefox).
  - "We Are!" shows its featured artists as soft-tint chips on a second line, without Rinu.
  - Switching to Table loads it once; the choice survives a reload and another artist page.
  - Type chips, Year menu and search filter the table; "Show All" lists every song.
  - Signed in: Spreadsheet and Add song sit at the right end of the toolbar; edit and delete icons appear on row hover and hit the right song after sorting by date and filtering by type.
  - Printing Rinu's page (print preview) shows the whole list.

- [ ] **Step 4: Phone checks** (built-in browser mobile preset, Citizen; and Minerva with `?useformat=mobile`):
  - List only, no switcher, no scroll box, numbers visible, link icons in their own column with large tap targets.

- [ ] **Step 5: Push the branch**

Ask the user, then: `git push -u origin feat/songlist-views`.
