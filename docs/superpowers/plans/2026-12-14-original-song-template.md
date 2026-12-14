# Original Song Template Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `{{OriginalSong}}`, a hero header for utaite original-song pages (titles, singers with member photos and colors, credits, release, links, views, PV or cover), backed by `Module:OriginalSong`, TemplateStyles and a Bucket.

**Architecture:** A Lua module renders one complete header block. Its pure helpers (title defaults, credit merging, date/view formatting, singer selection) are plain Lua tested under Jest through `dev-utils/lua-test/lua-harness.ts`. The member chips, group data and member color variables come from `Module:ColorCodedLyrics`, which gains exported helpers without changing behavior. Styling is one TemplateStyles sheet. Spec: `docs/superpowers/specs/2026-12-14-original-song-template-design.md`.

**Tech Stack:** Scribunto Lua, TemplateStyles (+ TemplateStylesExtender), EmbedVideo (`#ev`), WikiSEO (`#seo`), Bucket (`mw.bucket`), Jest + fengari harness, mwn for saving pages.

---

## Background the implementer needs

- **Repo ↔ wiki:** `wiki/modules/X.lua` mirrors `Module:X`; `wiki/templates/X.wikitext` mirrors `Template:X`; `wiki/templates/X/styles.css.css` mirrors `Template:X/styles.css`. Pages are saved with mwn and the credentials in `.env` (`WIKI_API_URL`, `BOT_USERNAME`, `BOT_PASSWORD`). Never print `.env` values.
- **Parse oracle (no save needed):** POST `https://utaite.wiki/w/api.php` with `action=parse&contentmodel=wikitext&title=<page>&prop=text|parsewarnings&format=json&formatversion=2&text=<wikitext>`. For CSS: `contentmodel=sanitized-css&prop=parsewarnings` returns every declaration TemplateStyles would reject; `[]` means it saves.
- **Lua harness limits:** the stub `mw` has only `mw.text.trim`, `mw.ustring.find/sub`, `mw.title.getCurrentTitle()` (`rootText`, `namespace`). No `require`, `mw.html`, `mw.loadData`. So: no `require` at the module's top level, and every `_helper` uses plain Lua string functions plus `mw.text.trim`.
- **`mw.loadData` tables** don't work with `#` or the `table` library: iterate with `ipairs`, copy into a plain table before `table.concat`.
- **Parsoid rule (user requirement):** no Variables extension (`#var`, `VariablesLua`), no unbalanced output.
- **Line endings:** the repo has `core.autocrlf=true` and no `.gitattributes`; `git status` shows ~100 phantom modified files. Stage files **by path only**; never `git add -A`.
- **Test command:** `npx jest <path>` (Windows, Git Bash). Type-check: `npx tsc --noEmit -p .` (one pre-existing error in `dev-sync/sync.ts` line 1 is not ours).
- Work happens on branch `feat/original-song-template` (already created; the spec is committed there).

## File map

| File | Responsibility |
|---|---|
| `wiki/modules/ColorCodedLyrics.lua` (modify) | Export `_groupName`, `_loadGroup`, `_iconFor`, `_addMember`, `_styles` for reuse |
| `wiki/modules/OriginalSong.lua` (create) | Pure helpers + header rendering + `main` (SEO, DISPLAYTITLE, Bucket, categories) |
| `dev-utils/lua-test/original-song.test.ts` (create) | Jest tests for the pure helpers |
| `wiki/templates/OriginalSong/styles.css.css` (create) | Header layout and theming |
| `wiki/templates/OriginalSong.wikitext` (create) | `{{#invoke:OriginalSong|main}}` |
| `wiki/templates/OriginalSong/doc.wikitext` (create) | Usage, examples, TemplateData |
| `wiki/buckets/Original songs.json` (create) | `Bucket:Original songs` schema |
| `dev-sync/deploy-original-song.ts` (create) | Dry-run-by-default saver for the pages above |

---

### Task 1: Export reusable helpers from Module:ColorCodedLyrics

**Files:**
- Modify: `wiki/modules/ColorCodedLyrics.lua` (end of file, before `return p`)

- [ ] **Step 1: Record the module's current output**

Run (Git Bash, repo root):

```bash
A="UtaiteWikiInterfaceCode-sync/1.0"
for t in '{{#invoke:ColorCodedLyrics|legend|SIXFONIA}}' '{{#invoke:ColorCodedLyrics|main|SIXFONIA|names=yes}}'; do
  curl -s -A "$A" --data-urlencode "text=$t" --data "action=parse&contentmodel=wikitext&title=SIXFONIA/Songs/T&prop=text&disablelimitreport=1&format=json&formatversion=2" https://utaite.wiki/w/api.php
done > /tmp/ccl-before.json
wc -c /tmp/ccl-before.json
```

Expected: a non-zero byte count (two JSON parse results).

- [ ] **Step 2: Add the exports**

In `wiki/modules/ColorCodedLyrics.lua`, replace the final line `return p` with:

```lua
-- Shared with Module:OriginalSong, so the song header's singer chips use the same
-- group data, colors and per-page photo overrides as the legend and the tooltip.
p._groupName = groupName
p._loadGroup = loadGroup
p._iconFor = iconFor
p._addMember = addMember
p._styles = styles

return p
```

- [ ] **Step 3: Save the module to the wiki and confirm the output is unchanged**

```bash
node --input-type=module -e "
import { Mwn } from 'mwn'; import { readFileSync } from 'node:fs';
process.loadEnvFile('.env');
const bot = await Mwn.init({ apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME, password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true });
const r = await bot.save('Module:ColorCodedLyrics', readFileSync('wiki/modules/ColorCodedLyrics.lua','utf8'), 'Export helpers for Module:OriginalSong');
console.log(r.result, r.newrevid);"
A="UtaiteWikiInterfaceCode-sync/1.0"
for t in '{{#invoke:ColorCodedLyrics|legend|SIXFONIA}}' '{{#invoke:ColorCodedLyrics|main|SIXFONIA|names=yes}}'; do
  curl -s -A "$A" --data-urlencode "text=$t" --data "action=parse&contentmodel=wikitext&title=SIXFONIA/Songs/T&prop=text&disablelimitreport=1&format=json&formatversion=2" https://utaite.wiki/w/api.php
done > /tmp/ccl-after.json
cmp /tmp/ccl-before.json /tmp/ccl-after.json && echo IDENTICAL
```

Expected: `Success <revid>` then `IDENTICAL`.

- [ ] **Step 4: Commit**

```bash
git add -- wiki/modules/ColorCodedLyrics.lua
git commit -m "refactor(lyrics): export ColorCodedLyrics helpers for reuse

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Title defaults from the page name

**Files:**
- Create: `wiki/modules/OriginalSong.lua`
- Create: `dev-utils/lua-test/original-song.test.ts`

- [ ] **Step 1: Write the failing test**

Create `dev-utils/lua-test/original-song.test.ts`:

```ts
import { loadLuaModule, type LuaModule } from './lua-harness.ts';

const MODULE = 'wiki/modules/OriginalSong.lua';

describe('Module:OriginalSong _titlesFromPage', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const titles = (page: string) => {
    const t = m.eval(`(function() local a, b = M._titlesFromPage(${JSON.stringify(page)}); return a .. '|' .. tostring(b) end)()`);
    return t.split('|');
  };

  it('splits the last segment at the trailing parentheses', () => {
    expect(titles('SIXFONIA/Songs/Meguri JP (Meguri)')).toEqual(['Meguri JP', 'Meguri']);
  });
  it('keeps a title without parentheses whole', () => {
    expect(titles('SIXFONIA/Songs/J0KER')).toEqual(['J0KER', 'nil']);
  });
  it('takes only the last parenthesised group as the romanization', () => {
    expect(titles('G/Songs/A (b) (c)')).toEqual(['A (b)', 'c']);
  });
  it('works without a space before the parentheses', () => {
    expect(titles('G/Songs/Kanji(Romaji)')).toEqual(['Kanji', 'Romaji']);
  });
  it('works on a root page', () => {
    expect(titles('Song (Romaji)')).toEqual(['Song', 'Romaji']);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest dev-utils/lua-test/original-song.test.ts`
Expected: FAIL, "Lua load error" or `ENOENT` for `wiki/modules/OriginalSong.lua`.

- [ ] **Step 3: Write the module skeleton and the helper**

Create `wiki/modules/OriginalSong.lua`:

```lua
-- Module:OriginalSong — the hero header of a utaite original-song page
-- ({{OriginalSong}}). See Template:OriginalSong/doc and, in the interface code
-- repository, docs/superpowers/specs/2026-12-14-original-song-template-design.md.
--
-- The helpers prefixed _ use plain Lua and mw.text.trim only, so the repository's
-- Jest harness (dev-utils/lua-test) can run them. main() wires the frame,
-- Module:ColorCodedLyrics, SEO, DISPLAYTITLE, Bucket and categories around them.
-- Nothing is required at load time, for the same reason.

local p = {}

local function trim(v)
	return mw.text.trim(v or '')
end

--- Title and romanization from a page name: the last path segment, split at a
--- trailing "(…)". "SIXFONIA/Songs/廻 (Meguri)" gives "廻", "Meguri".
function p._titlesFromPage(fullTitle)
	local last = fullTitle:match('([^/]+)$') or fullTitle
	local title, romaji = last:match('^(.-)%s*%(([^()]*)%)$')
	if title and trim(title) ~= '' and trim(romaji) ~= '' then
		return trim(title), trim(romaji)
	end
	return trim(last), nil
end

return p
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npx jest dev-utils/lua-test/original-song.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add -- wiki/modules/OriginalSong.lua dev-utils/lua-test/original-song.test.ts
git commit -m "feat(original-song): title defaults from the page name

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Credit merging

**Files:**
- Modify: `wiki/modules/OriginalSong.lua`
- Modify: `dev-utils/lua-test/original-song.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `dev-utils/lua-test/original-song.test.ts`:

```ts
describe('Module:OriginalSong _mergeCredits', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const luaArgs = (o: Record<string, string>) =>
    `{${Object.entries(o).map(([k, v]) => `[${JSON.stringify(k)}]=${JSON.stringify(v)}`).join(',')}}`;
  const credits = (o: Record<string, string>) => m.eval(`(function()
      local out = {}
      for _, c in ipairs(M._mergeCredits(${luaArgs(o)})) do out[#out + 1] = c.label .. '=' .. c.value end
      return table.concat(out, ';')
    end)()`);

  it('keeps different people in separate cells, in role order', () => {
    expect(credits({ music: 'B', lyrics: 'A' })).toBe('Lyrics=A;Music=B');
  });
  it('merges roles with the same people', () => {
    expect(credits({ lyrics: 'A', music: 'B', arrangement: 'B' })).toBe('Lyrics=A;Music · Arrangement=B');
  });
  it('one person for everything is one cell', () => {
    expect(credits({ lyrics: 'A', music: 'A', arrangement: 'A' })).toBe('Lyrics · Music · Arrangement=A');
  });
  it('compares whole values, trimmed', () => {
    expect(credits({ lyrics: ' A ', music: 'A, C' })).toBe('Lyrics=A;Music=A, C');
  });
  it('adds extra roles after the standard ones, in number order, merging too', () => {
    expect(credits({ music: 'B', credit2label: 'Bass', credit2: 'D', credit1label: 'Guitar', credit1: 'B' }))
      .toBe('Music · Guitar=B;Bass=D');
  });
  it('skips an extra without a label or a value, and empty roles', () => {
    expect(credits({ credit1: 'X', credit2label: 'Bass', mix: '' })).toBe('');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest dev-utils/lua-test/original-song.test.ts -t _mergeCredits`
Expected: FAIL, "attempt to call a nil value (field '_mergeCredits')".

- [ ] **Step 3: Implement**

In `wiki/modules/OriginalSong.lua`, insert after the `trim` function:

```lua
-- Credit roles in display order; bucket names the Bucket field a role feeds.
p.CREDIT_ROLES = {
	{ key = 'lyrics', label = 'Lyrics', bucket = 'lyricists' },
	{ key = 'music', label = 'Music', bucket = 'composers' },
	{ key = 'arrangement', label = 'Arrangement', bucket = 'arrangers' },
	{ key = 'mix', label = 'Mix' },
	{ key = 'mastering', label = 'Mastering' },
	{ key = 'illustration', label = 'Illustration' },
	{ key = 'video', label = 'Video' },
}
local MAX_EXTRA_CREDITS = 30
```

and after `p._titlesFromPage`:

```lua
--- The credits as cells { label, value } in role order, then creditN extras.
--- Roles with the same (trimmed) value share one cell: "Music · Arrangement".
function p._mergeCredits(args)
	local cells, byValue = {}, {}
	local function add(label, value)
		value = trim(value)
		label = trim(label)
		if value == '' or label == '' then return end
		local cell = byValue[value]
		if cell then
			cell.label = cell.label .. ' · ' .. label
		else
			cell = { label = label, value = value }
			byValue[value] = cell
			cells[#cells + 1] = cell
		end
	end
	for _, role in ipairs(p.CREDIT_ROLES) do
		add(role.label, args[role.key])
	end
	for n = 1, MAX_EXTRA_CREDITS do
		add(args['credit' .. n .. 'label'], args['credit' .. n])
	end
	return cells
end
```

- [ ] **Step 4: Run the tests**

Run: `npx jest dev-utils/lua-test/original-song.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
git add -- wiki/modules/OriginalSong.lua dev-utils/lua-test/original-song.test.ts
git commit -m "feat(original-song): merge credit roles with the same people

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Date and view formatting

**Files:**
- Modify: `wiki/modules/OriginalSong.lua`
- Modify: `dev-utils/lua-test/original-song.test.ts`

- [ ] **Step 1: Write the failing test**

Append:

```ts
describe('Module:OriginalSong formatting', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const pair = (expr: string) =>
    m.eval(`(function() local a, b = ${expr}; return tostring(a) .. '|' .. tostring(b) end)()`);

  it('formats full dates, months and years', () => {
    expect(pair(`M._formatDate('2026-02-21')`)).toBe('February 21, 2026|true');
    expect(pair(`M._formatDate('2026-12')`)).toBe('December 2026|true');
    expect(pair(`M._formatDate(' 2026 ')`)).toBe('2026|true');
  });
  it('returns unreadable dates as typed', () => {
    expect(pair(`M._formatDate('21/02/2026')`)).toBe('21/02/2026|false');
    expect(pair(`M._formatDate('2026-13-01')`)).toBe('2026-13-01|false');
    expect(pair(`M._formatDate('2026-02-32')`)).toBe('2026-02-32|false');
  });
  it('formats view counts with separators and a plus', () => {
    expect(pair(`M._formatViews('5000000')`)).toBe('5,000,000+|5000000');
    expect(pair(`M._formatViews('120,000+')`)).toBe('120,000+|120000');
    expect(pair(`M._formatViews('999')`)).toBe('999+|999');
  });
  it('returns a non-number as typed, without a number', () => {
    expect(pair(`M._formatViews('about 5M')`)).toBe('about 5M|nil');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest dev-utils/lua-test/original-song.test.ts -t formatting`
Expected: FAIL, "attempt to call a nil value (field '_formatDate')".

- [ ] **Step 3: Implement**

Insert after `p._mergeCredits`:

```lua
local MONTHS = {
	'January', 'February', 'March', 'April', 'May', 'June',
	'July', 'August', 'September', 'October', 'November', 'December',
}

--- "2026-02-21" → "February 21, 2026"; "2026-02" → "February 2026"; "2026" stays.
--- Returns the text and whether it was understood (else the input, trimmed).
function p._formatDate(s)
	s = trim(s)
	local y, m, d = s:match('^(%d%d%d%d)%-(%d%d)%-(%d%d)$')
	if y then
		local month, day = MONTHS[tonumber(m)], tonumber(d)
		if month and day >= 1 and day <= 31 then
			return month .. ' ' .. day .. ', ' .. y, true
		end
		return s, false
	end
	y, m = s:match('^(%d%d%d%d)%-(%d%d)$')
	if y then
		if MONTHS[tonumber(m)] then return MONTHS[tonumber(m)] .. ' ' .. y, true end
		return s, false
	end
	if s:match('^%d%d%d%d$') then return s, true end
	return s, false
end

--- "5000000" → "5,000,000+" and 5000000; commas, spaces and "+" in the input
--- are ignored. Anything else comes back as typed, with no number.
function p._formatViews(s)
	s = trim(s)
	local digits = (s:gsub('[,%s%+]', ''))
	if not digits:match('^%d+$') then return s, nil end
	local grouped = (digits:reverse():gsub('(%d%d%d)', '%1,')):reverse()
	grouped = (grouped:gsub('^,', ''))
	return grouped .. '+', tonumber(digits)
end
```

- [ ] **Step 4: Run the tests**

Run: `npx jest dev-utils/lua-test/original-song.test.ts`
Expected: PASS, 15 tests.

- [ ] **Step 5: Commit**

```bash
git add -- wiki/modules/OriginalSong.lua dev-utils/lua-test/original-song.test.ts
git commit -m "feat(original-song): format release dates and view counts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Singer selection

**Files:**
- Modify: `wiki/modules/OriginalSong.lua`
- Modify: `dev-utils/lua-test/original-song.test.ts`

- [ ] **Step 1: Write the failing test**

Append:

```ts
describe('Module:OriginalSong _selectSingers', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const DATA = `{ members = {
    { key = 'lan', aliases = {} },
    { key = 'kosame', aliases = {} },
    { key = 'natsu', aliases = { 'hima72' } },
  } }`;
  const pick = (list: string) => m.eval(`(function()
      local found, unknown = M._selectSingers(${DATA}, ${JSON.stringify(list)})
      local keys = {}
      for _, s in ipairs(found) do keys[#keys + 1] = s.key end
      return table.concat(keys, ',') .. '|' .. table.concat(unknown, ',')
    end)()`);

  it('the whole group when nothing is listed', () => {
    expect(pick('')).toBe('lan,kosame,natsu|');
  });
  it('a subset in group order, whatever order it is written in', () => {
    expect(pick('natsu, lan')).toBe('lan,natsu|');
  });
  it('aliases and case are accepted', () => {
    expect(pick('HIMA72')).toBe('natsu|');
  });
  it('reports names that are not members', () => {
    expect(pick('lan, someone')).toBe('lan|someone');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest dev-utils/lua-test/original-song.test.ts -t _selectSingers`
Expected: FAIL, "attempt to call a nil value (field '_selectSingers')".

- [ ] **Step 3: Implement**

Insert after `p._formatViews`:

```lua
--- The members named in |singers= (keys or aliases, comma-separated, any case),
--- in group order; the whole group when nothing is named. Also returns the
--- names that matched no member.
function p._selectSingers(data, list)
	list = trim(list)
	local found = {}
	if list == '' then
		for _, member in ipairs(data.members) do found[#found + 1] = member end
		return found, {}
	end
	local wanted, order = {}, {}
	for name in (list .. ','):gmatch('([^,]*),') do
		name = trim(name):lower()
		if name ~= '' and not wanted[name] then
			wanted[name] = true
			order[#order + 1] = name
		end
	end
	local matched = {}
	for _, member in ipairs(data.members) do
		local hit = false
		if wanted[member.key] then hit = true; matched[member.key] = true end
		for _, alias in ipairs(member.aliases) do
			if wanted[alias] then hit = true; matched[alias] = true end
		end
		if hit then found[#found + 1] = member end
	end
	local unknown = {}
	for _, name in ipairs(order) do
		if not matched[name] then unknown[#unknown + 1] = name end
	end
	return found, unknown
end
```

- [ ] **Step 4: Run the tests**

Run: `npx jest dev-utils/lua-test/original-song.test.ts`
Expected: PASS, 19 tests.

- [ ] **Step 5: Commit**

```bash
git add -- wiki/modules/OriginalSong.lua dev-utils/lua-test/original-song.test.ts
git commit -m "feat(original-song): select singers from the group data

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Links helper

**Files:**
- Modify: `wiki/modules/OriginalSong.lua`
- Modify: `dev-utils/lua-test/original-song.test.ts`

- [ ] **Step 1: Write the failing test**

Append:

```ts
describe('Module:OriginalSong _links', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const links = (o: Record<string, string>) => m.eval(`(function()
      local out = {}
      for _, l in ipairs(M._links(${`{${Object.entries(o).map(([k, v]) => `[${JSON.stringify(k)}]=${JSON.stringify(v)}`).join(',')}}`})) do
        out[#out + 1] = l.name .. '>' .. l.url
      end
      return table.concat(out, ';')
    end)()`);

  it('builds links in a fixed order', () => {
    expect(links({ spotify: 'T1', youtube: 'Y1', niconico: 'sm9' })).toBe(
      'YouTube>https://www.youtube.com/watch?v=Y1;Niconico>https://www.nicovideo.jp/watch/sm9;Spotify>https://open.spotify.com/track/T1');
  });
  it('uses the video ID as the YouTube link when there is none', () => {
    expect(links({ videoid: 'V1' })).toBe('YouTube>https://www.youtube.com/watch?v=V1');
  });
  it('keeps an Apple Music URL and drops anything that is not a URL', () => {
    expect(links({ applemusic: 'https://music.apple.com/jp/song/x/1' })).toBe('Apple Music>https://music.apple.com/jp/song/x/1');
    expect(links({ applemusic: 'not a url' })).toBe('');
  });
  it('builds Bilibili links', () => {
    expect(links({ bilibili: 'BV1xx' })).toBe('Bilibili>https://www.bilibili.com/video/BV1xx');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest dev-utils/lua-test/original-song.test.ts -t _links`
Expected: FAIL, "attempt to call a nil value (field '_links')".

- [ ] **Step 3: Implement**

Insert after `p._selectSingers`:

```lua
-- Listen links in display order: name, URL from the argument, and the icon.
-- Niconico has no Font Awesome icon, so it gets a short text badge instead.
local LINKS = {
	{ key = 'youtube', name = 'YouTube', url = 'https://www.youtube.com/watch?v=%s', icon = 'fa-brands fa-youtube' },
	{ key = 'niconico', name = 'Niconico', url = 'https://www.nicovideo.jp/watch/%s', badge = 'nico' },
	{ key = 'bilibili', name = 'Bilibili', url = 'https://www.bilibili.com/video/%s', icon = 'fa-brands fa-bilibili' },
	{ key = 'spotify', name = 'Spotify', url = 'https://open.spotify.com/track/%s', icon = 'fa-brands fa-spotify' },
	{ key = 'applemusic', name = 'Apple Music', icon = 'fa-brands fa-apple' },
}

--- The listen links that have a value: { name, url, icon, badge }.
--- |youtube= defaults to |videoid=; |applemusic= must be a full https URL.
function p._links(args)
	local out = {}
	for _, link in ipairs(LINKS) do
		local value = trim(args[link.key])
		if link.key == 'youtube' and value == '' then value = trim(args.videoid) end
		local url
		if value ~= '' then
			if link.url then
				url = link.url:format(value)
			elseif value:match('^https://%S+$') then
				url = value
			end
		end
		if url then
			out[#out + 1] = { name = link.name, url = url, icon = link.icon, badge = link.badge }
		end
	end
	return out
end
```

- [ ] **Step 4: Run the tests**

Run: `npx jest dev-utils/lua-test/original-song.test.ts`
Expected: PASS, 23 tests.

- [ ] **Step 5: Commit**

```bash
git add -- wiki/modules/OriginalSong.lua dev-utils/lua-test/original-song.test.ts
git commit -m "feat(original-song): listen links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Rendering and main()

No harness test here (it needs `mw.html`, a frame and other modules); this task is verified by parse checks in Task 10.

**Files:**
- Modify: `wiki/modules/OriginalSong.lua` (append before `return p`)

- [ ] **Step 1: Add the renderer and main**

Insert before the final `return p`:

```lua
local STYLES = 'Template:OriginalSong/styles.css'
local BUCKET = 'Original songs'
local VIEW_PLATFORMS = {
	{ key = 'views_youtube', name = 'YouTube', bucket = 'views_youtube' },
	{ key = 'views_niconico', name = 'Niconico', bucket = 'views_niconico' },
	{ key = 'views_bilibili', name = 'Bilibili' },
}

local function inMain()
	return mw.title.getCurrentTitle().namespace == 0
end

local function category(name)
	return inMain() and ('[[Category:' .. name .. ']]') or ''
end

-- Splits a credit value into names for Bucket ("A, B" → { "A", "B" }).
local function names(value)
	local out = {}
	for name in (trim(value) .. ','):gmatch('([^,]*),') do
		name = trim(name)
		if name ~= '' then out[#out + 1] = name end
	end
	return out
end

local function label(parent, text)
	parent:tag('div'):addClass('os-k'):wikitext(text)
end

-- The PV through EmbedVideo, else the cover image, else nothing.
local function media(frame, args, title)
	local videoid = trim(args.videoid)
	if videoid ~= '' then
		return frame:callParserFunction('#ev', { 'youtube', videoid, '640' })
	end
	local image = trim(args.image):gsub('^[Ff]ile:', '')
	if image ~= '' then
		return '[[File:' .. image .. '|640px|alt=' .. title .. ']]'
	end
	return nil
end

--- The header block. state collects tracking categories and Bucket values.
function p._render(frame, args, ctx)
	local ccl, data, state = ctx.ccl, ctx.data, ctx.state
	local root = mw.html.create('div'):addClass('os')
	if data then root:addClass('ccl-' .. data.part) end

	-- top bar: the singers' colors blended, as in the lyrics
	local bar = root:tag('div'):addClass('os-bar')
	if data and #ctx.singers > 0 then
		local stops = {}
		for _, member in ipairs(ctx.singers) do
			stops[#stops + 1] = 'var(--' .. data.part .. '-' .. member.key .. ')'
		end
		if #stops == 1 then stops[2] = stops[1] end
		bar:css('background-image', 'linear-gradient(90deg, ' .. table.concat(stops, ', ') .. ')')
	end

	-- titles
	local head = root:tag('div'):addClass('os-head')
	head:tag('div'):addClass('os-title'):wikitext(ctx.title)
	local sub = {}
	if ctx.romaji then sub[#sub + 1] = ctx.romaji end
	if trim(args.english) ~= '' then
		local official = (trim(args.englishofficial):lower() == 'yes')
		sub[#sub + 1] = (official and 'Official English: ' or '') .. trim(args.english)
	end
	sub[#sub + 1] = 'Original song by [[' .. ctx.group .. ']]'
	head:tag('div'):addClass('os-sub'):wikitext(table.concat(sub, ' · '))

	-- media + singers/credits
	local body = root:tag('div'):addClass('os-body')
	local mediaHtml = media(frame, args, ctx.title)
	if mediaHtml then
		body:tag('div'):addClass('os-media'):wikitext(mediaHtml)
	else
		body:addClass('os-body--single')
	end
	local info = body:tag('div'):addClass('os-info')

	local guests = trim(args.guests)
	if #ctx.singers > 0 or #ctx.unknown > 0 or guests ~= '' or not data then
		label(info, 'Singers')
		local singers = info:tag('div'):addClass('os-singers')
		if data then
			for _, member in ipairs(ctx.singers) do
				ccl._addMember(singers, data, member, args, true)
			end
		else
			singers:tag('span'):addClass('os-v'):wikitext('[[' .. ctx.group .. ']]')
		end
		for _, name in ipairs(ctx.unknown) do
			singers:tag('span'):addClass('os-v'):wikitext(name)
		end
		if guests ~= '' then
			singers:tag('span'):addClass('os-v os-guests'):wikitext('feat. ' .. guests)
		end
	end

	local credits = p._mergeCredits(args)
	if #credits > 0 then
		local grid = info:tag('div'):addClass('os-credits')
		for _, cell in ipairs(credits) do
			local c = grid:tag('div')
			label(c, cell.label)
			c:tag('div'):addClass('os-v'):wikitext(cell.value)
		end
	end

	-- bottom strip: released, listen, views
	local foot = mw.html.create('div'):addClass('os-foot')
	local hasFoot = false

	local date, dateOk = p._formatDate(args.date)
	local album = trim(args.album)
	if date ~= '' or album ~= '' then
		hasFoot = true
		local cell = foot:tag('div')
		label(cell, 'Released')
		if date ~= '' then cell:tag('div'):addClass('os-v'):wikitext(date) end
		if album ~= '' then cell:tag('div'):addClass('os-v os-album'):wikitext('on [[' .. album .. ']]') end
		if date ~= '' and not dateOk then state.categories[#state.categories + 1] = 'Original songs with unreadable dates' end
	end

	local links = p._links(args)
	if #links > 0 then
		hasFoot = true
		local cell = foot:tag('div')
		label(cell, 'Listen')
		local row = cell:tag('div'):addClass('os-links')
		for _, link in ipairs(links) do
			local mark = link.icon and ('<i class="' .. link.icon .. '" aria-hidden="true"></i>')
				or ('<span class="os-badge" aria-hidden="true">' .. link.badge .. '</span>')
			row:wikitext('[' .. link.url .. ' ' .. mark .. '<span class="os-sr">' .. link.name .. '</span>]')
		end
	end

	local views = {}
	for _, platform in ipairs(VIEW_PLATFORMS) do
		local text, number = p._formatViews(args[platform.key])
		if text ~= '' then
			views[#views + 1] = { text = text, name = platform.name }
			if platform.bucket and number then state.bucket[platform.bucket] = number end
		end
	end
	if #views > 0 then
		hasFoot = true
		local cell = foot:tag('div')
		label(cell, 'Views')
		for _, v in ipairs(views) do
			cell:tag('div'):addClass('os-v'):wikitext(v.text .. ' <small>' .. v.name .. '</small>')
		end
		local asOf, asOfOk = p._formatDate(args.viewsdate)
		if asOf ~= '' then
			cell:tag('div'):addClass('os-note'):wikitext('as of ' .. asOf)
			if not asOfOk then state.categories[#state.categories + 1] = 'Original songs with unreadable dates' end
		end
	end

	if hasFoot then root:node(foot) end
	return root
end

local function displayTitle(frame, current)
	local prefix = current.text:match('^(.*/)[^/]+$')
	if not prefix then return '' end
	return frame:callParserFunction('DISPLAYTITLE', {
		'<span style="display:none">' .. prefix .. '</span>' .. current.text:sub(#prefix + 1),
	})
end

local function seo(frame, ctx, args)
	local credit = trim(args.music) ~= '' and (', music by ' .. trim(args.music)) or ''
	local date = p._formatDate(args.date)
	return frame:callParserFunction('#seo', {
		title_mode = 'replace',
		title = ctx.title .. (ctx.romaji and (' (' .. ctx.romaji .. ')') or '')
			.. ' — ' .. ctx.group .. ' original song — Utaite Wiki',
		description = ctx.title .. (ctx.romaji and (' (' .. ctx.romaji .. ')') or '')
			.. ' is an original song by ' .. ctx.group .. credit
			.. (date ~= '' and (', released ' .. date) or '') .. '. Credits, lyrics and links on Utaite Wiki.',
		image = trim(args.image):gsub('^[Ff]ile:', ''),
		type = 'music.song',
		site_name = 'Utaite Wiki',
		locale = 'en_US',
		twitter_card = 'summary_large_image',
	})
end

local function save(ctx, args, state)
	if not inMain() or not mw.bucket then return end
	local year = trim(args.date):match('^(%d%d%d%d)')
	local keys = {}
	for _, member in ipairs(ctx.singers) do keys[#keys + 1] = member.key end
	local row = {
		title = ctx.title,
		romaji = ctx.romaji,
		english = trim(args.english) ~= '' and trim(args.english) or nil,
		group = ctx.group,
		album = trim(args.album) ~= '' and trim(args.album) or nil,
		singers = keys,
		date = trim(args.date) ~= '' and trim(args.date) or nil,
		year = year and tonumber(year) or nil,
		videoid = trim(args.videoid) ~= '' and trim(args.videoid) or nil,
		youtube = trim(args.youtube) ~= '' and trim(args.youtube) or (trim(args.videoid) ~= '' and trim(args.videoid) or nil),
		niconico = trim(args.niconico) ~= '' and trim(args.niconico) or nil,
	}
	for _, role in ipairs(p.CREDIT_ROLES) do
		if role.bucket then row[role.bucket] = names(args[role.key]) end
	end
	for k, v in pairs(state.bucket) do row[k] = v end
	-- A schema mismatch must not take the page down with it
	pcall(function() mw.bucket(BUCKET).put(row) end)
end

function p.main(frame)
	local args = require('Module:Arguments').getArgs(frame)
	local ccl = require('Module:ColorCodedLyrics')
	local current = mw.title.getCurrentTitle()

	local pageTitle, pageRomaji = p._titlesFromPage(current.text)
	local title = trim(args.title) ~= '' and trim(args.title) or pageTitle
	local romaji = trim(args.romaji) ~= '' and trim(args.romaji) or pageRomaji
	local group = ccl._groupName({ args.group })
	local data = ccl._loadGroup(group)

	local state = { categories = {}, bucket = {} }
	local singers, unknown = {}, {}
	if data then
		singers, unknown = p._selectSingers(data, args.singers)
		if #unknown > 0 then state.categories[#state.categories + 1] = 'Original songs with unknown singers' end
	else
		state.categories[#state.categories + 1] = 'Original songs with unknown group'
	end

	local ctx = {
		ccl = ccl, data = data, state = state,
		title = title, romaji = romaji, group = group,
		singers = singers, unknown = unknown,
	}
	local out = {}
	out[#out + 1] = frame:extensionTag('templatestyles', '', { src = STYLES })
	if data then out[#out + 1] = ccl._styles(frame, data) end
	out[#out + 1] = tostring(p._render(frame, args, ctx))
	if trim(args.displaytitle):lower() ~= 'no' then out[#out + 1] = displayTitle(frame, current) end
	out[#out + 1] = seo(frame, ctx, args)
	save(ctx, args, state)
	out[#out + 1] = category('Original songs')
	out[#out + 1] = category(group .. ' original songs')
	for _, name in ipairs(state.categories) do out[#out + 1] = category(name) end
	return table.concat(out)
end
```

- [ ] **Step 2: Re-run the helper tests (nothing at load time may break the harness)**

Run: `npx jest dev-utils/lua-test/original-song.test.ts`
Expected: PASS, 23 tests.

- [ ] **Step 3: Commit**

```bash
git add -- wiki/modules/OriginalSong.lua
git commit -m "feat(original-song): render the header, SEO, display title, Bucket

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Stylesheet

**Files:**
- Create: `wiki/templates/OriginalSong/styles.css.css`

- [ ] **Step 1: Write the stylesheet**

```css
/* {{OriginalSong}}: the hero header of an original-song page (Module:OriginalSong).
   Member chips and their colors come from Template:ColorCodedLyrics/styles.css and
   the group sheet; the top bar's gradient is set inline by the module. */

.os {
	margin: 0 0 1.5em;
	border: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.3));
	border-radius: 12px;
	overflow: hidden;
	background-color: var(--color-surface-1, transparent);
}

.os-bar {
	height: 5px;
	background-color: var(--color-progressive, #36c);
}

.os-head {
	padding: 1rem 1.25rem 0.25rem;
}

.os-title {
	font-size: 1.75em;
	font-weight: 700;
	line-height: 1.2;
	color: var(--color-emphasized, inherit);
}

.os-sub {
	margin-top: 0.25em;
	font-size: 0.9em;
	color: var(--color-subtle, inherit);
}

.os-body {
	display: grid;
	grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
	gap: 1rem 1.25rem;
	padding: 0.75rem 1.25rem 1rem;
}

.os-body--single {
	grid-template-columns: minmax(0, 1fr);
}

/* The PV or the cover, in one 16:9 box; a cover keeps its whole picture */
.os-media {
	aspect-ratio: 16 / 9;
	border-radius: 8px;
	overflow: hidden;
	background-color: var(--color-surface-3, rgba(128, 128, 128, 0.15));
}

.os-media > *,
.os-media figure,
.os-media a,
.os-media iframe,
.os-media img {
	display: block;
	width: 100% !important;
	height: 100% !important;
	max-width: none !important;
	margin: 0 !important;
}

.os-media img {
	object-fit: contain;
}

.os-k {
	margin-bottom: 0.2em;
	font-size: 0.75em;
	letter-spacing: 0.02em;
	color: var(--color-subtle, inherit);
}

.os-v {
	font-size: 0.95em;
}

.os-singers {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.4em 0.9em;
	margin-bottom: 1em;
}

.os-singers .ccl-member__icon {
	width: 1.9em;
	height: 1.9em;
}

.os-credits {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 0.75em 1em;
}

.os-foot {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(10em, 1fr));
	border-top: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.3));
}

.os-foot > div {
	padding: 0.75rem 1.25rem;
}

.os-foot > div + div {
	border-inline-start: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.3));
}

.os-album a {
	font-size: 0.9em;
}

.os-links {
	display: flex;
	flex-wrap: wrap;
	gap: 0.4em;
}

.os-links a {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 2em;
	height: 2em;
	padding: 0 0.4em;
	border: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.3));
	border-radius: 8px;
	color: var(--color-subtle, inherit);
	background-image: none !important;
}

.os-links a:hover {
	border-color: var(--color-progressive, currentColor);
	color: var(--color-emphasized, inherit);
}

/* Citizen marks external links with an icon; these already are icons */
.os-links a.external::after {
	display: none;
}

.os-badge {
	font-size: 0.75em;
	font-weight: 700;
}

/* The service name, for screen readers only */
.os-sr {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	white-space: nowrap;
	clip-path: inset(50%);
}

.os-note,
.os-v small {
	font-size: 0.8em;
	color: var(--color-subtle, inherit);
}

@media (max-width: 640px) {
	.os-body {
		grid-template-columns: minmax(0, 1fr);
	}

	.os-foot > div + div {
		border-inline-start: 0;
		border-top: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.3));
	}

	.os-title {
		font-size: 1.5em;
	}
}
```

- [ ] **Step 2: Validate with the sanitizer oracle**

```bash
curl -s -A "UtaiteWikiInterfaceCode-sync/1.0" --data-urlencode "text@wiki/templates/OriginalSong/styles.css.css" --data "action=parse&contentmodel=sanitized-css&title=Template:OriginalSong/styles.css&prop=parsewarnings&format=json&formatversion=2" https://utaite.wiki/w/api.php
```

Expected: `"parsewarnings":[]`. If a declaration is reported, replace it as follows and re-run until clean:
- `aspect-ratio` rejected → replace the `.os-media` `aspect-ratio: 16 / 9;` with `position: relative; padding-top: 56.25%;` and give `.os-media > *` `position: absolute; inset: 0;`.
- `clip-path` rejected → replace it with `clip: rect(0 0 0 0);`.
- `border-inline-start` rejected → use `border-left`.

- [ ] **Step 3: Commit**

```bash
git add -- wiki/templates/OriginalSong/styles.css.css
git commit -m "feat(original-song): header stylesheet

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Template, doc with TemplateData, Bucket schema, deploy script

**Files:**
- Create: `wiki/templates/OriginalSong.wikitext`
- Create: `wiki/templates/OriginalSong/doc.wikitext`
- Create: `wiki/buckets/Original songs.json`
- Create: `dev-sync/deploy-original-song.ts`

- [ ] **Step 1: Template**

`wiki/templates/OriginalSong.wikitext`:

```
<includeonly>{{#invoke:OriginalSong|main}}</includeonly><noinclude>{{Documentation}}</noinclude>
```

- [ ] **Step 2: Bucket schema**

`wiki/buckets/Original songs.json`:

```json
{
	"title": { "type": "TEXT" },
	"romaji": { "type": "TEXT" },
	"english": { "type": "TEXT" },
	"group": { "type": "PAGE" },
	"album": { "type": "PAGE" },
	"singers": { "type": "TEXT", "repeated": true },
	"lyricists": { "type": "TEXT", "repeated": true },
	"composers": { "type": "TEXT", "repeated": true },
	"arrangers": { "type": "TEXT", "repeated": true },
	"date": { "type": "TEXT" },
	"year": { "type": "INTEGER" },
	"videoid": { "type": "TEXT", "index": false },
	"youtube": { "type": "TEXT", "index": false },
	"niconico": { "type": "TEXT", "index": false },
	"views_youtube": { "type": "INTEGER" },
	"views_niconico": { "type": "INTEGER" }
}
```

- [ ] **Step 3: Doc page with TemplateData**

`wiki/templates/OriginalSong/doc.wikitext`:

````
== OriginalSong template ==
__notoc__
The '''OriginalSong''' template is the header of an utaite original song's page: its titles, who sings it (each member's photo and name in their color, as in {{tl|ColorCodedLyrics}}), the credits, the release, where to listen and view counts, next to the PV or the cover.

=== Usage ===
On a page under the group, such as <code>SIXFONIA/Songs/廻 (Meguri)</code>, the title, romanization and group come from the page name, so a page needs only what it adds:
<pre>
{{OriginalSong
|videoid = hF74f_GPpPU
|lyrics = Name
|music = Name
|arrangement = Name
|date = 2026-02-21
|views_youtube = 5000000
|viewsdate = 2026-12
}}
</pre>

=== Credits ===
Each role is its own parameter. Roles credited to the same people share one cell ("Music · Arrangement"); roles with different people get their own. More roles: <code><nowiki>|credit1label=Guitar |credit1=Name</nowiki></code>, <code>credit2…</code>, shown after the others.

=== Singers ===
Every member of the group, unless <code><nowiki>|singers=</nowiki></code> lists some (member classes or aliases, as in the lyrics). Featured artists from outside go in <code><nowiki>|guests=</nowiki></code>. A member's photo for this song: <code><nowiki>|lan=File.png</nowiki></code>, the same parameter as on {{tl|ColorCodedLyrics/legend}}.

=== Page heading ===
On a subpage the heading shows only the song (<code>廻 (Meguri)</code>); the page's real title doesn't change. <code><nowiki>|displaytitle=no</nowiki></code> keeps the full heading.

=== Data ===
Each song is saved to [[Bucket:Original songs]] (titles, group, singers, credits, date, links, views), for lists built from it later. Pages are in [[:Category:Original songs]] and <code>Category:''GROUP'' original songs</code>. Problems go to tracking categories instead of an error: [[:Category:Original songs with unknown group]], [[:Category:Original songs with unknown singers]], [[:Category:Original songs with unreadable dates]].

<templatedata>
{
	"description": "The header of an utaite original song's page: titles, singers, credits, release, links and views, next to the PV or the cover.",
	"format": "block",
	"params": {
		"title": { "label": "Title", "description": "The original title. Default: the page name before the parentheses.", "type": "string", "example": "廻" },
		"romaji": { "label": "Romanization", "description": "Default: the text in the page name's parentheses.", "type": "string", "example": "Meguri" },
		"english": { "label": "English title", "type": "string" },
		"englishofficial": { "label": "Official English title", "description": "yes if the English title is official.", "type": "boolean", "example": "yes" },
		"group": { "label": "Group", "description": "The group, as in Module:ColorCodedLyrics/data. Default: the root page.", "type": "wiki-page-name", "example": "SIXFONIA" },
		"singers": { "label": "Singers", "description": "Member classes or aliases, comma-separated. Default: the whole group.", "type": "string", "example": "lan, kosame" },
		"guests": { "label": "Guest singers", "description": "Featured artists outside the group.", "type": "content" },
		"videoid": { "label": "YouTube video ID", "description": "The PV, embedded. Also the YouTube link when youtube is empty.", "type": "string", "example": "hF74f_GPpPU", "suggested": true },
		"image": { "label": "Cover image", "description": "Shown when there is no video ID.", "type": "wiki-file-name" },
		"lyrics": { "label": "Lyrics", "type": "content", "suggested": true },
		"music": { "label": "Music", "type": "content", "suggested": true },
		"arrangement": { "label": "Arrangement", "type": "content", "suggested": true },
		"mix": { "label": "Mix", "type": "content" },
		"mastering": { "label": "Mastering", "type": "content" },
		"illustration": { "label": "Illustration", "type": "content" },
		"video": { "label": "Video", "type": "content" },
		"credit1label": { "label": "Extra credit 1: role", "description": "Further roles: credit2label, credit3label, …", "type": "string", "example": "Guitar" },
		"credit1": { "label": "Extra credit 1: people", "type": "content" },
		"date": { "label": "Release date", "description": "YYYY-MM-DD (or YYYY-MM, YYYY).", "type": "date", "example": "2026-02-21", "suggested": true },
		"album": { "label": "Album or single", "type": "wiki-page-name" },
		"youtube": { "label": "YouTube ID", "description": "Default: the video ID.", "type": "string" },
		"niconico": { "label": "Niconico ID", "type": "string", "example": "sm12345678" },
		"bilibili": { "label": "Bilibili ID", "type": "string", "example": "BV1xx411c7mD" },
		"spotify": { "label": "Spotify track ID", "type": "string" },
		"applemusic": { "label": "Apple Music URL", "type": "url" },
		"views_youtube": { "label": "YouTube views", "description": "A plain number; shown as 5,000,000+.", "type": "number" },
		"views_niconico": { "label": "Niconico views", "type": "number" },
		"views_bilibili": { "label": "Bilibili views", "type": "number" },
		"viewsdate": { "label": "Views as of", "description": "YYYY-MM or YYYY-MM-DD.", "type": "date", "example": "2026-12" },
		"displaytitle": { "label": "Short heading", "description": "no keeps the page's full heading.", "type": "boolean", "default": "yes" }
	},
	"paramOrder": ["title", "romaji", "english", "englishofficial", "group", "singers", "guests", "videoid", "image", "lyrics", "music", "arrangement", "mix", "mastering", "illustration", "video", "credit1label", "credit1", "date", "album", "youtube", "niconico", "bilibili", "spotify", "applemusic", "views_youtube", "views_niconico", "views_bilibili", "viewsdate", "displaytitle"]
}
</templatedata>

[[Category:Template documentation]]
````

- [ ] **Step 4: Deploy script (dry run by default)**

`dev-sync/deploy-original-song.ts`:

```ts
/**
 * Saves the {{OriginalSong}} pages from wiki/ (sync.ts only handles gadgets).
 * Dry run by default: prints which pages differ from the wiki. --write saves them;
 * --only=<title>[,<title>] limits the run.
 *
 *   node dev-sync/deploy-original-song.ts
 *   node dev-sync/deploy-original-song.ts --write --only=Module:OriginalSong
 */
import { Mwn } from 'mwn';
import { readFileSync } from 'node:fs';

const WRITE = process.argv.includes('--write');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice('--only='.length)
  .split(',').map((s) => s.trim()).filter(Boolean);

const TARGETS: { page: string; file: string; summary: string }[] = [
  { page: 'Module:OriginalSong', file: 'wiki/modules/OriginalSong.lua', summary: 'Original song header' },
  { page: 'Template:OriginalSong/styles.css', file: 'wiki/templates/OriginalSong/styles.css.css', summary: 'Original song header styles' },
  { page: 'Template:OriginalSong', file: 'wiki/templates/OriginalSong.wikitext', summary: 'Original song header' },
  { page: 'Template:OriginalSong/doc', file: 'wiki/templates/OriginalSong/doc.wikitext', summary: 'Documentation and TemplateData' },
  { page: 'Bucket:Original songs', file: 'wiki/buckets/Original songs.json', summary: 'Original songs data' },
];

process.loadEnvFile('.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});

let failed = 0;
for (const t of TARGETS.filter((t) => ONLY.length === 0 || ONLY.includes(t.page))) {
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
process.exitCode = failed ? 1 : 0;
```

- [ ] **Step 5: Dry run**

Run: `node dev-sync/deploy-original-song.ts`
Expected: five lines, all `differs` (none of the pages exist yet).

- [ ] **Step 6: Commit**

```bash
git add -- wiki/templates/OriginalSong.wikitext wiki/templates/OriginalSong/doc.wikitext "wiki/buckets/Original songs.json" dev-sync/deploy-original-song.ts
git commit -m "feat(original-song): template, doc with TemplateData, Bucket schema, deploy script

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Stage the module and styles, parse checks

Saving `Module:OriginalSong` and the stylesheet is harmless before the template exists: nothing transcludes them yet.

- [ ] **Step 1: Save the module and stylesheet**

Run: `node dev-sync/deploy-original-song.ts --write --only=Module:OriginalSong,Template:OriginalSong/styles.css`
Expected: `saved Module:OriginalSong → <rev>` and `saved Template:OriginalSong/styles.css → <rev>`.

- [ ] **Step 2: Parse checks**

Create `/tmp/os-check.mjs` (outside the repo):

```js
const A = 'UtaiteWikiInterfaceCode-sync/1.0';
const cases = [
  ['full', 'SIXFONIA/Songs/廻 (Meguri)', `{{#invoke:OriginalSong|main
|english=Example|englishofficial=yes|videoid=hF74f_GPpPU
|lyrics=A|music=B|arrangement=B|mix=C|credit1label=Guitar|credit1=D
|date=2026-02-21|album=SIXFONIA/Discography|niconico=sm1|spotify=T1|applemusic=https://music.apple.com/x
|views_youtube=5000000|views_niconico=120000|viewsdate=2026-12}}`],
  ['minimal', 'SIXFONIA/Songs/廻 (Meguri)', '{{#invoke:OriginalSong|main}}'],
  ['cover', 'SIXFONIA/Songs/廻 (Meguri)', '{{#invoke:OriginalSong|main|image=Sixfonia lan lan profile.png|singers=lan, hima72}}'],
  ['unknown group', 'Nobody/Songs/X (Y)', '{{#invoke:OriginalSong|main|music=A}}'],
  ['odd input', 'SIXFONIA/Songs/X', '{{#invoke:OriginalSong|main|singers=lan, someone|date=21/02/2026|views_youtube=about 5M}}'],
];
for (const [name, title, text] of cases) {
  const body = new URLSearchParams({ action: 'parse', format: 'json', formatversion: '2', contentmodel: 'wikitext',
    prop: 'text|categories|displaytitle|parsewarnings', disablelimitreport: '1', title, text });
  const j = await (await fetch('https://utaite.wiki/w/api.php', { method: 'POST', headers: { 'User-Agent': A }, body })).json();
  const p = j.parse;
  const t = p.text;
  console.log(`== ${name}`);
  console.log(' lua error:', /scribunto-error/.test(t), '| styles:', (t.match(/<style/g) || []).length,
    '| chips:', (t.match(/data-member=/g) || []).length, '| credit cells:', (t.match(/class="os-k"/g) || []).length,
    '| embed:', /embedvideo|iframe/i.test(t), '| img:', /<img/.test(t));
  console.log(' displaytitle:', p.displaytitle);
  console.log(' categories:', p.categories.map((c) => c.category).join(', '));
  console.log(' warnings:', JSON.stringify(p.parsewarnings));
}
```

Run: `node /tmp/os-check.mjs`
Expected:
- every case: `lua error: false`, `warnings: []`
- `full`: styles ≥ 3, chips 6, embed true, displaytitle contains `<span style="display:none">SIXFONIA/Songs/</span>`, categories include `Original_songs` and `SIXFONIA_original_songs` (Bucket writes don't run in a preview parse, so this checks only that saving doesn't error)
- `minimal`: chips 6, embed false, img false
- `cover`: chips 2, img true
- `unknown group`: chips 0, categories include `Original_songs_with_unknown_group`
- `odd input`: categories include `Original_songs_with_unknown_singers` and `Original_songs_with_unreadable_dates`

If `full` shows `embed: false`, look at the raw HTML of the media div (`t.slice(t.indexOf('os-media'), t.indexOf('os-media') + 800)`) and fix the `#ev` call in `media()` to the form the output asks for, then re-save the module (Step 1) and re-run.

- [ ] **Step 3: Check the EmbedVideo markup against the CSS**

Run in the same script (append to the `full` case) `console.log(t.slice(t.indexOf('os-media'), t.indexOf('os-media') + 800))`, and confirm that the player element is reached by `.os-media > *` or `.os-media iframe`. If the wrapper is nested deeper with its own fixed `width`/`height` attributes, add its class to the `.os-media > *, …` selector list in `styles.css.css`, re-validate (Task 8 Step 2), re-save (Step 1).

---

### Task 11: Browser check and screenshots (user gate)

- [ ] **Step 1: Render the `full` case on the live site without saving**

In the built-in browser, open `https://utaite.wiki/wiki/SIXFONIA/Songs/%E5%BB%BB_(Meguri)` and run in the page:

```js
const text = `{{#invoke:OriginalSong|main|videoid=hF74f_GPpPU|lyrics=A|music=B|arrangement=B|mix=C|credit1label=Guitar|credit1=D|date=2026-02-21|album=SIXFONIA/Discography|niconico=sm1|spotify=T1|views_youtube=5000000|views_niconico=120000|viewsdate=2026-12}}`;
const r = await (await fetch('/w/api.php?action=parse&format=json&formatversion=2&contentmodel=wikitext&prop=text&disablelimitreport=1&title=SIXFONIA/Songs/Preview', { method: 'POST', body: new URLSearchParams({ text }) })).json();
document.querySelector('#mw-content-text').innerHTML = r.parse.text;
document.querySelector('.os').scrollIntoView({ block: 'start' });
```

- [ ] **Step 2: Screenshots**

Take screenshots in Dark, Light (switch the `<html>` class `skin-theme-clientpref-night` ↔ `-day`) and phone width (`resize_window` preset `mobile`, then reload and re-run Step 1). Check: the bar shows six colors; the credits read "Lyrics / Music · Arrangement / Mix / Guitar"; the strip has three cells; on the phone everything is one column. Reset the viewport (`preset: desktop`) afterwards.

- [ ] **Step 3: Send the screenshots to the user and wait for approval before Task 12.**

---

### Task 12: Publish, then add to the Meguri page (with approval)

- [ ] **Step 1: Save the remaining pages**

Run: `node dev-sync/deploy-original-song.ts --write`
Expected: `saved Template:OriginalSong`, `saved Template:OriginalSong/doc`, `saved Bucket:Original songs`; the module and styles `unchanged`. If the Bucket save fails with a permission error, give the user the contents of `wiki/buckets/Original songs.json` to save at `Bucket:Original songs` by hand.

- [ ] **Step 2: Check the template page shows its doc and TemplateData**

```bash
curl -s -A "UtaiteWikiInterfaceCode-sync/1.0" "https://utaite.wiki/w/api.php?action=templatedata&titles=Template:OriginalSong&format=json&formatversion=2" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const p=Object.values(JSON.parse(s).pages)[0];console.log(Object.keys(p.params||{}).length,'params')})"
```

Expected: `30 params`. If the template page shows "documentation missing", purge `Template:OriginalSong` through the bot (`bot.purge(['Template:OriginalSong'])`; logged-out purges are blocked from this IP range).

- [ ] **Step 3: Ask the user before editing `SIXFONIA/Songs/廻 (Meguri)`**; with approval, prepend `{{OriginalSong}}` plus the credits/IDs the user provides, summary `Add {{OriginalSong}}`, then re-run the Task 10 checks against the real page (`page=` instead of `text=`) and confirm the Bucket row exists:

```bash
curl -s -A "UtaiteWikiInterfaceCode-sync/1.0" "https://utaite.wiki/w/api.php?action=bucket&bucket=Original%20songs&select=title,group,year&format=json"
```

(If the Bucket API module has a different name on this wiki, check `api.php?action=help&modules=main` for the `bucket` entry.)

- [ ] **Step 4: Merge and push**

```bash
npx jest dev-utils/lua-test src/gadgets/contents/ColorCodedLyrics
git switch main
git merge --no-ff feat/original-song-template -m "Merge branch 'feat/original-song-template'

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git branch -d feat/original-song-template
git -c credential.helper= -c 'credential.helper=!f() { test "$1" = get || exit 0; echo username=arknokiseki; echo "password=$(gh auth token --user arknokiseki)"; }; f' push origin main
```

Expected: all tests pass; push `main -> main`. (The push uses the `arknokiseki` login once; the user approved that approach for this repo on 2026-12-14 — re-confirm with the user before pushing if this plan runs in a later session.)
