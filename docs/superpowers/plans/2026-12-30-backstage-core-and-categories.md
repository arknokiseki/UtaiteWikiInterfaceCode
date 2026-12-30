# Backstage core and Edit categories Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `Special:Backstage` on the local wiki with its shared core and the first tool, Edit categories, ready for the user to test and publish.

**Architecture:** `BackstageCore` is a hidden gadget holding titles, API, queue, history and a Vue page. `BackstageCategories` is a small default gadget that adds a menu link everywhere and, on `Special:Backstage`, loads the core and registers itself through `window.Backstage`. Everything below the page is plain TypeScript without DOM, so Jest can test it with a fake API.

**Tech Stack:** TypeScript built by Vite, LESS, Vue 3 and Codex 2.7 from MediaWiki 1.47, Jest (jsdom), Scribunto Lua for the page's container.

**Spec:** `docs/superpowers/specs/2026-12-30-backstage-design.md`

Delete, Move and Upload each get their own plan after the user has approved this one's result.

## Global Constraints

- **Never write to the live wiki.** All syncs use `NODE_PROJECT_PROFILE=local` and `WIKI_API_URL=http://utaite.localhost/w/api.php`. The user publishes live.
- Work on branch `feat/backstage`. Never `git add -A` or `git add .`; add the listed paths. Never push.
- Never commit or copy the ManageWiki backup in Downloads.
- Text reaches the page only through Vue's `{{ }}` or `textContent`: no `innerHTML`, `v-html`, `.html(` or `insertAdjacentHTML` in `src/gadgets/backstage/`.
- Built files must not contain object spread or rest (MediaWiki cannot parse them), and two entry files must not import the same module (the build fails). Across gadgets use `import type` and `window.Backstage`.
- Entry files start with `// @keep-use-strict`, are IIFEs and end with `export {};`.
- `rights: delete` on tools. The core is `hidden` and not default.
- Codex and Citizen variables only; no color literals, except white on the red button in dark themes.
- Requests carry `assertuser`. Edits carry `baserevid` and `nocreate`. The tag `backstage` is sent only when it is active and the user has `applychangetags`.
- `noUnusedLocals` and `noUnusedParameters` are on: prefix unused parameters with `_`.
- Commands: `pnpm run tests <path>`, `pnpm run typecheck`, `pnpm run build`. No `--` before options.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. A list pasted from a wiki page (`* [[Page]]`, tabs, Windows line ends, a byte order mark): the titles are read, not blocked. *(Task 2)*
2. A category typed as `Category:Foo`, `category:foo` or `Foo_bar`: treated as the same category. *(Task 7)*
3. Replacing with a category the page already has: the old one goes and no duplicate appears. *(Task 7)*
4. Browser storage full or blocked: the run continues and the page says history is off. *(Task 5)*
5. Logged out halfway: the run stops, finished rows stay finished, and nothing after it is attempted. *(Task 4)*

## File Structure

All under `src/gadgets/backstage/`:

| File | Responsibility |
|---|---|
| `BackstageCore/types.ts` | Shared interfaces only |
| `BackstageCore/titles.ts` | Pasted text to rows; resolving titles; loading lists |
| `BackstageCore/api.ts` | The only place that reads from or writes to the API; dry run, tag, error kinds |
| `BackstageCore/queue.ts` | One runner: order, pacing, stop, waiting, halting |
| `BackstageCore/history.ts` | Journal and last 10 runs in `localStorage` |
| `BackstageCore/app.ts` | The Vue page: five steps |
| `BackstageCore/BackstageCore.ts` | Entry: `window.Backstage`, mounting |
| `BackstageCore/BackstageCore.less` | Layout, phone cards, red button fix |
| `BackstageCategories/category-text.ts` | Reading and changing categories in wikitext |
| `BackstageCategories/tool.ts` | `check`, `run`, `undo` for the tool |
| `BackstageCategories/BackstageCategories.ts` | Entry: menu link, registration |

Tests sit beside their file as `*.test.ts`. `AddCategory/category-text.ts` is not reused: it compares whole titles without case and edits inside `<nowiki>`, and live readers' code should not change here.

---

### Task 1: Branch, pending work, and a local Special:Backstage

**Files:**
- Commit: `.gitignore README.md dev-sync/sync.ts jest.config.js package.json pnpm-lock.yaml pnpm-workspace.yaml`, removal of `package-lock.json`, the spec and this plan
- Create: `wiki/modules/SpeciallyCursed/Backstage.lua`
- Modify (outside the repo): `C:\Users\sinta\utaite-playground\setup.sh` (`fetch`), `conf/extensions.txt`, `conf/LocalSettings.utaite.php`

**Interfaces:**
- Produces: `<div id="backstage-root">` on `Special:Backstage` and `Special:Backstage/<tool>`; `wgCanonicalSpecialPageName === 'Backstage'`

- [ ] **Step 1:** `git switch -c feat/backstage`. Commit the pnpm files as `build: use pnpm`, then the spec and plan as `docs(backstage): design and first plan`.
- [ ] **Step 2:** In `setup.sh`, let `fetch` take a full address: use `$2` as is when it starts with `https://`, otherwise `https://github.com/$2`. Add to `extensions.txt`: `extensions/SpeciallyCursed https://git.average.name/BlankEclair/SpeciallyCursed.git 7fbb50c73bd56d9f99ca6b655dfa769a8197efa9` (the commit live runs), and `'SpeciallyCursed'` to the `wfLoadExtensions` list.
- [ ] **Step 3:** Fetch it into `/var/www/utaite/w/extensions/SpeciallyCursed` at that commit and copy the settings file over. No sudo is needed.
- [ ] **Step 4:** Create the module:

```lua
-- The container of Special:Backstage; the Backstage gadgets fill it in.
-- SpeciallyCursed prints this as raw HTML: never add anything from the request,
-- a page or an argument here, and keep this page protected.
local p = {}

function p.main()
	return '<div id="backstage-root"><p>These tools are for content moderators and sysops.</p></div>'
end

return p
```

- [ ] **Step 5:** Save it locally with `maintenance/run.php edit`, and add `"Backstage": { "module": "SpeciallyCursed/Backstage", "group": "pagetools" }` to the local `MediaWiki:Speciallycursed-config.json`, keeping `CustomIcon`. Save `Backstage` to `MediaWiki:Backstage`.
- [ ] **Step 6:** `curl` both `Special:Backstage` and `Special:Backstage/categories` on `utaite.localhost`. Expected: 200, `backstage-root` present, `"wgCanonicalSpecialPageName":"Backstage"`. `Special:CustomIcon` still works.
- [ ] **Step 7:** Commit the module: `feat(backstage): container for Special:Backstage`.

### Task 2: Types and titles

**Files:** Create `BackstageCore/types.ts`, `BackstageCore/titles.ts`; Test `BackstageCore/titles.test.ts`

**Interfaces — Produces** (`types.ts`):

```ts
export type RowState = 'ready' | 'warning' | 'blocked' | 'running' | 'done' | 'failed' | 'skipped' | 'not-started' | 'unknown';
export interface RowResult { message?: string; partial?: string[]; undo?: Record<string, unknown>; skipped?: boolean }
export interface Row {
  id: number; input: string; title: string; state: RowState; notes: string[]; selected: boolean;
  revid?: number; haltOnFail?: boolean; data: Record<string, unknown>; result?: RowResult;
}
export type Form = Record<string, unknown>;
export interface Api {
  user: string; dryRun: boolean;
  can(right: string): boolean;
  get(params: Record<string, unknown>): Promise<any>;
  getAll(params: Record<string, unknown>, list: string, onCount?: (n: number) => void): Promise<any[]>;
  write(params: Record<string, unknown>): Promise<any>;
}
export interface Tool {
  id: string; label: string; needsReason: boolean; warningsSelected: boolean; typedConfirmAbove?: number;
  gap?(api: Api): number;                           // ms between rows; 1000 when missing
  component: any;                                   // Vue options object; v-model is the Form
  newForm(): Form;
  problem(form: Form): string | null;               // why Check can't start
  action(count: number): string;                    // "Edit 37 pages"
  check(rows: Row[], form: Form, api: Api): Promise<Row[]>;
  run(row: Row, form: Form, api: Api): Promise<RowResult>;
  undo?(row: Row, api: Api): Promise<RowResult>;
}
```

and from `titles.ts`:

```ts
parseLines(text: string): string[]
resolveTitles(inputs: string[], api: Api): Promise<Row[]>   // batches of 50
loadCategory(name: string, api: Api, onCount?): Promise<string[]>
loadPrefix(prefix: string, namespace: number, api: Api, onCount?): Promise<string[]>
loadLinksHere(title: string, api: Api, onCount?): Promise<string[]>
```

- [ ] **Step 1: Write the failing tests**

```ts
it('reads a list copied from a wiki page', () => {
  expect(parseLines('\uFEFF* [[Page A]]\r\n#\t[[:File:B.png|b]]\r\n\r\n  C  ')).toEqual(['Page A', 'File:B.png', 'C']);
});
it('keeps a plain title that starts with a symbol', () => {
  expect(parseLines('*Luna\n#1 Song')).toEqual(['*Luna', '#1 Song']);       // no space after it: not a list
});
it('blocks what does not name exactly one local page', async () => {
  const rows = await resolveTitles(['Utaite Wiki#History', '<b>', 'mw:Help', 'Gone', 'page a', 'Page A'], api);
  expect(rows.map((r) => [r.state, r.notes[0]])).toEqual([
    ['blocked', 'Remove the # part: it points to a section, not a page'],
    ['blocked', 'Not a valid title'],
    ['blocked', 'This is a page on another wiki'],
    ['blocked', 'This page does not exist'],
    ['ready', undefined],
    ['blocked', 'Already in the list'],
  ]);
  expect(rows[4].title).toBe('Page A');
});
it('blocks a page this user cannot edit', …)      // API answers actions.edit = false -> 'You can’t edit this page'
it('asks for 120 titles in 3 requests and keeps their order', …)
it('loads every member of a category with 1,200 pages', …)   // 3 continued answers -> 1200 titles
```

- [ ] **Step 2:** Run `pnpm run tests src/gadgets/backstage`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Implement. `resolveTitles` rejects `#` before asking, then uses `action=query`, `prop=info|revisions`, `rvprop=ids`, `intestactions=edit`, `formatversion=2`, and maps answers back through `normalized`. Put `contentmodel` and `ns` into `row.data`, the revision in `row.revid`.
- [ ] **Step 4:** Run again. Expected: PASS. Commit `feat(backstage): read and resolve page lists`.

### Task 3: API

**Files:** Create `BackstageCore/api.ts`; Test `BackstageCore/api.test.ts`

**Interfaces — Produces:**

```ts
export type ErrorKind = 'halt' | 'wait' | 'row';
export class ApiError extends Error { code: string; kind: ErrorKind }
createApi(mw: any, options: { dryRun: boolean }): Promise<Api>   // reads rights, and whether the tag is active
```

- [ ] **Step 1: Write the failing tests**

```ts
it.each([['ratelimited', 'wait'], ['maxlag', 'wait'], ['assertuserfailed', 'halt'], ['assertnameduserfailed', 'halt'],
  ['blocked', 'halt'], ['readonly', 'halt'], ['badtoken', 'halt'], ['http', 'halt'], ['protectedpage', 'row'], ['editconflict', 'row']])('%s is %s', …);
it('sends the user name and the tag with a write', …)      // assertuser: 'Mod', tags: 'backstage'
it('leaves the tag out without applychangetags, or when it is not active', …)
it('never writes in a dry run', async () => {
  await dry.write({ action: 'edit', title: 'A' });
  expect(mwApi.postWithToken).not.toHaveBeenCalled();
});
it('gives the message as plain text', …)                   // info '<img src=x onerror=1>' stays that exact string
```

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement on `mw.Api` with `postWithToken('csrf', …)`, `formatversion: 2`, `errorformat: 'plaintext'`; read the code and text from `errors[0]`. `mw.user.getRights()` supplies rights; `list=tags&tgprop=active` finds the tag. A dry write resolves to `{ dryRun: true }`.
- [ ] **Step 4:** Run. Expected: PASS. Commit `feat(backstage): one place for API reads and writes`.

### Task 4: Queue

**Files:** Create `BackstageCore/queue.ts`; Test `BackstageCore/queue.test.ts`

**Interfaces — Produces:**

```ts
export type RunEnd = 'finished' | 'stopped' | 'halted';
export interface Run { stop(): void; resume(): void; end: Promise<RunEnd> }
runQueue(o: {
  rows: Row[]; run(row: Row): Promise<RowResult>;
  gap(): number;                                    // ms between rows
  before(row: Row): void;                           // journal, called before each request
  changed(): void; waiting(seconds: number): void; asking(message: string): void;
  sleep(ms: number): Promise<void>;
}): Run
```

- [ ] **Step 1: Write the failing tests**

```ts
it('runs selected rows once each, in order, never two at a time', …)
it('ignores changes to the caller’s list while running', …)          // rows array emptied mid-run: all 3 still run
it('stop lets the current row finish and leaves the rest not started', …)   // states: done, not-started, not-started; end 'stopped'
it('a failed row keeps its message and the run goes on', …)         // done, failed, done; end 'finished'
it('waits and retries the same row when rate limited, five times at most', …)  // sleeps 60 s each; then 'failed'
it('halts when logged out', …)                                        // done, not-started (the row that hit it), not-started; end 'halted'
it('a lost connection halts and marks that row unknown, never retrying it', …)   // code 'http': it may have been saved
it('asks after the same error three times in a row, and resume carries on', …)
it('a failed haltOnFail row halts the run', …)
it('calling before() comes ahead of the request', …)
```

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement as one `async` loop over a copy of the selected rows. Waiting on rate limits must end at once when Stop is pressed.
- [ ] **Step 4:** Run. Expected: PASS. Commit `feat(backstage): one safe runner for every tool`.

### Task 5: History

**Files:** Create `BackstageCore/history.ts`; Test `BackstageCore/history.test.ts`

**Interfaces — Produces:**

```ts
export interface SavedRun { id: string; tool: string; started: string; dryRun: boolean; rows: Pick<Row, 'id' | 'title' | 'state' | 'result' | 'data'>[] }
createHistory(storage: Storage, user: string): { save(run: SavedRun): boolean; all(): SavedRun[]; remove(id: string): void }
```

- [ ] **Step 1: Write the failing tests**

```ts
it('keeps the 10 newest runs of each user apart', …)
it('a row that was running when the tab closed comes back as unknown', …)
it('returns false and does not throw when storage is full or blocked', …)
it('treats damaged data as no history', …)
```

- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement with key `backstage-history:<user>`. **Step 4:** Run, expect PASS. Commit `feat(backstage): remember the last ten runs`.

### Task 6: The page

**Files:**
- Create: `BackstageCore/app.ts`, `BackstageCore/BackstageCore.ts`, `BackstageCore/BackstageCore.less`
- Modify: `src/gadgets/gadgets-definition.yaml` (new section `backstage`, before `moderation-housekeeping`), `dev-utils/gadget-test/gadgets-definition.test.ts`
- Test: `BackstageCore/app.test.ts`, `src/gadgets/backstage/safety.test.ts`

**Interfaces — Produces:**

```ts
window.Backstage: { register(tool: Tool): void; titles: { resolveTitles; loadCategory; loadPrefix; loadLinksHere } }
createPage(Vue: any, Codex: any, deps: { tools: Tool[]; start: string; makeApi(dryRun: boolean): Promise<Api>; history; locks: LockManager | undefined; sleep }): any
```

- [ ] **Step 1: Write the failing tests.** Mount with the real `vue` package, simple stand-ins for the Codex components and a fake tool. Find things by their visible text or role.

```ts
it('goes Choose, Check, Confirm, Run, Results and focuses each heading', …)
it('has no editable list while running, and shows Stop', …)            // no textarea; button 'Stop'
it('names the action and count on the confirm button', …)             // 'Edit 2 pages'
it('leaves blocked rows out and says why', …)
it('asks for the number above typedConfirmAbove', …)                   // tool with 1, two rows: disabled until '2' is typed
it('requires a reason only when the tool does', …)
it('says Dry run on every step of a dry run', …)
it('offers Retry failed only with failed rows, and Undo only when the tool has it', …)
it('Copy report gives one line per row: state, title, message', …)
it('Retry failed leaves unknown rows out until they are checked again', …)
it('shows pasted HTML as text', …)                                     // no img element; the text is visible
it('announces progress every 10%, not every row', …)
it('says so when another tab is running', …)                           // lock refused
it('shows a tool that throws as unavailable and keeps the others', …)
it('warns before leaving only during a run', …)                        // beforeunload listener added and removed
```

`safety.test.ts` reads every `.ts` under `src/gadgets/backstage/` except tests and fails on `/innerHTML|v-html|insertAdjacentHTML|\.html\(/`. It also reads the built files in `dist/gadgets/backstage/` when present and fails on `/\.\.\.[A-Za-z_{]/` outside template strings, as `UptodateEditor/built-bundle.test.ts` does.

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `BackstageCore.ts` does nothing unless `#backstage-root` exists, then gets Vue and Codex from the `require` that `mw.loader.using(['vue', '@wikimedia/codex'])` hands back. The start tool is the subpage, used only if it matches a registered id. Tabs switch tools and are off during a run. Pacing comes from the tool's `gap`, 1000 ms when it has none. Rows use a real `<table>`; below 640px each row is a card. Progress is a `role="status"` line.
- [ ] **Step 4:** Add to the yaml: `BackstageCore` with `hidden: true` and dependencies `mediawiki.api`, `mediawiki.util`, `mediawiki.Title`, `mediawiki.user`, `vue`, `@wikimedia/codex`. Add it to the "waits until something asks for it" list in the definition test.
- [ ] **Step 5:** In the LESS, scope everything to `#backstage-root`. Red button: `.uw-dark` sets `--color-inverted-fixed: #fff` on `.cdx-button--action-destructive.cdx-button--weight-primary`. Copy the `.uw-dark` helper into the file as the other gadgets do.
- [ ] **Step 6:** Run the tests, `pnpm run typecheck` and `pnpm run build`, then the tests again so the built files are checked. Expected: all pass. Commit `feat(backstage): the page every tool shares`.

### Task 7: Category text

**Files:** Create `BackstageCategories/category-text.ts`; Test `BackstageCategories/category-text.test.ts`

**Interfaces — Produces:**

```ts
export type CategoryChange = { mode: 'add' | 'remove'; name: string } | { mode: 'replace'; name: string; to: string };
cleanName(input: string): string                                      // 'category:foo_bar ' -> 'Foo bar'
applyChanges(text: string, changes: CategoryChange[], o: { template: boolean }): { text: string; done: string[]; missing: string[] }
diffLines(before: string, after: string): { kind: 'same' | 'removed' | 'added'; text: string }[]   // changed lines with 1 line around
```

- [ ] **Step 1: Write the failing tests**

```ts
expect(cleanName(' category:foo_bar ')).toBe('Foo bar');
// only the first letter ignores case
expect(applyChanges('[[Category:UTAITE]]', [{ mode: 'remove', name: 'Utaite' }], page).missing).toEqual(['Utaite']);
// spacing, underscores and sort keys
expect(applyChanges('x\n[[ category : old_name |Key]]\n', [{ mode: 'replace', name: 'Old name', to: 'New' }], page).text)
  .toBe('x\n[[Category:New|Key]]\n');
// already there: old one goes, no duplicate, the existing sort key stays
expect(applyChanges('[[Category:Old|a]]\n[[Category:New|b]]\n', [{ mode: 'replace', name: 'Old', to: 'New' }], page).text)
  .toBe('[[Category:New|b]]\n');
// links to a category, nowiki, pre, comments, syntaxhighlight and source are left alone
expect(applyChanges(PROTECTED, [{ mode: 'remove', name: 'Old' }], page).text).toBe(PROTECTED);
// names with $ are plain text
expect(applyChanges('[[Category:Old]]', [{ mode: 'replace', name: 'Old', to: "A$&B" }], page).text).toBe('[[Category:A$&B]]');
// adding: once, at the end; inside noinclude on templates
expect(applyChanges('Text', [{ mode: 'add', name: 'A' }], page).text).toBe('Text\n[[Category:A]]\n');
expect(applyChanges('Text<noinclude>\n{{doc}}\n</noinclude>', [{ mode: 'add', name: 'A' }], tpl).text)
  .toBe('Text<noinclude>\n{{doc}}\n[[Category:A]]\n</noinclude>');
// nothing to do returns the text unchanged, byte for byte
```

- [ ] **Step 2:** Run, expect FAIL.
- [ ] **Step 3:** Implement: replace each protected region with a private-use placeholder of the form `\uE000<n>\uE001`, work on the rest, put the regions back. Build output with functions in `replace`, never replacement strings.
- [ ] **Step 4:** Run, expect PASS. Commit `feat(backstage): change categories in wikitext safely`.

### Task 8: The Edit categories tool

**Files:**
- Create: `BackstageCategories/tool.ts`, `BackstageCategories/BackstageCategories.ts`
- Modify: `gadgets-definition.yaml`, `dev-utils/gadget-test/gadgets-definition.test.ts`
- Test: `BackstageCategories/tool.test.ts`

**Interfaces — Consumes:** `Tool`, `Row`, `Api` (types), `window.Backstage`, Task 7. **Produces:** `createTool(titles): Tool` with id `categories`, label `Edit categories`.

- [ ] **Step 1: Write the failing tests**

```ts
it('shows the change before saving', …)                         // row.data.diff has '-[[Category:Old]]' and '+[[Category:New]]'
it('blocks pages that are not wikitext', …)                     // 'Not a wikitext page (json)'
it('marks a page with nothing to change as skipped', …)
it('says when a category comes from a template', …)             // in prop=categories, not in text
it('warns on user blogs', …)                                    // ns 3000
it('saves against the checked revision', …)                     // write has baserevid, nocreate, minor; summary 'Backstage: added [[Category:A]]'
it('checks the page again and fails the row if it changed since Check', …)
it('rename moves the category page first and stops if that fails', …)   // first row haltOnFail; action=move, noredirect only with suppressredirect
it('rename is refused without move-categorypages', …)           // problem(): 'Only people who can move category pages can rename one'
it('undo reverts its own edit, and refuses when the page changed since', …)
it('refuses adding and removing the same category', …)
```

- [ ] **Step 2:** Run, expect FAIL.
- [ ] **Step 3:** Implement. `check` reads content in batches of 50 with `prop=revisions|categories`, `rvslots=main`. `undo` compares the page's latest revision with `result.undo.newrevid`, then sends `action=edit&undo=<newrevid>`. For a rename the member list comes from the old category, and undo of the first row moves the category page back.
- [ ] **Step 4:** Entry file: add `mw.util.addPortletLink('p-tb', { href: mw.util.getUrl('Special:Backstage/categories'), text: 'Edit categories', id: 't-backstage-categories' })`. On `Special:Backstage`, `mw.loader.using('ext.gadget.BackstageCore')`, then `window.Backstage.register(createTool(window.Backstage.titles))`. Yaml: `default`, `hidden`, `rights: delete`, dependency `mediawiki.util`. Test that `rights` is exactly `delete`.
- [ ] **Step 5:** Run tests, typecheck and build. Expected: all pass. Commit `feat(backstage): edit categories in bulk`.

### Task 9: Prove it on the local wiki

**Files:** Create `docs/superpowers/deploy/2026-12-30-backstage/README.md`; Modify `CLAUDE.md` (short "Backstage" section: file map, how to add a tool, the raw HTML warning)

- [ ] **Step 1:** Sync both gadgets to the local wiki and save the definition there. Make 12 throwaway pages under `User:TestCM/Backstage/`, including one JSON page, one with a sort key, and one with a category inside `<nowiki>`.
- [ ] **Step 2:** In the browser as `TestCM`: dry run, real run, Stop halfway, retry, undo, rename a throwaway category. Compare page histories with the results table. Confirm the menu link appears for cm and sysop, and not for a logged-out reader.
- [ ] **Step 3:** Check rate limiting and logging out mid-run by lowering `$wgRateLimits['edit']` locally and clearing cookies. Put the setting back.
- [ ] **Step 4:** Take screenshots of every step in Automatic, Light, Dark, Black and Ocean, at desktop and 375px, with the preview on; then Dark and Ocean with it off. Fix what looks wrong. Go through the page once with the keyboard only.
- [ ] **Step 5:** Measure what an ordinary page view gains for staff and for readers. Expected for readers: nothing beyond the gadget's name in the module list.
- [ ] **Step 6:** Write the deploy README: publish order, module protection and title blacklist line, creating the `backstage` tag, rollback, and the manual checklist per theme and user group. Commit `docs(backstage): how to publish and check it`.
- [ ] **Step 7:** Show the user what changed, what was tested, what couldn't be, and the checklist. Stop there: publishing and the next tool wait for their go-ahead.
