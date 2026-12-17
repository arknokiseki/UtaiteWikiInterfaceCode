# Song list edit mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Edit mode to `{{SonglistTable}}` (List | Table | Edit) where editors change cells in place, paste and bulk-edit rows, and save everything as one wiki edit; then remove the per-row modal and the spreadsheet. Spec: `docs/superpowers/specs/2026-12-17-songlist-edit-mode-design.md`.

**Architecture:** A new lazy-loaded gadget `SonglistEdit` (eight small files) holds Edit mode. Pure units (model with three-way merge, draft storage, paste parsing) are tested in Jest; DOM units (grid, side panel, dialogs, commit flow) build plain DOM and are tested in jsdom. `SonglistViewSwitch` (in `SonglistCRUD`) adds the third option for users who can edit `songs.json` and loads the gadget on first click. Saving reuses `SonglistCRUDApi.readJson` / `writeJson` and `SonglistSchema.normalizeForWrite`.

**Tech Stack:** TypeScript gadgets (IIFE files ending in `export {};`, built by Vite), LESS, Jest with jsdom and ts-jest, MediaWiki `mw.Api`, mwn for deploys.

---

## Ground rules for this repo

- Work on branch `feat/songlist-edit-mode` (exists; the spec is committed there). Never switch branches.
- **Never `git add -A` or `git add .`.** About 100 files show as modified only because of line endings. Add only the paths each task lists.
- `pnpm` may be broken in this shell (corepack). Equivalent commands:
  - tests: `node node_modules/jest/bin/jest.js <paths>` (if that path is missing, use the `jest.js` under `node_modules/.pnpm/jest@*/node_modules/jest/bin/`)
  - typecheck: `node node_modules/typescript/bin/tsc -p tsconfig.jest.json`
  - build: `node node_modules/vite/bin/vite.js build`
- Gadget files start with `// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)` and are IIFEs ending in `export {};`. Never use a free `module` identifier.
- `noImplicitAny`, `noUnusedLocals` and `noUnusedParameters` are on: type parameters (`any` is fine) and prefix unused ones with `_`.
- Never put raw control characters or `'\u0001'`-style escapes in source; use `String.fromCharCode(n)` (the build's `no-control-chars` plugin fails otherwise).
- Data never goes into `innerHTML` except through `SonglistRenderer.parseWikiMarkup` (which escapes). Everything else uses `textContent` or `.value`.

## File map

| File | Responsibility |
|---|---|
| `src/gadgets/contents/SonglistEdit/SonglistEditModel.ts` (new) | Pure state: base and current rows, adds, deletes, errors, placements, draft in/out, summary, three-way merge |
| `src/gadgets/contents/SonglistEdit/SonglistEditDraft.ts` (new) | `localStorage` draft: validate, save (debounced), load, clear |
| `src/gadgets/contents/SonglistEdit/SonglistPaste.ts` (new) | Pure: parse pasted text, guess columns, URL → ID, build rows, find duplicates |
| `src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts` (new) | Small modal dialog helper |
| `src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts` (new) | Field checks, commit blockers, Review and conflict bodies, the commit run |
| `src/gadgets/contents/SonglistEdit/SonglistEditPanel.ts` (new) | Side panel for one song's rare fields and placement |
| `src/gadgets/contents/SonglistEdit/SonglistEditGrid.ts` (new) | Toolbar, bulk bar, grid, commit bar |
| `src/gadgets/contents/SonglistEdit/SonglistEdit.ts` (new) | Entry: sessions, draft prompt, paste dialog, actions, leave guard |
| `src/gadgets/contents/SonglistEdit/SonglistEdit.less` (new) | Styles |
| `src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts` | Export placement and refresh helpers; at cut-over, lose the modal tools |
| `src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts` | Edit option, rights check, lazy load, leave guard |
| `src/gadgets/contents/SonglistCRUD/SonglistCRUD.less` | Hide list and table while editing |
| `src/gadgets/gadgets-definition.yaml` | Register `SonglistEdit`; at cut-over drop `SonglistSheet` and `jspreadsheet` |
| `dev-sync/save-gadgets-definition.ts` (new) | Dry-run/save `MediaWiki:Gadgets-definition` (targeted syncs skip it) |
| `dev-utils/gadget-test/songlist-edit-*.test.ts` (new) | Tests |

---

### Task 1: Spec touch-ups and exported helpers

**Files:**
- Modify: `docs/superpowers/specs/2026-12-17-songlist-edit-mode-design.md`
- Modify: `src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts` (the `SonglistCRUDApi` object near line 1606)

- [ ] **Step 1: Correct two spec lines to match the code**

In the spec's "The grid" section, replace the **Validation** bullet with:

```markdown
- **Validation:** invalid cells get a red outline with the reason on hover,
  from `SonglistSchema.sanitizeValue`. Commit is blocked by errors in fields
  the editor changed and in new rows (`validateEntry`). Untouched old values
  never block, as in the spreadsheet. A bad date is only a warning.
```

In "Drafts", replace the **Restoring** bullet with:

```markdown
- **Restoring** re-finds each song in the current file with the matching
  rules above. Songs that can no longer be found are left out, and a notice
  says how many.
```

- [ ] **Step 2: Export the placement and refresh helpers**

In `SonglistCRUD.ts`, add four entries to the `(window as any).SonglistCRUDApi = { ... }` object, right after `toast: toast,`:

```ts
        applyPlacement: applyPlacement,
        identity: identity,
        PLACE_FIRST: PLACE_FIRST,
        refreshTable: refreshTable,
```

- [ ] **Step 3: Build**

Run: `node node_modules/vite/bin/vite.js build`
Expected: succeeds.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-17-songlist-edit-mode-design.md src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts
git commit -m "chore(songlist): export placement and refresh helpers for edit mode"
```

---

### Task 2: Edit model

**Files:**
- Create: `src/gadgets/contents/SonglistEdit/SonglistEditModel.ts`
- Create: `dev-utils/gadget-test/songlist-edit-model.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
});

const M = () => g.SonglistEditModel;

function base() {
  return [
    { title: 'Kilmer', youtube_id: 'N2oCvXq3rOc', upload_date: '2020-05-05', featured_artists: [] },
    { title: 'Your', youtube_id: 'Xq81mPzz0aA', upload_date: '2020-07-26', featured_artists: ['[[Rui]]'] },
    { title: 'KING', youtube_id: 'cm3xEe8bWv8', upload_date: '2020-08-04', featured_artists: [] },
  ];
}

describe('SonglistEditModel state', () => {
  it('starts clean', () => {
    const m = M().createModel(base());
    expect(m.isDirty()).toBe(false);
    expect(m.status('b0')).toBe('same');
  });

  it('marks a changed field and clears it when set back', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    expect(m.status('b1')).toBe('changed');
    expect(m.changedFields('b1')).toEqual(['featured_artists']);
    m.set('b1', 'featured_artists', ['[[Rui]]']);
    expect(m.status('b1')).toBe('same');
  });

  it('puts new rows first and drops them entirely when removed', () => {
    const m = M().createModel(base());
    const k = m.addRow({ title: 'New' });
    expect(m.list()[0].key).toBe(k);
    expect(m.status(k)).toBe('new');
    m.remove(k);
    expect(m.get(k)).toBeNull();
    expect(m.isDirty()).toBe(false);
  });

  it('strikes through a removed song until restored', () => {
    const m = M().createModel(base());
    m.remove('b2');
    expect(m.status('b2')).toBe('deleted');
    m.restore('b2');
    expect(m.status('b2')).toBe('same');
  });

  it('reverts a row', () => {
    const m = M().createModel(base());
    m.set('b0', 'title', 'Kilmerr');
    m.setPlacement('b0', '__first__');
    m.revertRow('b0');
    expect(m.status('b0')).toBe('same');
    expect(m.placements()).toEqual({});
  });

  it('counts a placement-only change as changed', () => {
    const m = M().createModel(base());
    m.setPlacement('b0', '__first__');
    expect(m.status('b0')).toBe('changed');
  });

  it('keeps cell errors with their level', () => {
    const m = M().createModel(base());
    m.setError('b0', 'youtube_id', 'bad', 'error');
    m.setError('b0', 'upload_date', 'odd', 'warning');
    expect(m.errorOf('b0', 'youtube_id')).toEqual({ message: 'bad', level: 'error' });
    expect(m.allErrors()).toHaveLength(2);
    m.setError('b0', 'youtube_id', null);
    expect(m.errorOf('b0', 'youtube_id')).toBeNull();
  });

  it('builds the edit summary', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    m.addRow({ title: 'New' });
    m.remove('b2');
    expect(m.summary()).toBe('[SonglistCRUD] 1 added, 1 changed, 1 deleted (New, Your, KING)');
  });

  it('notifies listeners on changes', () => {
    const m = M().createModel(base());
    const fn = jest.fn();
    const off = m.on(fn);
    m.set('b0', 'title', 'x');
    off();
    m.set('b0', 'title', 'y');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('SonglistEditModel drafts', () => {
  it('round-trips through a draft onto a fresh model', () => {
    const m = M().createModel(base());
    m.set('b1', 'title', 'Your (re)');
    m.remove('b2');
    m.addRow({ title: 'A' });
    m.addRow({ title: 'B' });
    const d = JSON.parse(JSON.stringify(m.toDraft('2026-12-17T00:00:00Z')));
    const m2 = M().createModel(base());
    expect(m2.applyDraft(d)).toEqual([]);
    expect(m2.get('b1').cur.title).toBe('Your (re)');
    expect(m2.status('b2')).toBe('deleted');
    expect(m2.list().slice(0, 2).map((r: any) => r.cur.title)).toEqual(['B', 'A']);
  });

  it('finds songs by fingerprint when the file was reordered', () => {
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const d = m.toDraft(null);
    const reordered = base().reverse().map((s: any) => ({ ...s, extra: 1 }));
    const m2 = M().createModel(reordered);
    expect(m2.applyDraft(d)).toEqual([]);
    expect(m2.get('b2').cur.niconico_id).toBe('sm1');
  });

  it('reports songs it cannot find', () => {
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const d = m.toDraft(null);
    const m2 = M().createModel(base().slice(1));
    expect(m2.applyDraft(d)).toHaveLength(1);
  });
});

describe('SonglistEditModel merge', () => {
  const merge = (m: any, theirs: any[], res: any = {}, place?: any) => M().merge(m, theirs, res, place);

  it('merges changes to different songs', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    const theirs = base();
    theirs[2].title = 'KING!';
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([]);
    expect(out.songs[1].featured_artists).toEqual(['[[Rui]]', '[[Hima72]]']);
    expect(out.songs[2].title).toBe('KING!');
  });

  it('keeps their change to another field of the same song', () => {
    const m = M().createModel(base());
    m.set('b1', 'niconico_id', 'sm9');
    const theirs = base();
    theirs[1].featured_artists = ['[[Rui]]', '[[LAN]]'];
    theirs[1].title = 'Your';
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([]);
    expect(out.songs[1]).toMatchObject({ niconico_id: 'sm9', featured_artists: ['[[Rui]]', '[[LAN]]'] });
  });

  it('flags the same field changed on both sides', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    const theirs = base();
    theirs[1].featured_artists = ['[[Rui]]', '[[LAN]]'];
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([expect.objectContaining({ id: 'b1:featured_artists', kind: 'field' })]);
    expect(merge(m, theirs, { 'b1:featured_artists': 'mine' }).songs[1].featured_artists)
      .toEqual(['[[Rui]]', '[[Hima72]]']);
    expect(merge(m, theirs, { 'b1:featured_artists': 'theirs' }).songs[1].featured_artists)
      .toEqual(['[[Rui]]', '[[LAN]]']);
  });

  it('does not flag the same change made on both sides', () => {
    const m = M().createModel(base());
    m.set('b1', 'title', 'Yours');
    const theirs = base();
    theirs[1].title = 'Yours';
    expect(merge(m, theirs).conflicts).toEqual([]);
  });

  it('flags a song they removed that I changed', () => {
    const m = M().createModel(base());
    m.set('b1', 'title', 'Yours');
    const theirs = [base()[0], base()[2]];
    expect(merge(m, theirs).conflicts).toEqual([expect.objectContaining({ id: 'b1:gone' })]);
    const kept = merge(m, theirs, { 'b1:gone': 'mine' }).songs;
    expect(kept.map((s: any) => s.title)).toEqual(['Kilmer', 'KING', 'Yours']);
  });

  it('deletes an untouched song and flags a song they changed', () => {
    const m = M().createModel(base());
    m.remove('b0');
    m.remove('b2');
    const theirs = base();
    // A field outside the fingerprint, so the song is still recognised.
    theirs[2].featured_artists = ['[[LAN]]'];
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([expect.objectContaining({ id: 'b2:deleted' })]);
    const res = merge(m, theirs, { 'b2:deleted': 'theirs' });
    expect(res.songs.map((s: any) => s.title)).toEqual(['Your', 'KING']);
  });

  it('appends new rows and applies placements through the callback', () => {
    const m = M().createModel(base());
    const k = m.addRow({ title: 'New', upload_date: '2020-05-05' });
    m.setPlacement(k, '__first__');
    const place = jest.fn(() => true);
    const out = merge(m, base(), {}, place);
    expect(out.songs[3].title).toBe('New');
    expect(place).toHaveBeenCalledWith(out.songs, out.songs[3], '__first__');
  });

  it('reports a placement whose target is gone', () => {
    const m = M().createModel(base());
    m.setPlacement('b0', 'x');
    const out = merge(m, base(), {}, () => false);
    expect(out.lostPlacements).toEqual(['b0']);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-model.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditModel
 * In-memory state of Edit mode: the songs as loaded (base), the editor's
 * current values, new and deleted rows, cell errors and placements, plus
 * the three-way merge used at commit time. Pure: no DOM, no mw, no network.
 *
 * Row keys: 'b<index>' for songs in the loaded file, 'n<count>' for new
 * ones. They are stable while Edit mode is open, so sorting and filtering
 * never move an edit onto another song.
 */
(function (root: any) {
    'use strict';

    const SEP = String.fromCharCode(31);
    const FP_FIELDS = ['title', 'youtube_id', 'niconico_id', 'upload_date', 'version'];

    function clone(x: any) {
        return x === undefined ? undefined : JSON.parse(JSON.stringify(x));
    }

    function same(a: any, b: any) {
        return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    }

    function rowJson(song: any) {
        return JSON.stringify(song);
    }

    function fingerprint(song: any) {
        return FP_FIELDS.map(function (f) {
            const v = song && song[f];
            return v === null || v === undefined ? '' : String(v);
        }).join(SEP);
    }

    function createModel(baseSongs: any[]) {
        const rows: any[] = (baseSongs || []).map(function (s: any, i: number) {
            return { key: 'b' + i, index: i, base: clone(s), cur: clone(s), deleted: false, isNew: false };
        });
        const byKey: Record<string, any> = {};
        rows.forEach(function (r) { byKey[r.key] = r; });
        const errors: Record<string, Record<string, any>> = {};
        const placement: Record<string, string> = {};
        const listeners: Array<() => void> = [];
        let newCount = 0;

        function changed() {
            listeners.slice().forEach(function (fn) { fn(); });
        }

        function get(key: string) {
            return byKey[key] || null;
        }

        function changedFields(key: string): string[] {
            const r = byKey[key];
            if (!r || r.isNew) return [];
            const keys: Record<string, boolean> = {};
            Object.keys(r.base).forEach(function (k) { keys[k] = true; });
            Object.keys(r.cur).forEach(function (k) { keys[k] = true; });
            return Object.keys(keys).filter(function (k) { return !same(r.base[k], r.cur[k]); });
        }

        function status(key: string): string {
            const r = byKey[key];
            if (!r) return 'same';
            if (r.isNew) return 'new';
            if (r.deleted) return 'deleted';
            return changedFields(key).length || placement[key] ? 'changed' : 'same';
        }

        function set(key: string, field: string, value: any) {
            const r = byKey[key];
            if (!r) return;
            if (value === undefined) delete r.cur[field];
            else r.cur[field] = clone(value);
            changed();
        }

        function setError(key: string, field: string, message: any, level?: string) {
            if (!message) {
                if (errors[key]) delete errors[key][field];
                return;
            }
            (errors[key] = errors[key] || {})[field] = { message: String(message), level: level || 'error' };
        }

        function errorOf(key: string, field: string) {
            return (errors[key] && errors[key][field]) || null;
        }

        function allErrors() {
            const out: any[] = [];
            Object.keys(errors).forEach(function (key) {
                if (!byKey[key]) return;
                Object.keys(errors[key]).forEach(function (field) {
                    const e = errors[key][field];
                    out.push({ key: key, field: field, message: e.message, level: e.level });
                });
            });
            return out;
        }

        function addRow(entry: any) {
            newCount += 1;
            const key = 'n' + newCount;
            const r = { key: key, index: -1, base: null, cur: clone(entry || {}), deleted: false, isNew: true };
            rows.unshift(r);
            byKey[key] = r;
            changed();
            return key;
        }

        function remove(key: string) {
            const r = byKey[key];
            if (!r) return;
            if (r.isNew) {
                rows.splice(rows.indexOf(r), 1);
                delete byKey[key];
                delete errors[key];
                delete placement[key];
            } else {
                r.deleted = true;
            }
            changed();
        }

        function restore(key: string) {
            const r = byKey[key];
            if (!r) return;
            r.deleted = false;
            changed();
        }

        function revertRow(key: string) {
            const r = byKey[key];
            if (!r) return;
            if (r.isNew) { remove(key); return; }
            r.cur = clone(r.base);
            r.deleted = false;
            delete errors[key];
            delete placement[key];
            changed();
        }

        function setPlacement(key: string, afterKey: any) {
            if (!byKey[key]) return;
            if (afterKey) placement[key] = String(afterKey);
            else delete placement[key];
            changed();
        }

        function placements() {
            return Object.assign({}, placement);
        }

        function counts() {
            const c = { added: 0, changed: 0, deleted: 0 };
            rows.forEach(function (r) {
                const s = status(r.key);
                if (s === 'new') c.added++;
                else if (s === 'changed') c.changed++;
                else if (s === 'deleted') c.deleted++;
            });
            return c;
        }

        function isDirty() {
            const c = counts();
            return c.added + c.changed + c.deleted > 0;
        }

        function titleOf(r: any) {
            return String((r.cur && r.cur.title) || (r.base && r.base.title) || '(untitled)');
        }

        function diffLines() {
            const out: any[] = [];
            rows.forEach(function (r) {
                const st = status(r.key);
                if (st === 'same') return;
                const line: any = { key: r.key, kind: st, title: titleOf(r), fields: [], placed: !!placement[r.key] };
                if (st === 'changed') {
                    line.fields = changedFields(r.key).map(function (f) {
                        return { field: f, from: r.base[f], to: r.cur[f] };
                    });
                }
                out.push(line);
            });
            return out;
        }

        function summary() {
            const c = counts();
            const parts = [];
            if (c.added) parts.push(c.added + ' added');
            if (c.changed) parts.push(c.changed + ' changed');
            if (c.deleted) parts.push(c.deleted + ' deleted');
            const lines = diffLines();
            const names = lines.slice(0, 3).map(function (l: any) { return l.title.slice(0, 40); });
            return '[SonglistCRUD] ' + parts.join(', ') +
                ' (' + names.join(', ') + (lines.length > 3 ? ', …' : '') + ')';
        }

        function toDraft(baseTimestamp: any) {
            const changedList: any[] = [];
            const added: any[] = [];
            rows.forEach(function (r) {
                if (r.isNew) {
                    added.push({ row: clone(r.cur), place: placement[r.key] || null });
                    return;
                }
                const fields: Record<string, any> = {};
                changedFields(r.key).forEach(function (f) { fields[f] = r.cur[f] === undefined ? null : clone(r.cur[f]); });
                if (r.deleted || Object.keys(fields).length || placement[r.key]) {
                    changedList.push({ base: clone(r.base), fields: fields, deleted: r.deleted, place: placement[r.key] || null });
                }
            });
            return { v: 1, baseTimestamp: baseTimestamp || null, changed: changedList, added: added };
        }

        function findBase(song: any) {
            const json = rowJson(song);
            const exact = rows.filter(function (r) { return !r.isNew && rowJson(r.base) === json; });
            if (exact.length) return exact[0];
            const fp = fingerprint(song);
            const loose = rows.filter(function (r) { return !r.isNew && fingerprint(r.base) === fp; });
            return loose.length === 1 ? loose[0] : null;
        }

        function applyDraft(draft: any) {
            const lost: any[] = [];
            (draft.changed || []).forEach(function (c: any) {
                const r = findBase(c.base);
                if (!r) { lost.push(c); return; }
                Object.keys(c.fields || {}).forEach(function (f) { r.cur[f] = clone(c.fields[f]); });
                if (c.deleted) r.deleted = true;
                if (c.place) placement[r.key] = c.place;
            });
            // toDraft lists new rows newest first; re-add oldest first so
            // the order on screen comes back the same.
            (draft.added || []).slice().reverse().forEach(function (a: any) {
                const k = addRow(a.row);
                if (a.place) placement[k] = a.place;
            });
            changed();
            return lost;
        }

        function on(fn: () => void) {
            listeners.push(fn);
            return function () {
                const i = listeners.indexOf(fn);
                if (i !== -1) listeners.splice(i, 1);
            };
        }

        return {
            get: get, list: function () { return rows.slice(); },
            changedFields: changedFields, status: status, set: set,
            setError: setError, errorOf: errorOf, allErrors: allErrors,
            addRow: addRow, remove: remove, restore: restore, revertRow: revertRow,
            setPlacement: setPlacement, placements: placements,
            counts: counts, isDirty: isDirty, diffLines: diffLines, summary: summary,
            toDraft: toDraft, applyDraft: applyDraft, on: on,
        };
    }

    function setField(target: any, field: string, value: any) {
        if (value === undefined) delete target[field];
        else target[field] = clone(value);
    }

    /**
     * Three-way merge: base = file when Edit opened, mine = base + edits,
     * theirs = the file now. Returns the merged songs (not yet normalised),
     * the conflicts still needing a choice, and placements whose target is
     * gone. `resolutions` maps a conflict id to 'mine' or 'theirs'.
     */
    function merge(model: any, theirs: any[], resolutions: any, place?: any) {
        resolutions = resolutions || {};
        const out = (theirs || []).map(clone);
        const used = out.map(function () { return false; });
        const byJson: Record<string, number[]> = {};
        const byFp: Record<string, number[]> = {};
        (theirs || []).forEach(function (s: any, i: number) {
            (byJson[rowJson(s)] = byJson[rowJson(s)] || []).push(i);
            (byFp[fingerprint(s)] = byFp[fingerprint(s)] || []).push(i);
        });

        function match(baseRow: any) {
            const a = (byJson[rowJson(baseRow)] || []).filter(function (i) { return !used[i]; });
            if (a.length) return a[0];
            const b = (byFp[fingerprint(baseRow)] || []).filter(function (i) { return !used[i]; });
            return b.length === 1 ? b[0] : -1;
        }

        const conflicts: any[] = [];
        const toRemove: number[] = [];
        const objOf: Record<string, any> = {};

        model.list().forEach(function (r: any) {
            if (r.isNew || model.status(r.key) === 'same') return;
            const i = match(r.base);
            if (i !== -1) used[i] = true;

            if (r.deleted) {
                if (i === -1) return;   // already gone on the wiki
                if (rowJson(theirs[i]) === rowJson(r.base)) { toRemove.push(i); return; }
                const id = r.key + ':deleted';
                if (resolutions[id] === 'mine') toRemove.push(i);
                else if (resolutions[id] !== 'theirs') conflicts.push({ id: id, key: r.key, kind: 'deleted-changed', title: r.base.title });
                return;
            }

            if (i === -1) {
                const id = r.key + ':gone';
                if (resolutions[id] === 'mine') {
                    const o = clone(r.cur);
                    out.push(o);
                    objOf[r.key] = o;
                } else if (resolutions[id] !== 'theirs') {
                    conflicts.push({ id: id, key: r.key, kind: 'gone', title: r.cur.title });
                }
                return;
            }

            const target = out[i];
            model.changedFields(r.key).forEach(function (f: string) {
                const mine = r.cur[f];
                const their = theirs[i][f];
                if (same(their, r.base[f]) || same(their, mine)) { setField(target, f, mine); return; }
                const id = r.key + ':' + f;
                if (resolutions[id] === 'mine') setField(target, f, mine);
                else if (resolutions[id] !== 'theirs') {
                    conflicts.push({ id: id, key: r.key, kind: 'field', field: f, title: r.cur.title, mine: mine, theirs: their });
                }
            });
            objOf[r.key] = target;
        });

        const songs = out.filter(function (_s: any, i: number) { return toRemove.indexOf(i) === -1; });
        model.list().forEach(function (r: any) {
            if (!r.isNew) return;
            const o = clone(r.cur);
            songs.push(o);
            objOf[r.key] = o;
        });

        const lostPlacements: string[] = [];
        if (place) {
            const pl = model.placements();
            Object.keys(pl).forEach(function (k) {
                const o = objOf[k];
                if (o && !place(songs, o, pl[k])) lostPlacements.push(k);
            });
        }
        return { songs: songs, conflicts: conflicts, lostPlacements: lostPlacements };
    }

    root.SonglistEditModel = { createModel: createModel, merge: merge, fingerprint: fingerprint, same: same };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
```

- [ ] **Step 4: Run to see it pass**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-model.test.ts`
Expected: PASS, 20 tests.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistEdit/SonglistEditModel.ts dev-utils/gadget-test/songlist-edit-model.test.ts
git commit -m "feat(songlist-edit): edit model with drafts and three-way merge"
```

---

### Task 3: Draft storage

**Files:**
- Create: `src/gadgets/contents/SonglistEdit/SonglistEditDraft.ts`
- Create: `dev-utils/gadget-test/songlist-edit-draft.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDraft.ts');
});

const D = () => g.SonglistEditDraft;
const S = () => g.SonglistSchema;
const PAGE = 'Rinu/Songs/songs.json';

const draft = () => ({
  v: 1,
  baseTimestamp: '2026-12-17T00:00:00Z',
  changed: [{ base: { title: 'Your', youtube_id: 'Xq81mPzz0aA' }, fields: { title: 'Yours' }, deleted: false, place: null }],
  added: [{ row: { ...S().blankEntry(), title: 'New' }, place: null }],
});

beforeEach(() => localStorage.clear());

describe('SonglistEditDraft', () => {
  it('round-trips a draft', () => {
    expect(D().save(PAGE, draft())).toBe(true);
    const out = D().load(PAGE, S());
    expect(out.bad).toBe(false);
    expect(out.draft.changed[0].fields.title).toBe('Yours');
    expect(out.draft.added[0].row.title).toBe('New');
  });

  it('removes the key for an empty draft', () => {
    D().save(PAGE, draft());
    D().save(PAGE, { v: 1, baseTimestamp: null, changed: [], added: [] });
    expect(localStorage.getItem('songlist-draft:' + PAGE)).toBeNull();
  });

  it('keeps hostile strings as plain strings', () => {
    const d = draft();
    d.changed[0].fields.title = '<img src=x onerror=alert(1)>';
    D().save(PAGE, d);
    expect(D().load(PAGE, S()).draft.changed[0].fields.title).toBe('<img src=x onerror=alert(1)>');
  });

  it.each([
    ['malformed JSON', '{oops'],
    ['wrong version', JSON.stringify({ ...draft(), v: 2 })],
    ['unknown field', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { evil: 1 } }] })],
    ['read-only field', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { sort_index: 3 } }] })],
    ['object where a string belongs', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { title: { x: 1 } } }] })],
    ['non-array list', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { featured_artists: 'Rui' } }] })],
  ])('drops a draft with %s', (_name, text) => {
    localStorage.setItem('songlist-draft:' + PAGE, text);
    expect(D().load(PAGE, S())).toEqual({ draft: null, bad: true });
  });

  it('reports a failed save', () => {
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(D().save(PAGE, draft())).toBe(false);
    spy.mockRestore();
  });

  it('debounces saves', () => {
    jest.useFakeTimers();
    const results: boolean[] = [];
    const get = jest.fn(() => draft());
    const saver = D().createSaver(PAGE, get, (ok: boolean) => results.push(ok), 500);
    saver.schedule(); saver.schedule(); saver.schedule();
    jest.advanceTimersByTime(499);
    expect(get).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(results).toEqual([true]);
    jest.useRealTimers();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-draft.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditDraft
 * Edit-mode drafts in localStorage, one per songs.json page. Only changes
 * are stored (see SonglistEditModel.toDraft).
 *
 * localStorage can be written by any script on the site, so a draft is
 * untrusted input: every field must be an editable schema field with a
 * value of the right JSON type, and every value goes through
 * SonglistSchema.sanitizeValue. Anything else drops the whole draft.
 */
(function (root: any) {
    'use strict';

    const PREFIX = 'songlist-draft:';

    function isPlain(x: any) {
        return Object.prototype.toString.call(x) === '[object Object]';
    }

    function storage(): any {
        try { return root.localStorage || null; } catch (_e) { return null; }
    }

    function typeOk(type: string, v: any) {
        switch (type) {
            // A string is an invalid number the editor typed; it is kept so
            // the grid can show it as an error, as when it was typed.
            case 'int': return v === null || typeof v === 'number' || typeof v === 'string';
            case 'bool': return typeof v === 'boolean';
            case 'list':
            case 'sites': return Array.isArray(v) && v.every(function (x: any) { return typeof x === 'string'; });
            case 'services': return Array.isArray(v) && v.every(function (x: any) {
                return isPlain(x) && Object.keys(x).every(function (k) { return typeof x[k] === 'string'; });
            });
            default: return v === null || typeof v === 'string';
        }
    }

    function cleanFields(fields: any, baseRow: any, Schema: any): any {
        if (!isPlain(fields)) return null;
        const entry = Object.assign({}, baseRow || {}, fields);
        const out: Record<string, any> = {};
        const keys = Object.keys(fields);
        for (let i = 0; i < keys.length; i++) {
            const f = Schema.BY_KEY[keys[i]];
            if (!f || f.type === 'derived' || f.readOnly) return null;
            if (!typeOk(f.type, fields[keys[i]])) return null;
            // Invalid values are kept: the grid shows them as errors, exactly
            // as when they were typed.
            out[keys[i]] = Schema.sanitizeValue(keys[i], fields[keys[i]], entry).value;
        }
        return out;
    }

    function validate(raw: any, Schema: any): any {
        if (!isPlain(raw) || raw.v !== 1 || !Array.isArray(raw.changed) || !Array.isArray(raw.added)) return null;
        const out: any = {
            v: 1,
            baseTimestamp: typeof raw.baseTimestamp === 'string' ? raw.baseTimestamp : null,
            changed: [],
            added: [],
        };
        for (let i = 0; i < raw.changed.length; i++) {
            const c = raw.changed[i];
            if (!isPlain(c) || !isPlain(c.base)) return null;
            const fields = cleanFields(c.fields, c.base, Schema);
            if (!fields) return null;
            out.changed.push({ base: c.base, fields: fields, deleted: c.deleted === true, place: typeof c.place === 'string' ? c.place : null });
        }
        for (let i = 0; i < raw.added.length; i++) {
            const a = raw.added[i];
            if (!isPlain(a)) return null;
            const row = cleanFields(a.row, {}, Schema);
            if (!row) return null;
            out.added.push({ row: Object.assign(Schema.blankEntry(), row), place: typeof a.place === 'string' ? a.place : null });
        }
        return out;
    }

    function save(jsonPage: string, draft: any): boolean {
        const s = storage();
        if (!s) return false;
        try {
            if (!draft.changed.length && !draft.added.length) s.removeItem(PREFIX + jsonPage);
            else s.setItem(PREFIX + jsonPage, JSON.stringify(draft));
            return true;
        } catch (_e) {
            return false;
        }
    }

    function load(jsonPage: string, Schema: any): any {
        const s = storage();
        if (!s) return { draft: null, bad: false };
        let text: any = null;
        try { text = s.getItem(PREFIX + jsonPage); } catch (_e) { return { draft: null, bad: false }; }
        if (!text) return { draft: null, bad: false };
        let raw: any;
        try { raw = JSON.parse(text); } catch (_e) { return { draft: null, bad: true }; }
        const d = validate(raw, Schema);
        return d ? { draft: d, bad: false } : { draft: null, bad: true };
    }

    function clear(jsonPage: string) {
        const s = storage();
        if (!s) return;
        try { s.removeItem(PREFIX + jsonPage); } catch (_e) { /* nothing to do */ }
    }

    function createSaver(jsonPage: string, getDraft: () => any, onResult: (ok: boolean) => void, delay?: number) {
        let timer: any = null;
        function flush() {
            if (timer) { clearTimeout(timer); timer = null; }
            onResult(save(jsonPage, getDraft()));
        }
        return {
            schedule: function () {
                if (timer) clearTimeout(timer);
                timer = setTimeout(flush, delay === undefined ? 500 : delay);
            },
            flush: flush,
            cancel: function () {
                if (timer) { clearTimeout(timer); timer = null; }
            },
        };
    }

    root.SonglistEditDraft = { save: save, load: load, clear: clear, createSaver: createSaver, validate: validate };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
```

- [ ] **Step 4: Run to see it pass**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-draft.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistEdit/SonglistEditDraft.ts dev-utils/gadget-test/songlist-edit-draft.test.ts
git commit -m "feat(songlist-edit): validated localStorage drafts"
```

---

### Task 4: Paste parsing

**Files:**
- Create: `src/gadgets/contents/SonglistEdit/SonglistPaste.ts`
- Create: `dev-utils/gadget-test/songlist-edit-paste.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistPaste.ts');
});

const P = () => g.SonglistPaste;

describe('SonglistPaste.extractId', () => {
  it.each([
    ['https://youtu.be/N2oCvXq3rOc', 'youtube_id', 'N2oCvXq3rOc'],
    ['https://www.youtube.com/watch?v=N2oCvXq3rOc&t=3', 'youtube_id', 'N2oCvXq3rOc'],
    ['https://youtube.com/shorts/N2oCvXq3rOc', 'youtube_id', 'N2oCvXq3rOc'],
    ['https://www.nicovideo.jp/watch/sm12345', 'niconico_id', 'sm12345'],
    ['https://www.bilibili.com/video/BV1xx411c7mD/', 'bilibili_id', 'BV1xx411c7mD'],
  ])('reads %s', (url, field, id) => {
    expect(P().extractId(url)).toEqual({ field, id });
  });

  it.each([
    'https://evil.example/watch?v=N2oCvXq3rOc',
    'javascript:alert(1)//youtu.be/N2oCvXq3rOc',
    'https://youtu.be/N2oCvXq3rOc"><img src=x>',
  ])('refuses %s', (url) => {
    expect(P().extractId(url)).toBeNull();
  });
});

describe('SonglistPaste.parse', () => {
  it('reads a header row', () => {
    const p = P().parse('Title\tDate\tYouTube\nKilmer\t2020-05-05\tN2oCvXq3rOc');
    expect(p.hasHeader).toBe(true);
    expect(p.columns).toEqual(['title', 'upload_date', 'youtube_id']);
    expect(p.rows).toEqual([['Kilmer', '2020-05-05', 'N2oCvXq3rOc']]);
  });

  it('guesses columns from content', () => {
    const p = P().parse('Kilmer\t2020-05-05\tN2oCvXq3rOc\nKING\t2020-08-04\tcm3xEe8bWv8');
    expect(p.hasHeader).toBe(false);
    expect(p.columns).toEqual(['title', 'upload_date', 'youtube_id']);
  });

  it('treats a list of URLs as one ID column', () => {
    const p = P().parse('https://youtu.be/N2oCvXq3rOc\nhttps://youtu.be/cm3xEe8bWv8\n');
    expect(p.columns).toEqual(['youtube_id']);
    expect(p.rows).toHaveLength(2);
  });
});

describe('SonglistPaste.build', () => {
  it('builds rows, normalises dots in dates and splits featured artists', () => {
    const out = P().build([['Kilmer', '2020.05.05', '[[Rui]], [[LAN]]']], ['title', 'upload_date', 'featured_artists'], []);
    expect(out.entries[0]).toMatchObject({ title: 'Kilmer', upload_date: '2020-05-05', featured_artists: ['[[Rui]]', '[[LAN]]'], song_type: 'cover' });
    expect(out.errors).toEqual([]);
  });

  it('flags songs already in the list', () => {
    const out = P().build([['https://youtu.be/N2oCvXq3rOc'], ['https://youtu.be/cm3xEe8bWv8']], ['youtube_id'], [{ youtube_id: 'N2oCvXq3rOc' }]);
    expect(out.duplicates).toEqual([0]);
  });

  it('reports a hostile ID as an error', () => {
    const out = P().build([['}}{{evil']], ['youtube_id'], []);
    expect(out.errors).toEqual([expect.objectContaining({ row: 0, field: 'youtube_id' })]);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-paste.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistPaste
 * Turns pasted text (cells copied from a spreadsheet, or one video URL per
 * line) into songs.json entries. Pure: no DOM, no mw, no network.
 * Every value goes through SonglistSchema.sanitizeValue.
 */
(function (root: any) {
    'use strict';

    // Whole-string matches only, so nothing after the ID can ride along.
    const URL_RULES = [
        { field: 'youtube_id', re: /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s"<>]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/][^\s"<>]*)?$/ },
        { field: 'niconico_id', re: /^https?:\/\/(?:www\.|sp\.)?(?:nicovideo\.jp\/watch\/|nico\.ms\/)((?:sm|nm|so)\d+)(?:[?#/][^\s"<>]*)?$/ },
        { field: 'bilibili_id', re: /^https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]{10}|av\d+)(?:[?#/][^\s"<>]*)?$/ },
    ];

    const HEADERS: Record<string, string> = {
        'title': 'title', 'song': 'title', 'name': 'title',
        'date': 'upload_date', 'upload date': 'upload_date', 'uploaded': 'upload_date',
        'youtube': 'youtube_id', 'yt': 'youtube_id',
        'niconico': 'niconico_id', 'nicovideo': 'niconico_id', 'nnd': 'niconico_id', 'nico': 'niconico_id',
        'bilibili': 'bilibili_id', 'bb': 'bilibili_id',
        'featured': 'featured_artists', 'feat': 'featured_artists', 'featured artists': 'featured_artists',
        'type': 'song_type', 'song type': 'song_type',
        'translation': 'title_translation', 'version': 'version', 'notes': 'notes', 'note': 'notes',
    };

    const FIELD_CHOICES = ['ignore', 'title', 'upload_date', 'youtube_id', 'niconico_id', 'bilibili_id',
        'featured_artists', 'song_type', 'title_translation', 'version', 'notes'];

    const GUESS_ORDER = ['youtube_id', 'niconico_id', 'bilibili_id', 'upload_date'];

    function S() { return root.SonglistSchema; }

    function extractId(text: any): any {
        const t = String(text || '').trim();
        for (let i = 0; i < URL_RULES.length; i++) {
            const m = URL_RULES[i].re.exec(t);
            if (m && !S().sanitizeValue(URL_RULES[i].field, m[1], {}).error) {
                return { field: URL_RULES[i].field, id: m[1] };
            }
        }
        return null;
    }

    function looksLike(field: string, v: string) {
        const x = extractId(v);
        if (x) return x.field === field;
        if (field === 'upload_date') return /^\d{4}(?:[-.]\d{1,2}(?:[-.]\d{1,2})?)?$/.test(v);
        return !S().sanitizeValue(field, v, {}).error;
    }

    function guessColumn(values: string[]) {
        const vals = values.filter(function (v) { return v !== ''; });
        if (!vals.length) return 'ignore';
        for (let i = 0; i < GUESS_ORDER.length; i++) {
            const f = GUESS_ORDER[i];
            const hits = vals.filter(function (v) { return looksLike(f, v); }).length;
            if (hits / vals.length >= 0.6) return f;
        }
        return 'text';
    }

    function parse(text: any) {
        const lines = String(text || '').split(/\r?\n/)
            .filter(function (l) { return l.trim() !== ''; })
            .map(function (l) { return l.split('\t').map(function (c) { return c.trim(); }); });
        if (!lines.length) return { columns: [], rows: [], hasHeader: false };
        const width = Math.max.apply(null, lines.map(function (l) { return l.length; }));
        const padded = lines.map(function (l) {
            const c = l.slice();
            while (c.length < width) c.push('');
            return c;
        });
        const head = padded[0].map(function (c) { return HEADERS[c.toLowerCase()] || null; });
        const hasHeader = head.filter(Boolean).length >= Math.ceil(width / 2);
        const rows = hasHeader ? padded.slice(1) : padded;

        let columns: string[];
        if (hasHeader) {
            columns = head.map(function (h) { return h || 'ignore'; });
        } else {
            let titled = false;
            columns = [];
            for (let c = 0; c < width; c++) {
                const guess = guessColumn(rows.map(function (r) { return r[c]; }));
                if (guess !== 'text') columns.push(guess);
                else if (!titled) { titled = true; columns.push('title'); }
                else columns.push('ignore');
            }
        }
        // One column per field: a later duplicate guess is ignored.
        const seen: Record<string, boolean> = {};
        columns = columns.map(function (f) {
            if (f === 'ignore') return f;
            if (seen[f]) return 'ignore';
            seen[f] = true;
            return f;
        });
        return { columns: columns, rows: rows, hasHeader: hasHeader };
    }

    function toValue(field: string, raw: string): any {
        if (field === 'featured_artists') return raw === '' ? [] : raw.split(/\s*[,、]\s*/).filter(Boolean);
        if (field === 'notes') return raw === '' ? [] : [raw];
        if (field === 'youtube_id' || field === 'niconico_id' || field === 'bilibili_id') {
            if (raw === '') return null;
            const x = extractId(raw);
            return x && x.field === field ? x.id : raw;
        }
        if (field === 'upload_date') return raw.replace(/\./g, '-');
        return raw === '' ? null : raw;
    }

    function build(rows: string[][], columns: string[], existing: any[]) {
        const yt: Record<string, boolean> = {};
        const nnd: Record<string, boolean> = {};
        (existing || []).forEach(function (s: any) {
            if (s.youtube_id) yt[String(s.youtube_id)] = true;
            if (s.niconico_id) nnd[String(s.niconico_id)] = true;
        });
        const entries: any[] = [];
        const errors: any[] = [];
        const duplicates: number[] = [];
        rows.forEach(function (cells, r) {
            const entry = S().blankEntry();
            columns.forEach(function (field, c) {
                if (field === 'ignore') return;
                const raw = cells[c] || '';
                if (raw === '' && field === 'song_type') return;
                const v = toValue(field, raw);
                const res = S().sanitizeValue(field, v, entry);
                entry[field] = res.value;
                if (res.error) errors.push({ row: r, field: field, message: res.error });
            });
            if ((entry.youtube_id && yt[entry.youtube_id]) || (entry.niconico_id && nnd[entry.niconico_id])) {
                duplicates.push(r);
            }
            entries.push(entry);
        });
        return { entries: entries, errors: errors, duplicates: duplicates };
    }

    root.SonglistPaste = { extractId: extractId, parse: parse, build: build, FIELD_CHOICES: FIELD_CHOICES };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
```

- [ ] **Step 4: Run to see it pass**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-paste.test.ts`
Expected: PASS, 14 tests.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistEdit/SonglistPaste.ts dev-utils/gadget-test/songlist-edit-paste.test.ts
git commit -m "feat(songlist-edit): paste parsing with column guesses and URL IDs"
```

---

### Task 5: Dialog helper and commit logic

**Files:**
- Create: `src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts`
- Create: `src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts`
- Create: `dev-utils/gadget-test/songlist-edit-commit.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts');
});

const C = () => g.SonglistEditCommit;
const M = () => g.SonglistEditModel;

const base = () => [
  { title: 'Kilmer', youtube_id: 'N2oCvXq3rOc', upload_date: '2020-05-05' },
  { title: 'Dirty', youtube_id: 'not-an-id', upload_date: '2020-06-01' },
];

describe('SonglistEditCommit checks', () => {
  it('never blocks on untouched old values', () => {
    const m = M().createModel(base());
    expect(C().blockers(m)).toEqual([]);
  });

  it('blocks on an invalid edited field and clears when set back', () => {
    const m = M().createModel(base());
    m.set('b0', 'youtube_id', '}}{{evil');
    C().check(m, 'b0', 'youtube_id');
    expect(C().blockers(m)).toEqual([expect.objectContaining({ key: 'b0', field: 'youtube_id' })]);
    m.set('b0', 'youtube_id', 'N2oCvXq3rOc');
    C().check(m, 'b0', 'youtube_id');
    expect(C().blockers(m)).toEqual([]);
  });

  it('only warns about an odd date', () => {
    const m = M().createModel(base());
    m.set('b0', 'upload_date', 'someday');
    C().check(m, 'b0', 'upload_date');
    expect(m.errorOf('b0', 'upload_date').level).toBe('warning');
    expect(C().blockers(m)).toEqual([]);
  });

  it('checks every field of a new row', () => {
    const m = M().createModel(base());
    m.addRow({ ...g.SonglistSchema.blankEntry(), youtube_id: 'bad' });
    expect(C().blockers(m)).toEqual([expect.objectContaining({ field: 'youtube_id' })]);
  });
});

describe('SonglistEditCommit.run', () => {
  function api(theirs: any[], writes: any[], failFirst = false) {
    let calls = 0;
    return {
      readJson: () => Promise.resolve({ songs: JSON.parse(JSON.stringify(theirs)), timestamp: 't1', curtimestamp: 't2' }),
      writeJson: (_page: string, songs: any[], summary: string, guard: any) => {
        calls++;
        if (failFirst && calls === 1) return Promise.reject('editconflict');
        writes.push({ songs, summary, guard });
        return Promise.resolve({});
      },
      apiErrorMessage: (code: any) => 'failed: ' + code,
      applyPlacement: () => true,
    };
  }

  it('writes the merged, normalised file once with a summary and the guard', async () => {
    const writes: any[] = [];
    g.SonglistCRUDApi = api(base(), writes);
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const res = await C().run({ model: m, jsonPage: 'X/Songs/songs.json', choices: {} });
    expect(res.status).toBe('saved');
    expect(writes).toHaveLength(1);
    expect(writes[0].songs.find((s: any) => s.title === 'Kilmer').niconico_id).toBe('sm1');
    expect(writes[0].summary).toBe('[SonglistCRUD] 1 changed (Kilmer)');
    expect(writes[0].guard).toEqual({ basetimestamp: 't1', starttimestamp: 't2' });
  });

  it('retries after an edit conflict', async () => {
    const writes: any[] = [];
    g.SonglistCRUDApi = api(base(), writes, true);
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    expect((await C().run({ model: m, jsonPage: 'X', choices: {} })).status).toBe('saved');
    expect(writes).toHaveLength(1);
  });

  it('stops on conflicts without writing', async () => {
    const writes: any[] = [];
    const theirs = base();
    theirs[0].niconico_id = 'sm2';
    g.SonglistCRUDApi = api(theirs, writes);
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const res = await C().run({ model: m, jsonPage: 'X', choices: {} });
    expect(res.status).toBe('conflicts');
    expect(writes).toHaveLength(0);
  });
});

describe('SonglistEditCommit review body', () => {
  it('shows hostile titles as text', () => {
    const m = M().createModel([{ title: '<img src=x onerror=alert(1)>', upload_date: '2020-01-01' }]);
    m.set('b0', 'version', 'v2');
    const body = C().reviewBody(m, () => undefined);
    expect(body.querySelector('img')).toBeNull();
    expect(body.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-commit.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement the dialog helper**

`SonglistEditDialog.ts`:

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditDialog
 * A small modal: title, body (text or a node), and buttons. Resolves with
 * the id of the button pressed, or opts.cancelId on Escape.
 * opts.onReady receives { dialog, footer, close(id) }.
 */
(function (root: any) {
    'use strict';

    function el(tag: string, cls?: string | null, text?: string | null): any {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }

    function open(opts: any): Promise<string> {
        return new Promise(function (resolve) {
            const prev: any = document.activeElement;
            const overlay = el('div', 'sle-overlay');
            overlay.setAttribute('role', 'presentation');
            const dlg = el('div', 'sle-dialog');
            dlg.setAttribute('role', 'dialog');
            dlg.setAttribute('aria-modal', 'true');
            dlg.setAttribute('aria-label', opts.title);
            dlg.appendChild(el('h3', 'sle-dialog-title', opts.title));
            const body = el('div', 'sle-dialog-body');
            if (typeof opts.body === 'string') body.textContent = opts.body;
            else if (opts.body) body.appendChild(opts.body);
            dlg.appendChild(body);
            const foot = el('div', 'sle-dialog-foot');

            let closed = false;
            function done(id: string) {
                if (closed) return;
                closed = true;
                document.removeEventListener('keydown', onKey, true);
                overlay.remove();
                if (prev && prev.focus) prev.focus();
                resolve(id);
            }
            function onKey(e: any) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    done(opts.cancelId || 'cancel');
                }
            }

            (opts.buttons || []).forEach(function (b: any) {
                const btn = el('button', 'sle-btn' + (b.primary ? ' sle-btn--primary' : '') + (b.danger ? ' sle-btn--danger' : ''), b.label);
                btn.type = 'button';
                btn.dataset.id = b.id;
                if (b.disabled) btn.disabled = true;
                btn.addEventListener('click', function () { done(b.id); });
                foot.appendChild(btn);
            });
            dlg.appendChild(foot);
            overlay.appendChild(dlg);
            document.body.appendChild(overlay);
            document.addEventListener('keydown', onKey, true);
            const first = foot.querySelector('.sle-btn--primary:not([disabled])') || foot.querySelector('button');
            if (first) first.focus();
            if (opts.onReady) opts.onReady({ dialog: dlg, footer: foot, close: done });
        });
    }

    root.SonglistEditDialog = { open: open, el: el };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
```

- [ ] **Step 4: Implement the commit logic**

`SonglistEditCommit.ts`:

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditCommit
 * Field checks, what blocks Commit, the Review and conflict bodies, and the
 * commit run: re-read the file, merge, normalise, write once.
 * All data reaches the DOM through textContent.
 */
(function (root: any) {
    'use strict';

    function S() { return root.SonglistSchema; }
    function el(tag: string, cls?: string | null, text?: string | null): any {
        return root.SonglistEditDialog.el(tag, cls, text);
    }

    // Re-check one field after an edit. Only fields that differ from the
    // loaded file are checked, so old dirty values never block. A bad date
    // is only a warning.
    function check(model: any, key: string, field: string) {
        const r = model.get(key);
        if (!r) return;
        if (!r.isNew && model.changedFields(key).indexOf(field) === -1) {
            model.setError(key, field, null);
            return;
        }
        const res = S().sanitizeValue(field, r.cur[field], r.cur);
        if (res.error) model.setError(key, field, res.error, field === 'upload_date' ? 'warning' : 'error');
        else model.setError(key, field, res.warning, 'warning');
    }

    function blockers(model: any) {
        const out = model.allErrors().filter(function (e: any) { return e.level === 'error'; });
        model.list().forEach(function (r: any) {
            if (!r.isNew) return;
            S().validateEntry(r.cur).forEach(function (p: any) {
                if (p.field === 'upload_date') return;
                const dup = out.some(function (e: any) { return e.key === r.key && e.field === p.field; });
                if (!dup) out.push({ key: r.key, field: p.field, message: p.message, level: 'error' });
            });
        });
        return out;
    }

    function fmt(v: any): string {
        if (v === null || v === undefined || v === '') return '(empty)';
        if (Array.isArray(v)) {
            return v.length ? v.map(function (x: any) { return typeof x === 'string' ? x : JSON.stringify(x); }).join(', ') : '(empty)';
        }
        if (typeof v === 'boolean') return v ? 'yes' : 'no';
        return typeof v === 'string' ? v : JSON.stringify(v);
    }

    function label(field: string) {
        const f = S().BY_KEY[field];
        return f ? f.label : field;
    }

    function titleOf(model: any, key: string) {
        const r = model.get(key);
        return String((r && r.cur && r.cur.title) || '(untitled)');
    }

    function reviewBody(model: any, onJump: (key: string, field: string) => void) {
        const body = el('div', 'sle-review');
        const errs = blockers(model);
        if (errs.length) {
            body.appendChild(el('h4', null, 'Fix these first'));
            const ul = el('ul', 'sle-review-errors');
            errs.forEach(function (e: any) {
                const li = el('li');
                const b = el('button', 'sle-link', titleOf(model, e.key) + ' — ' + label(e.field) + ': ' + e.message);
                b.type = 'button';
                b.addEventListener('click', function () { onJump(e.key, e.field); });
                li.appendChild(b);
                ul.appendChild(li);
            });
            body.appendChild(ul);
        }
        const lines = model.diffLines();
        [['new', 'Added'], ['changed', 'Changed'], ['deleted', 'Deleted']].forEach(function (g) {
            const group = lines.filter(function (l: any) { return l.kind === g[0]; });
            if (!group.length) return;
            body.appendChild(el('h4', null, g[1] + ' (' + group.length + ')'));
            const ul = el('ul', 'sle-review-list');
            group.forEach(function (l: any) {
                let text = l.title;
                if (l.kind === 'changed') {
                    const parts = l.fields.map(function (f: any) { return label(f.field) + ': ' + fmt(f.from) + ' → ' + fmt(f.to); });
                    if (l.placed) parts.push('placement changed');
                    text += ' — ' + parts.join('; ');
                }
                ul.appendChild(el('li', null, text));
            });
            body.appendChild(ul);
        });
        if (!lines.length) body.appendChild(el('p', null, 'No changes.'));
        return body;
    }

    function conflictTitle(c: any) {
        const t = String(c.title || '(untitled)');
        if (c.kind === 'field') return t + ' — ' + label(c.field) + ' was also changed on the wiki';
        if (c.kind === 'gone') return t + ' was removed from the wiki after you opened Edit';
        return t + ' was changed on the wiki, and you deleted it';
    }

    function conflictOptions(c: any) {
        if (c.kind === 'field') return [['mine', 'Keep mine: ' + fmt(c.mine)], ['theirs', 'Keep theirs: ' + fmt(c.theirs)]];
        if (c.kind === 'gone') return [['mine', 'Add it back with my changes'], ['theirs', 'Leave it removed']];
        return [['mine', 'Delete it anyway'], ['theirs', 'Keep it']];
    }

    function conflictBody(conflicts: any[], choices: any, onChoice: () => void) {
        const body = el('div', 'sle-review');
        body.appendChild(el('p', null, 'Someone saved this list after you opened Edit. Your other changes merge on their own; choose for these:'));
        conflicts.forEach(function (c: any) {
            const box = el('fieldset', 'sle-conflict');
            box.appendChild(el('legend', null, conflictTitle(c)));
            conflictOptions(c).forEach(function (o: string[]) {
                const l = el('label', 'sle-conflict-opt');
                const radio = el('input');
                radio.type = 'radio';
                radio.name = 'sle-c-' + c.id;
                radio.value = o[0];
                radio.checked = choices[c.id] === o[0];
                radio.addEventListener('change', function () { choices[c.id] = o[0]; onChoice(); });
                l.append(radio, document.createTextNode(' ' + o[1]));
                box.appendChild(l);
            });
            body.appendChild(box);
        });
        return body;
    }

    function run(ctx: any): Promise<any> {
        const Api = root.SonglistCRUDApi;
        let tries = 0;
        function attempt(): Promise<any> {
            tries += 1;
            return Promise.resolve(Api.readJson(ctx.jsonPage)).then(function (fresh: any) {
                const m = root.SonglistEditModel.merge(ctx.model, fresh.songs, ctx.choices, Api.applyPlacement);
                if (m.conflicts.length) return { status: 'conflicts', conflicts: m.conflicts };
                const songs = S().normalizeForWrite(m.songs);
                return Promise.resolve(Api.writeJson(ctx.jsonPage, songs, ctx.model.summary(),
                    { basetimestamp: fresh.timestamp, starttimestamp: fresh.curtimestamp }))
                    .then(function () {
                        return { status: 'saved', lostPlacements: m.lostPlacements };
                    }, function (code: any, result?: any) {
                        if (code === 'editconflict' && tries < 3) return attempt();
                        return { status: 'error', message: Api.apiErrorMessage(code, result, 'Commit failed') };
                    });
            }, function (code: any, result?: any) {
                return { status: 'error', message: Api.apiErrorMessage(code, result, 'Could not read the song list') };
            });
        }
        return attempt();
    }

    root.SonglistEditCommit = {
        check: check, blockers: blockers, reviewBody: reviewBody,
        conflictBody: conflictBody, run: run, fmt: fmt,
    };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
```

Note: `Promise.resolve(jqPromise).then(fn, errFn)` hands `errFn` only the first rejection argument (the error code). That is enough for `apiErrorMessage`, which also accepts a bare code.

- [ ] **Step 5: Run to see it pass**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-commit.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 6: Commit**

```bash
git add src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts dev-utils/gadget-test/songlist-edit-commit.test.ts
git commit -m "feat(songlist-edit): commit checks, review, conflicts, single-write run"
```

---

### Task 6: Side panel

**Files:**
- Create: `src/gadgets/contents/SonglistEdit/SonglistEditPanel.ts`
- Create: `dev-utils/gadget-test/songlist-edit-panel.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistPaste.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditPanel.ts');
  g.SonglistCRUDApi = { PLACE_FIRST: '__first__', identity: (s: any) => s.title };
});

function setup() {
  document.body.innerHTML = '';
  const m = g.SonglistEditModel.createModel([
    { title: 'A', youtube_id: 'N2oCvXq3rOc', upload_date: '2020-05-05', is_original: false },
    { title: 'B', upload_date: '2020-05-05' },
  ]);
  const calls: any[] = [];
  g.SonglistEditPanel.open({
    model: m, key: 'b0',
    setValue: (k: string, f: string, v: any) => { m.set(k, f, v); calls.push([f, v]); },
    onChange: () => undefined, onRevert: () => undefined, onDelete: () => undefined,
  });
  return { m, calls, panel: document.querySelector('.sle-panel') as HTMLElement };
}

describe('SonglistEditPanel', () => {
  it('shows the song title as text', () => {
    const { panel } = setup();
    expect(panel.querySelector('.sle-panel-head b')!.textContent).toBe('A');
  });

  it('sets a flag from its checkbox', () => {
    const { panel, calls } = setup();
    const cb = panel.querySelector('[data-field="is_original"] input') as HTMLInputElement;
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    expect(calls).toContainEqual(['is_original', true]);
  });

  it('sets sites from the checkboxes', () => {
    const { panel, calls } = setup();
    const yt = panel.querySelector('[data-field="deleted_sites"] input[value="yt"]') as HTMLInputElement;
    yt.checked = true;
    yt.dispatchEvent(new Event('change', { bubbles: true }));
    expect(calls).toContainEqual(['deleted_sites', ['yt']]);
  });

  it('reads a Bilibili URL as its ID', () => {
    const { panel, calls } = setup();
    const input = panel.querySelector('[data-field="bilibili_id"] input') as HTMLInputElement;
    input.value = 'https://www.bilibili.com/video/BV1xx411c7mD/';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(calls).toContainEqual(['bilibili_id', 'BV1xx411c7mD']);
  });

  it('offers same-day songs for placement', () => {
    const { panel, m } = setup();
    const sel = panel.querySelector('[data-field="placement"] select') as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(['Keep the current order', 'First of the day', 'After: B']);
    sel.value = 'B';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.placements()).toEqual({ b0: 'B' });
  });

  it('closes on Escape', () => {
    const { panel } = setup();
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.sle-panel')).toBeNull();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-panel.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditPanel
 * Side panel for one song's less common fields, its placement among songs
 * of the same day, and Revert / Delete. Edits go through ctx.setValue, so
 * they land in the same draft as the grid's.
 */
(function (root: any) {
    'use strict';

    const PANEL = ['bilibili_id', 'title_translation', 'title_note', 'version', 'youtube_timestamp',
        'status', 'is_original', 'is_self_cover', 'notes', 'orikyoku_with', 'other_services',
        'deleted_sites', 'privated_sites'];
    const SITES = [['yt', 'YouTube'], ['nnd', 'NicoNico'], ['bb', 'Bilibili']];

    function S() { return root.SonglistSchema; }
    function el(tag: string, cls?: string | null, text?: string | null): any {
        return root.SonglistEditDialog.el(tag, cls, text);
    }

    let current: any = null;

    function close() {
        if (current) { current.remove(); current = null; }
    }

    function ensureStatusList() {
        if (document.getElementById('sle-status')) return;
        const dl = el('datalist');
        dl.id = 'sle-status';
        S().STATUS_SUGGESTIONS.forEach(function (v: string) {
            const o = el('option');
            o.value = v;
            dl.appendChild(o);
        });
        document.body.appendChild(dl);
    }

    function fieldRow(ctx: any, key: string) {
        const f = S().BY_KEY[key];
        const v = ctx.model.get(ctx.key).cur[key];
        const wrap = el('div', 'sle-field');
        wrap.dataset.field = key;
        wrap.appendChild(el('span', 'sle-field-label', f.label));
        const msg = el('span', 'sle-field-error');
        function showError() {
            const err = ctx.model.errorOf(ctx.key, key);
            msg.textContent = err ? err.message : '';
        }
        function commit(value: any) {
            ctx.setValue(ctx.key, key, value);
            ctx.onChange(ctx.key);
            showError();
        }

        let input: any;
        if (f.type === 'bool') {
            input = el('input');
            input.type = 'checkbox';
            input.checked = !!v;
            input.addEventListener('change', function () { commit(input.checked); });
        } else if (f.type === 'sites') {
            input = el('span', 'sle-sites');
            SITES.forEach(function (s) {
                const l = el('label');
                const cb = el('input');
                cb.type = 'checkbox';
                cb.value = s[0];
                cb.checked = Array.isArray(v) && v.indexOf(s[0]) !== -1;
                l.append(cb, document.createTextNode(' ' + s[1]));
                input.appendChild(l);
            });
            input.addEventListener('change', function () {
                commit(Array.prototype.filter.call(input.querySelectorAll('input'), function (c: any) { return c.checked; })
                    .map(function (c: any) { return c.value; }));
            });
        } else if (f.type === 'list' || f.type === 'services') {
            input = el('textarea', 'sle-textarea');
            input.rows = 3;
            input.value = f.type === 'services'
                ? (Array.isArray(v) ? v : []).map(function (s: any) { return (s.service_name || '') + ' ' + (s.video_link || ''); }).join('\n')
                : (Array.isArray(v) ? v : []).join('\n');
            input.placeholder = f.type === 'services' ? 'one per line: soundcloud https://…' : 'one per line';
            input.addEventListener('change', function () {
                const lines = input.value.split(/\r?\n/).map(function (l: string) { return l.trim(); }).filter(Boolean);
                commit(f.type === 'services'
                    ? lines.map(function (l: string) {
                        const i = l.search(/\s/);
                        return i === -1 ? { service_name: l, video_link: '' } : { service_name: l.slice(0, i), video_link: l.slice(i).trim() };
                    })
                    : lines);
            });
        } else {
            input = el('input', 'sle-input');
            input.type = 'text';
            input.value = v === null || v === undefined ? '' : String(v);
            if (key === 'status') { ensureStatusList(); input.setAttribute('list', 'sle-status'); }
            input.addEventListener('change', function () {
                const t = input.value.trim();
                if (f.type === 'id') {
                    const x = t ? root.SonglistPaste.extractId(t) : null;
                    commit(t === '' ? null : (x && x.field === key ? x.id : t));
                } else if (key === 'status') {
                    commit(t);
                } else {
                    commit(t === '' ? null : (f.type === 'int' ? t : input.value));
                }
            });
        }
        input.setAttribute('aria-label', f.label);
        wrap.append(input, msg);
        showError();
        return wrap;
    }

    function placementRow(ctx: any) {
        const Api = root.SonglistCRUDApi;
        const r = ctx.model.get(ctx.key);
        const day = S().dateSortKey(r.cur);
        const wrap = el('div', 'sle-field');
        wrap.dataset.field = 'placement';
        wrap.appendChild(el('span', 'sle-field-label', 'Placement'));
        const sel = el('select', 'sle-input');
        sel.setAttribute('aria-label', 'Placement');
        const keep = el('option', null, 'Keep the current order');
        keep.value = '';
        const first = el('option', null, 'First of the day');
        first.value = Api.PLACE_FIRST;
        sel.append(keep, first);
        ctx.model.list().forEach(function (o: any) {
            if (o.key === ctx.key || o.deleted || S().dateSortKey(o.cur) !== day) return;
            const opt = el('option', null, 'After: ' + String(o.cur.title || '(untitled)'));
            opt.value = Api.identity(o.cur);
            sel.appendChild(opt);
        });
        sel.value = ctx.model.placements()[ctx.key] || '';
        sel.disabled = day === '9999-12-31';
        sel.addEventListener('change', function () {
            ctx.model.setPlacement(ctx.key, sel.value || null);
            ctx.onChange(ctx.key);
        });
        wrap.appendChild(sel);
        return wrap;
    }

    function open(ctx: any) {
        close();
        const r = ctx.model.get(ctx.key);
        if (!r) return;
        const panel = el('aside', 'sle-panel');
        panel.setAttribute('aria-label', 'Song details');
        const head = el('div', 'sle-panel-head');
        head.appendChild(el('b', null, String(r.cur.title || '(untitled)')));
        const x = el('button', 'sle-panel-close', '×');
        x.type = 'button';
        x.setAttribute('aria-label', 'Close details');
        x.addEventListener('click', close);
        head.appendChild(x);
        panel.appendChild(head);
        PANEL.forEach(function (key) { panel.appendChild(fieldRow(ctx, key)); });
        panel.appendChild(placementRow(ctx));
        const actions = el('div', 'sle-panel-actions');
        const rev = el('button', 'sle-btn', 'Revert row');
        rev.type = 'button';
        rev.addEventListener('click', function () { ctx.onRevert(ctx.key); close(); });
        const del = el('button', 'sle-btn sle-btn--danger', 'Delete row');
        del.type = 'button';
        del.addEventListener('click', function () { ctx.onDelete(ctx.key); close(); });
        actions.append(rev, del);
        panel.appendChild(actions);
        panel.addEventListener('keydown', function (e: any) { if (e.key === 'Escape') close(); });
        document.body.appendChild(panel);
        current = panel;
        const firstInput = panel.querySelector('input, textarea, select');
        if (firstInput) firstInput.focus();
    }

    root.SonglistEditPanel = { open: open, close: close };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
```

- [ ] **Step 4: Run to see it pass**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-panel.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistEdit/SonglistEditPanel.ts dev-utils/gadget-test/songlist-edit-panel.test.ts
git commit -m "feat(songlist-edit): side panel for rare fields and placement"
```

---

### Task 7: The grid

**Files:**
- Create: `src/gadgets/contents/SonglistEdit/SonglistEditGrid.ts`
- Create: `dev-utils/gadget-test/songlist-edit-grid.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  g.mediaWiki = { util: { getUrl: (t: string) => '/wiki/' + String(t).replace(/ /g, '_') }, config: { get: () => 'X' } };
  g.jQuery = () => ({ on: () => undefined });
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistPaste.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditGrid.ts');
});

function setup(songs?: any[]) {
  document.body.innerHTML = '<div id="c"></div>';
  const m = g.SonglistEditModel.createModel(songs || [
    { title: 'Kilmer', youtube_id: 'N2oCvXq3rOc', song_type: 'cover', upload_date: '2020-05-05' },
    { title: 'Your', youtube_id: 'Xq81mPzz0aA', song_type: 'cover', upload_date: '2020-07-26' },
    { title: 'Ori', song_type: 'original', is_original: true, upload_date: '2021-01-01' },
  ]);
  const actions: any[] = [];
  const grid = g.SonglistEditGrid.createGrid(document.getElementById('c'), {
    model: m, years: ['2020', '2021'], names: ['[[Rui]]'],
    blockers: () => g.SonglistEditCommit.blockers(m),
    notify: () => undefined,
    onAction: (a: string, k?: string) => actions.push([a, k]),
  });
  return { m, grid, actions, c: document.getElementById('c') as HTMLElement };
}

const cell = (c: HTMLElement, key: string, field: string) =>
  c.querySelector(`tr[data-key="${key}"] td[data-field="${field}"]`) as HTMLElement;

function edit(c: HTMLElement, key: string, field: string, value: string, keyName = 'Enter') {
  (cell(c, key, field).querySelector('.sle-cell') as HTMLElement).focus();
  const input = cell(c, key, field).querySelector('.sle-input') as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true }));
}

describe('SonglistEditGrid', () => {
  it('draws every song', () => {
    const { c } = setup();
    expect(c.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('escapes hostile titles', () => {
    const { c } = setup([{ title: '<img src=x onerror=alert(1)>', upload_date: '2020-01-01' }]);
    expect(c.querySelector('tbody img')).toBeNull();
    expect(cell(c, 'b0', 'title').textContent).toContain('<img');
  });

  it('opens an input on focus and saves on Enter', () => {
    const { c, m } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    expect(m.get('b0').cur.title).toBe('Kilmer!');
    expect(c.querySelector('tr[data-key="b0"]')!.className).toContain('sle-row--changed');
    expect(cell(c, 'b0', 'title').querySelector('.sle-input')).toBeNull();
  });

  it('restores the cell on Escape', () => {
    const { c, m } = setup();
    edit(c, 'b0', 'title', 'nope', 'Escape');
    expect(m.get('b0').cur.title).toBe('Kilmer');
  });

  it('keeps just the ID when a URL is typed in an ID cell', () => {
    const { c, m } = setup();
    edit(c, 'b1', 'youtube_id', 'https://youtu.be/cm3xEe8bWv8');
    expect(m.get('b1').cur.youtube_id).toBe('cm3xEe8bWv8');
  });

  it('flags an invalid ID', () => {
    const { c } = setup();
    edit(c, 'b1', 'youtube_id', '}}{{evil');
    expect(cell(c, 'b1', 'youtube_id').classList.contains('sle-td--error')).toBe(true);
  });

  it('does not re-sort while editing', () => {
    const { c } = setup();
    (c.querySelector('.sle-sort[data-sort="title"]') as HTMLElement).click();
    const order = () => Array.from(c.querySelectorAll('tbody tr')).map((tr: any) => tr.dataset.key);
    const before = order();
    edit(c, 'b0', 'title', 'AAA first?');
    expect(order()).toEqual(before);
  });

  it('clears the selection when a filter changes', () => {
    const { c } = setup();
    const box = c.querySelector('tr[data-key="b0"] .sle-sel input') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect((c.querySelector('.sle-bulk') as HTMLElement).hidden).toBe(false);
    (c.querySelector('.sltb-chip[data-type="original"]') as HTMLElement).click();
    expect((c.querySelector('.sle-bulk') as HTMLElement).hidden).toBe(true);
  });

  it('counts changes hidden by the filter', () => {
    const { c } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    (c.querySelector('.sltb-chip[data-type="original"]') as HTMLElement).click();
    expect(c.querySelector('.sle-commitbar-text')!.textContent).toContain('1 hidden by the current filter');
  });

  it('adds a row at the top with today\'s date', () => {
    const { c, m } = setup();
    (c.querySelector('.sle-btn-add') as HTMLElement).click();
    const first = c.querySelector('tbody tr') as HTMLElement;
    expect(m.status(first.dataset.key)).toBe('new');
    expect(m.get(first.dataset.key).cur.upload_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('marks deleted only where the song has that site', () => {
    const { c, m } = setup();
    ['b0', 'b2'].forEach((k) => {
      const box = c.querySelector(`tr[data-key="${k}"] .sle-sel input`) as HTMLInputElement;
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const sel = c.querySelector('.sle-bulk-select[data-action="deleted"]') as HTMLSelectElement;
    sel.value = 'yt';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.get('b0').cur.deleted_sites).toEqual(['yt']);
    expect(m.get('b2').cur.deleted_sites).toBeUndefined();
  });

  it('strikes deleted rows and restores them', () => {
    const { c, m } = setup();
    const box = c.querySelector('tr[data-key="b1"] .sle-sel input') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    (c.querySelector('.sle-bulk .sle-btn--danger') as HTMLElement).click();
    expect(m.status('b1')).toBe('deleted');
    (c.querySelector('tr[data-key="b1"] .sle-restore-btn') as HTMLElement).click();
    expect(m.status('b1')).toBe('same');
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-grid.test.ts`
Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditGrid
 * The Edit-mode grid: toolbar, bulk bar, table and commit bar.
 *
 * Cells are plain text until focused; only the focused cell becomes an
 * input. A cell edit repaints that cell only. Filters and sort are applied
 * again only when the editor uses a filter, the search or a column header,
 * so rows never move or vanish while someone types.
 */
(function (root: any) {
    'use strict';

    const GRID = [
        { key: 'title', label: 'Title', kind: 'wikitext' },
        { key: 'youtube_id', label: 'YouTube', kind: 'id' },
        { key: 'niconico_id', label: 'NicoNico', kind: 'id' },
        { key: 'song_type', label: 'Type', kind: 'enum' },
        { key: 'featured_artists', label: 'Featured', kind: 'chips' },
        { key: 'upload_date', label: 'Date', kind: 'date' },
    ];
    const FIELD: Record<string, any> = {};
    GRID.forEach(function (f) { FIELD[f.key] = f; });
    const SITE_ID: Record<string, string> = { yt: 'youtube_id', nnd: 'niconico_id', bb: 'bilibili_id' };
    const SITES = [['yt', 'YouTube'], ['nnd', 'NicoNico'], ['bb', 'Bilibili']];
    const SORTABLE: Record<string, boolean> = { title: true, song_type: true, upload_date: true };

    function S() { return root.SonglistSchema; }
    function el(tag: string, cls?: string | null, text?: string | null): any {
        return root.SonglistEditDialog.el(tag, cls, text);
    }
    function option(value: string, text: string) {
        const o = el('option', null, text);
        o.value = value;
        return o;
    }

    function today() {
        const d = new Date();
        const p = function (n: number) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }

    function renderDisplay(span: any, f: any, value: any) {
        span.textContent = '';
        if (f.kind === 'wikitext') {
            // parseWikiMarkup escapes every plain slice and allows only http(s) links.
            span.innerHTML = root.SonglistRenderer.parseWikiMarkup(String(value || ''));
            return;
        }
        if (f.kind === 'chips') {
            (Array.isArray(value) ? value : []).forEach(function (a: any) {
                const c = el('span', 'sle-chip');
                c.innerHTML = root.SonglistRenderer.parseWikiMarkup(String(a));
                span.appendChild(c);
            });
            return;
        }
        span.textContent = value === null || value === undefined ? '' : String(value);
    }

    function textEditor(value: any) {
        const input = el('input', 'sle-input');
        input.type = 'text';
        input.value = value === null || value === undefined ? '' : String(value);
        return { root: input, focus: function () { input.focus(); }, getValue: function () { return input.value; } };
    }

    function enumEditor(value: any) {
        const select = el('select', 'sle-input');
        S().SONG_TYPE_ENUM.forEach(function (v: string) { select.appendChild(option(v, v)); });
        select.value = value || 'cover';
        return { root: select, focus: function () { select.focus(); }, getValue: function () { return select.value; } };
    }

    function chipEditor(values: any) {
        const box = el('div', 'sle-chips-edit');
        const list: string[] = (Array.isArray(values) ? values : []).map(String);
        const input = el('input', 'sle-input sle-chips-input');
        input.type = 'text';
        input.setAttribute('list', 'sle-names');
        input.setAttribute('aria-label', 'Add featured artist');
        box.appendChild(input);
        function paint() {
            Array.prototype.slice.call(box.querySelectorAll('.sle-chip')).forEach(function (c: any) { c.remove(); });
            list.forEach(function (v, i) {
                const c = el('span', 'sle-chip', v);   // raw wikitext while editing
                const x = el('button', 'sle-chip-x', '×');
                x.type = 'button';
                x.setAttribute('aria-label', 'Remove ' + v);
                x.addEventListener('mousedown', function (e: any) {
                    e.preventDefault();   // keep focus inside the editor
                    list.splice(i, 1);
                    paint();
                    input.focus();
                });
                c.appendChild(x);
                box.insertBefore(c, input);
            });
        }
        input.addEventListener('keydown', function (e: any) {
            if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) {
                e.preventDefault();
                e.stopPropagation();
                list.push(input.value.trim());
                input.value = '';
                paint();
            } else if (e.key === 'Backspace' && !input.value && list.length) {
                list.pop();
                paint();
            }
        });
        paint();
        return {
            root: box,
            focus: function () { input.focus(); },
            getValue: function () {
                const extra = input.value.trim();
                return extra ? list.concat([extra]) : list.slice();
            },
        };
    }

    function normalize(f: any, raw: any) {
        if (f.kind === 'chips' || f.kind === 'enum') return raw;
        const s = String(raw);
        if (f.kind === 'id') {
            const t = s.trim();
            if (!t) return null;
            const x = root.SonglistPaste.extractId(t);
            return x && x.field === f.key ? x.id : t;
        }
        if (f.kind === 'wikitext') return s.trim() ? s : null;
        return s.trim();
    }

    function createGrid(container: any, ctx: any) {
        const model = ctx.model;
        const T = root.SonglistToolbar;
        const view = { q: '', type: 'all', year: 'all', sort: 'index', dir: 1 };
        const selected: Record<string, boolean> = {};
        let visible: Record<string, boolean> = {};
        let editing: any = null;
        let quiet = false;
        let draftOk = true;
        let searchTimer: any = null;

        // ── toolbar ───────────────────────────────────────────────────
        const toolbar = el('div', 'sle-toolbar');
        const search = el('input', 'sltb-search');
        search.type = 'search';
        search.placeholder = 'Search songs';
        search.setAttribute('aria-label', 'Search songs');
        const chips = el('div', 'sltb-types');
        chips.setAttribute('role', 'radiogroup');
        chips.setAttribute('aria-label', 'Song type');
        T.TYPES.forEach(function (t: string[]) {
            const b = el('button', 'sltb-chip', t[1]);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.dataset.type = t[0];
            chips.appendChild(b);
        });
        const year = el('select', 'sltb-year');
        year.setAttribute('aria-label', 'Year');
        year.appendChild(option('all', 'All years'));
        ctx.years.forEach(function (y: string) { year.appendChild(option(y, y)); });
        const addBtn = el('button', 'sle-btn sle-btn-add', '+ Add row');
        addBtn.type = 'button';
        const pasteBtn = el('button', 'sle-btn', 'Paste rows');
        pasteBtn.type = 'button';
        const count = el('span', 'sle-count');
        toolbar.append(search, chips, year, addBtn, pasteBtn, count);

        // ── bulk bar ──────────────────────────────────────────────────
        const bulk = el('div', 'sle-bulk');
        bulk.hidden = true;
        const bulkCount = el('b');
        function bulkSelect(label: string, action: string, opts: string[][]) {
            const s = el('select', 'sle-bulk-select');
            s.dataset.action = action;
            s.setAttribute('aria-label', label);
            s.appendChild(option('', label));
            opts.forEach(function (o) { s.appendChild(option(o[0], o[1])); });
            return s;
        }
        const delBtn = el('button', 'sle-btn sle-btn--danger', 'Delete rows');
        delBtn.type = 'button';
        bulk.append(bulkCount,
            bulkSelect('Mark deleted on…', 'deleted', SITES),
            bulkSelect('Mark privated on…', 'privated', SITES),
            bulkSelect('Set type…', 'type', S().SONG_TYPE_ENUM.map(function (v: string) { return [v, v]; })),
            delBtn);

        const names = el('datalist');
        names.id = 'sle-names';
        ctx.names.forEach(function (n: string) { names.appendChild(option(n, n)); });

        // ── table ─────────────────────────────────────────────────────
        const table = el('table', 'sle-grid');
        const thead = el('thead');
        const htr = el('tr');
        const allBox = el('input');
        allBox.type = 'checkbox';
        allBox.setAttribute('aria-label', 'Select all visible rows');
        const thSel = el('th', 'sle-sel');
        thSel.appendChild(allBox);
        htr.appendChild(thSel);
        htr.appendChild(sortHeader('index', 'No.'));
        GRID.forEach(function (f) { htr.appendChild(SORTABLE[f.key] ? sortHeader(f.key, f.label) : el('th', null, f.label)); });
        htr.appendChild(el('th', 'sle-more'));
        thead.appendChild(htr);
        const tbody = el('tbody');
        table.append(thead, tbody);

        function sortHeader(key: string, label: string) {
            const th = el('th');
            const b = el('button', 'sle-sort', label);
            b.type = 'button';
            b.dataset.sort = key;
            th.appendChild(b);
            return th;
        }

        // ── commit bar ────────────────────────────────────────────────
        const bar = el('div', 'sle-commitbar');
        bar.hidden = true;
        const barText = el('span', 'sle-commitbar-text');
        const showAll = el('button', 'sle-link', 'Show all');
        showAll.type = 'button';
        showAll.hidden = true;
        const discardBtn = el('button', 'sle-btn', 'Discard');
        discardBtn.type = 'button';
        const reviewBtn = el('button', 'sle-btn', 'Review');
        reviewBtn.type = 'button';
        const commitBtn = el('button', 'sle-btn sle-btn--primary', 'Commit');
        commitBtn.type = 'button';
        bar.append(barText, showAll, el('span', 'sle-spacer'), discardBtn, reviewBtn, commitBtn);

        container.textContent = '';
        container.append(toolbar, bulk, names, table, bar);

        // ── rows ──────────────────────────────────────────────────────
        function sortKey(r: any): any {
            if (view.sort === 'index') return r.index;
            if (view.sort === 'upload_date') return S().dateSortKey(r.cur);
            const v = r.cur[view.sort];
            return v === null || v === undefined ? '' : String(v).toLowerCase();
        }

        function visibleRows() {
            const q = view.q.trim().toLowerCase();
            const rows = model.list().filter(function (r: any) {
                if (r.isNew) return true;
                if (!T.matchesType(r.cur, view.type)) return false;
                if (view.year !== 'all' && T.yearOf(r.cur) !== view.year) return false;
                if (q) {
                    const hay = Object.keys(r.cur).map(function (k) { return JSON.stringify(r.cur[k]); }).join(' ').toLowerCase();
                    if (hay.indexOf(q) === -1) return false;
                }
                return true;
            });
            if (view.sort === 'index' && view.dir === 1) return rows;
            const fresh = rows.filter(function (r: any) { return r.isNew; });
            const old = rows.filter(function (r: any) { return !r.isNew; });
            old.sort(function (a: any, b: any) {
                const ka = sortKey(a);
                const kb = sortKey(b);
                return (ka < kb ? -1 : ka > kb ? 1 : a.index - b.index) * view.dir;
            });
            return fresh.concat(old);
        }

        function paintCell(td: any, r: any) {
            const f = FIELD[td.dataset.field];
            renderDisplay(td.querySelector('.sle-cell'), f, r.cur[f.key]);
            const err = model.errorOf(r.key, f.key);
            td.classList.toggle('sle-td--error', !!err && err.level === 'error');
            td.classList.toggle('sle-td--warn', !!err && err.level === 'warning');
            td.classList.toggle('sle-td--changed', model.changedFields(r.key).indexOf(f.key) !== -1);
            td.title = err ? err.message : '';
        }

        function renderRow(r: any) {
            const st = model.status(r.key);
            const tr = el('tr', 'sle-row sle-row--' + st);
            tr.dataset.key = r.key;
            const tdSel = el('td', 'sle-sel');
            const cb = el('input');
            cb.type = 'checkbox';
            cb.checked = !!selected[r.key];
            cb.setAttribute('aria-label', 'Select row');
            tdSel.appendChild(cb);
            tr.appendChild(tdSel);
            tr.appendChild(el('td', 'sle-no', r.isNew ? 'new' : String(r.index + 1)));
            GRID.forEach(function (f) {
                const td = el('td', 'sle-td');
                td.dataset.field = f.key;
                const span = el('span', 'sle-cell');
                span.tabIndex = 0;
                td.appendChild(span);
                tr.appendChild(td);
                paintCell(td, r);
            });
            const tdM = el('td', 'sle-more');
            const btn = st === 'deleted'
                ? el('button', 'sle-restore-btn', 'Restore')
                : el('button', 'sle-more-btn', '⋯');
            btn.type = 'button';
            btn.setAttribute('aria-label', st === 'deleted' ? 'Restore row' : 'Details and actions');
            tdM.appendChild(btn);
            tr.appendChild(tdM);
            return tr;
        }

        function rowEl(key: string) {
            return tbody.querySelector('tr[data-key="' + key + '"]');
        }

        function refreshRow(key: string) {
            const tr = rowEl(key);
            if (!tr) { updateBars(); return; }
            const r = model.get(key);
            if (!r) {
                tr.remove();
                delete visible[key];
                delete selected[key];
            } else {
                tr.replaceWith(renderRow(r));
            }
            updateBars();
        }

        function render() {
            if (editing) finishEdit(true);
            const rows = visibleRows();
            visible = {};
            const frag = document.createDocumentFragment();
            rows.forEach(function (r: any) { visible[r.key] = true; frag.appendChild(renderRow(r)); });
            tbody.textContent = '';
            tbody.appendChild(frag);
            count.textContent = model.list().filter(function (r: any) { return !r.isNew; }).length + ' songs · all on one page';
            Array.prototype.forEach.call(chips.children, function (b: any) {
                const on = b.dataset.type === view.type;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-checked', on ? 'true' : 'false');
            });
            allBox.checked = false;
            updateBars();
        }

        function viewChanged() {
            Object.keys(selected).forEach(function (k) { delete selected[k]; });
            render();
        }

        function resetView() {
            view.q = '';
            view.type = 'all';
            view.year = 'all';
            search.value = '';
            year.value = 'all';
            viewChanged();
        }

        function addRows(entries: any[]) {
            const keys = entries.slice().reverse().map(function (e: any) { return model.addRow(e); });
            keys.forEach(function (k: string) {
                visible[k] = true;
                tbody.insertBefore(renderRow(model.get(k)), tbody.firstChild);
            });
            updateBars();
            return keys.reverse();
        }

        function setValue(key: string, field: string, v: any) {
            const r = model.get(key);
            if (!r) return;
            const probe = Object.assign({}, r.cur);
            probe[field] = v;
            const res = S().sanitizeValue(field, v, probe);
            model.set(key, field, res.error ? v : res.value);
            root.SonglistEditCommit.check(model, key, field);
        }

        // ── editing ───────────────────────────────────────────────────
        function startEdit(td: any) {
            if (editing && editing.td === td) return;
            if (editing) finishEdit(true);
            const key = td.parentElement.dataset.key;
            const r = model.get(key);
            if (!r || r.deleted) return;
            const f = FIELD[td.dataset.field];
            const value = r.cur[f.key];
            const editor = f.kind === 'enum' ? enumEditor(value) : f.kind === 'chips' ? chipEditor(value) : textEditor(value);
            const span = td.querySelector('.sle-cell');
            span.hidden = true;
            td.appendChild(editor.root);
            editing = { td: td, key: key, f: f, editor: editor, span: span, initial: JSON.stringify(editor.getValue()) };
            editor.root.addEventListener('keydown', onEditorKey);
            editor.root.addEventListener('focusout', function () {
                setTimeout(function () {
                    if (editing && editing.editor === editor && !editor.root.contains(document.activeElement)) finishEdit(true);
                }, 0);
            });
            editor.focus();
        }

        function finishEdit(commit: boolean) {
            const e = editing;
            if (!e) return;
            editing = null;
            if (commit && JSON.stringify(e.editor.getValue()) !== e.initial) {
                setValue(e.key, e.f.key, normalize(e.f, e.editor.getValue()));
            }
            e.editor.root.remove();
            e.span.hidden = false;
            const r = model.get(e.key);
            if (r) {
                paintCell(e.td, r);
                e.td.parentElement.className = 'sle-row sle-row--' + model.status(e.key);
            }
            updateBars();
        }

        function focusSpan(td: any, isQuiet: boolean) {
            const s = td && td.querySelector('.sle-cell');
            if (!s) return;
            quiet = isQuiet;
            s.focus();
            quiet = false;
        }

        function moveVertical(td: any, step: number) {
            let tr = td.parentElement;
            for (;;) {
                tr = step > 0 ? tr.nextElementSibling : tr.previousElementSibling;
                if (!tr) { focusSpan(td, true); return; }
                const next = tr.querySelector('td[data-field="' + td.dataset.field + '"]');
                if (next) { focusSpan(next, true); return; }
            }
        }

        function moveTab(td: any, step: number) {
            const cells = Array.prototype.slice.call(tbody.querySelectorAll('.sle-cell'));
            const i = cells.indexOf(td.querySelector('.sle-cell'));
            const next = cells[i + step];
            if (next) next.focus();
        }

        function onEditorKey(e: any) {
            if (!editing) return;
            const td = editing.td;
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                finishEdit(false);
                focusSpan(td, true);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                finishEdit(true);
                moveVertical(td, 1);
            } else if (e.key === 'Tab') {
                e.preventDefault();
                finishEdit(true);
                moveTab(td, e.shiftKey ? -1 : 1);
            }
        }

        function focusCell(key: string, field: string, isQuiet: boolean) {
            if (!rowEl(key)) resetView();
            const tr = rowEl(key);
            if (!tr) return;
            focusSpan(tr.querySelector('td[data-field="' + field + '"]'), isQuiet);
        }

        // ── bars ──────────────────────────────────────────────────────
        function updateBars() {
            const nSel = Object.keys(selected).length;
            bulk.hidden = nSel === 0;
            bulkCount.textContent = nSel + ' selected';
            const c = model.counts();
            const parts = [];
            if (c.changed) parts.push(c.changed + ' changed');
            if (c.added) parts.push(c.added + ' added');
            if (c.deleted) parts.push(c.deleted + ' deleted');
            const hidden = model.list().filter(function (r: any) {
                return model.status(r.key) !== 'same' && !visible[r.key];
            }).length;
            bar.hidden = parts.length === 0;
            barText.textContent = parts.join(' · ') +
                (hidden ? ' · ' + hidden + ' hidden by the current filter' : '') +
                (draftOk ? ' · draft saved on this device' : ' · draft can\'t be saved on this device');
            showAll.hidden = hidden === 0;
            const errors = ctx.blockers().length;
            commitBtn.disabled = errors > 0;
            commitBtn.title = errors ? errors + ' error(s) to fix first' : '';
        }

        // ── events ────────────────────────────────────────────────────
        tbody.addEventListener('focusin', function (e: any) {
            const span = e.target.closest && e.target.closest('.sle-cell');
            if (span && !quiet) startEdit(span.parentElement);
        });
        tbody.addEventListener('keydown', function (e: any) {
            const span = e.target.closest && e.target.closest('.sle-cell');
            if (span && e.key === 'Enter' && (!editing || editing.span !== span)) {
                e.preventDefault();
                startEdit(span.parentElement);
            }
        });
        tbody.addEventListener('click', function (e: any) {
            if (e.target.closest('.sle-cell a')) e.preventDefault();   // links are not followed in Edit mode
            const span = e.target.closest('.sle-cell');
            if (span && !editing) startEdit(span.parentElement);
            const more = e.target.closest('.sle-more-btn');
            if (more) ctx.onAction('details', more.closest('tr').dataset.key);
            const restore = e.target.closest('.sle-restore-btn');
            if (restore) {
                const key = restore.closest('tr').dataset.key;
                model.restore(key);
                refreshRow(key);
            }
        });
        tbody.addEventListener('change', function (e: any) {
            if (!e.target.matches('.sle-sel input')) return;
            const key = e.target.closest('tr').dataset.key;
            if (e.target.checked) selected[key] = true;
            else delete selected[key];
            updateBars();
        });
        allBox.addEventListener('change', function () {
            Object.keys(visible).forEach(function (k) {
                if (allBox.checked) selected[k] = true;
                else delete selected[k];
            });
            Array.prototype.forEach.call(tbody.querySelectorAll('.sle-sel input'), function (cb: any) { cb.checked = allBox.checked; });
            updateBars();
        });
        thead.addEventListener('click', function (e: any) {
            const b = e.target.closest('.sle-sort');
            if (!b) return;
            if (view.sort === b.dataset.sort) view.dir = -view.dir;
            else { view.sort = b.dataset.sort; view.dir = 1; }
            viewChanged();
        });
        search.addEventListener('input', function () {
            if (searchTimer) clearTimeout(searchTimer);
            searchTimer = setTimeout(function () { view.q = search.value; viewChanged(); }, 200);
        });
        chips.addEventListener('click', function (e: any) {
            const b = e.target.closest('.sltb-chip');
            if (!b) return;
            view.type = b.dataset.type;
            viewChanged();
        });
        year.addEventListener('change', function () { view.year = year.value; viewChanged(); });
        addBtn.addEventListener('click', function () {
            const k = addRows([Object.assign(S().blankEntry(), { upload_date: today() })])[0];
            focusCell(k, 'title', false);
        });
        pasteBtn.addEventListener('click', function () { ctx.onAction('paste'); });
        bulk.addEventListener('change', function (e: any) {
            const s = e.target;
            if (!s.matches('.sle-bulk-select') || !s.value) return;
            const v = s.value;
            s.value = '';
            const keys = Object.keys(selected);
            let skipped = 0;
            keys.forEach(function (k) {
                const r = model.get(k);
                if (!r) return;
                if (s.dataset.action === 'type') { setValue(k, 'song_type', v); return; }
                if (!r.cur[SITE_ID[v]]) { skipped++; return; }
                const field = s.dataset.action === 'deleted' ? 'deleted_sites' : 'privated_sites';
                const list = (Array.isArray(r.cur[field]) ? r.cur[field] : []).slice();
                if (list.indexOf(v) === -1) list.push(v);
                setValue(k, field, list);
            });
            keys.forEach(function (k) { refreshRow(k); });
            if (skipped) ctx.notify(skipped + ' selected song(s) have no link on that site and were left alone.');
        });
        delBtn.addEventListener('click', function () {
            Object.keys(selected).forEach(function (k) {
                delete selected[k];
                model.remove(k);
                refreshRow(k);
            });
        });
        showAll.addEventListener('click', resetView);
        discardBtn.addEventListener('click', function () { ctx.onAction('discard'); });
        reviewBtn.addEventListener('click', function () { ctx.onAction('review'); });
        commitBtn.addEventListener('click', function () { ctx.onAction('commit'); });

        render();

        return {
            render: render,
            refreshRow: refreshRow,
            addRows: addRows,
            setValue: setValue,
            focusCell: focusCell,
            finishEdit: finishEdit,
            setDraftState: function (ok: boolean) { draftOk = ok; updateBars(); },
        };
    }

    root.SonglistEditGrid = { createGrid: createGrid, GRID: GRID };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
```

- [ ] **Step 4: Run to see it pass**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-edit-grid.test.ts`
Expected: PASS, 12 tests. If a focus test fails because jsdom does not fire `focusin`, check the jsdom version (`node -e "console.log(require('jsdom/package.json').version)"`); jsdom 16+ fires it.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistEdit/SonglistEditGrid.ts dev-utils/gadget-test/songlist-edit-grid.test.ts
git commit -m "feat(songlist-edit): editable grid with bulk and commit bars"
```

---

### Task 8: Entry file and styles

**Files:**
- Create: `src/gadgets/contents/SonglistEdit/SonglistEdit.ts`
- Create: `src/gadgets/contents/SonglistEdit/SonglistEdit.less`

- [ ] **Step 1: Write the entry**

```ts
// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEdit
 * Edit mode for {{SonglistTable}}. Loaded by SonglistViewSwitch on the
 * first click of Edit; exposes window.SonglistEdit.open(block, { jsonPage })
 * and requestExit(block). One session per song-list block.
 */
(function ($: any) {
    'use strict';

    const sessions: any[] = [];
    function W(): any { return window as any; }
    function S() { return W().SonglistSchema; }

    function find(block: any) {
        return sessions.filter(function (s) { return s.block === block; })[0] || null;
    }

    function namesOf(model: any) {
        const seen: Record<string, boolean> = {};
        model.list().forEach(function (r: any) {
            (Array.isArray(r.cur.featured_artists) ? r.cur.featured_artists : []).forEach(function (a: any) { seen[String(a)] = true; });
        });
        return Object.keys(seen).sort();
    }

    function revalidate(model: any) {
        model.list().forEach(function (r: any) {
            const fields = r.isNew ? Object.keys(r.cur) : model.changedFields(r.key);
            fields.forEach(function (f: string) { W().SonglistEditCommit.check(model, r.key, f); });
        });
    }

    function teardown(s: any) {
        if (!s) return;
        s.saver.cancel();
        s.unsub();
        window.removeEventListener('beforeunload', s.onUnload);
        W().SonglistEditPanel.close();
        s.container.remove();
        sessions.splice(sessions.indexOf(s), 1);
    }

    function restoreDraft(s: any): Promise<void> {
        const Draft = W().SonglistEditDraft;
        const Api = W().SonglistCRUDApi;
        const loaded = Draft.load(s.jsonPage, S());
        if (loaded.bad) {
            Draft.clear(s.jsonPage);
            Api.toast('A saved draft for this list could not be read and was dropped.', 'error', 8000);
        }
        if (!loaded.draft) return Promise.resolve();
        const d = loaded.draft;
        const n = d.changed.length + d.added.length;
        return W().SonglistEditDialog.open({
            title: 'Unsaved draft',
            body: 'You have ' + n + ' unsaved change(s) to this list from an earlier visit.',
            buttons: [{ id: 'discard', label: 'Discard', danger: true }, { id: 'restore', label: 'Restore', primary: true }],
            cancelId: 'restore',
        }).then(function (choice: string) {
            if (choice === 'discard') { Draft.clear(s.jsonPage); return; }
            const lost = s.model.applyDraft(d);
            revalidate(s.model);
            if (lost.length) {
                Api.toast(lost.length + ' changed song(s) in your draft are no longer in the list and were left out.', 'error', 8000);
            }
        });
    }

    function start(block: any, container: any, jsonPage: string, res: any) {
        const Api = W().SonglistCRUDApi;
        const model = W().SonglistEditModel.createModel(res.songs);
        const s: any = { block: block, container: container, jsonPage: jsonPage, model: model, baseTimestamp: res.timestamp };
        sessions.push(s);
        return restoreDraft(s).then(function () {
            s.grid = W().SonglistEditGrid.createGrid(container, {
                model: model,
                years: W().SonglistToolbar.yearsOf(res.songs),
                names: namesOf(model),
                blockers: function () { return W().SonglistEditCommit.blockers(model); },
                notify: function (msg: string) { Api.toast(msg, 'info', 5000); },
                onAction: function (action: string, key?: string) { onAction(s, action, key); },
            });
            s.saver = W().SonglistEditDraft.createSaver(jsonPage,
                function () { return model.toDraft(s.baseTimestamp); },
                function (ok: boolean) { s.grid.setDraftState(ok); }, 500);
            s.unsub = model.on(function () { s.saver.schedule(); });
            s.onUnload = function (e: any) {
                if (model.isDirty()) { e.preventDefault(); e.returnValue = ''; }
            };
            window.addEventListener('beforeunload', s.onUnload);
        });
    }

    function open(block: any, opts: any): Promise<void> {
        if (find(block)) return Promise.resolve();
        const Api = W().SonglistCRUDApi;
        let container = block.querySelector('.songlist-view-edit');
        if (!container) {
            container = document.createElement('div');
            container.className = 'songlist-view-edit';
            block.appendChild(container);
        }
        container.textContent = 'Loading…';
        return Promise.resolve(Api.readJson(opts.jsonPage)).then(function (res: any) {
            return start(block, container, opts.jsonPage, res);
        }, function (code: any) {
            container.remove();
            Api.toast(Api.apiErrorMessage(code, null, 'Could not load the song list'), 'error', 8000);
            throw new Error('SonglistEdit: load failed');
        });
    }

    function reload(s: any) {
        const block = s.block;
        const jsonPage = s.jsonPage;
        teardown(s);
        return open(block, { jsonPage: jsonPage });
    }

    function review(s: any) {
        const C = W().SonglistEditCommit;
        let handle: any = null;
        const body = C.reviewBody(s.model, function (key: string, field: string) {
            if (handle) handle.close('jump');
            s.grid.focusCell(key, field, false);
        });
        const blocked = C.blockers(s.model).length > 0;
        W().SonglistEditDialog.open({
            title: 'Review changes',
            body: body,
            buttons: [{ id: 'close', label: 'Close' }, { id: 'commit', label: 'Commit', primary: true, disabled: blocked }],
            cancelId: 'close',
            onReady: function (h: any) { handle = h; },
        }).then(function (choice: string) {
            if (choice === 'commit') commit(s, {}, true);
        });
    }

    function resolveConflicts(s: any, conflicts: any[], choices: any, reopen: boolean): Promise<boolean> {
        const ch = Object.assign({}, choices);
        let handle: any = null;
        const body = W().SonglistEditCommit.conflictBody(conflicts, ch, function () {
            if (handle) {
                handle.footer.querySelector('[data-id="commit"]').disabled =
                    !conflicts.every(function (c: any) { return !!ch[c.id]; });
            }
        });
        return W().SonglistEditDialog.open({
            title: 'Someone else changed this list',
            body: body,
            buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'commit', label: 'Commit', primary: true, disabled: true }],
            cancelId: 'cancel',
            onReady: function (h: any) { handle = h; },
        }).then(function (choice: string) {
            return choice === 'commit' ? commit(s, ch, reopen) : false;
        });
    }

    function commit(s: any, choices: any, reopen: boolean): Promise<boolean> {
        const C = W().SonglistEditCommit;
        const Api = W().SonglistCRUDApi;
        s.grid.finishEdit(true);
        if (C.blockers(s.model).length) { review(s); return Promise.resolve(false); }
        s.saver.flush();
        return C.run({ model: s.model, jsonPage: s.jsonPage, choices: choices }).then(function (res: any) {
            if (res.status === 'conflicts') return resolveConflicts(s, res.conflicts, choices, reopen);
            if (res.status === 'error') { Api.toast(res.message, 'error', 8000); return false; }
            const summary = s.model.summary().replace(/^\[SonglistCRUD\] /, '');
            W().SonglistEditDraft.clear(s.jsonPage);
            Api.toast('Saved: ' + summary, 'success', 5000);
            if (res.lostPlacements.length) {
                Api.toast(res.lostPlacements.length + ' placement(s) pointed at a song that is gone, so those songs were placed by date only.', 'error', 8000);
            }
            const table = s.block.querySelector('table.songlist-dt');
            if (table) Api.refreshTable($(table));
            if (reopen) reload(s);
            else teardown(s);
            return true;
        });
    }

    function pasteDialog(s: any) {
        const P = W().SonglistPaste;
        const el = W().SonglistEditDialog.el;
        const body = el('div', 'sle-paste');
        const ta = el('textarea', 'sle-textarea');
        ta.rows = 6;
        ta.placeholder = 'Paste cells from a spreadsheet, or one video URL per line';
        ta.setAttribute('aria-label', 'Rows to paste');
        const map = el('div', 'sle-paste-map');
        const info = el('p', 'sle-paste-info');
        body.append(ta, map, info);
        let parsed: any = { columns: [], rows: [] };
        let built: any = { entries: [], errors: [], duplicates: [] };
        let handle: any = null;
        const existing = s.model.list().filter(function (r: any) { return !r.deleted; }).map(function (r: any) { return r.cur; });

        function rebuild() {
            built = P.build(parsed.rows, parsed.columns, existing);
            info.textContent = built.entries.length + ' row(s) · ' + built.duplicates.length +
                ' look like songs already in the list · ' + built.errors.length + ' problem(s) to fix after adding';
            if (handle) {
                handle.footer.querySelector('[data-id="add"]').disabled = built.entries.length === 0;
                const skip = handle.footer.querySelector('[data-id="skip"]');
                skip.hidden = built.duplicates.length === 0;
            }
        }
        function drawMap() {
            map.textContent = '';
            parsed.columns.forEach(function (field: string, i: number) {
                const sel = el('select', 'sle-input');
                sel.setAttribute('aria-label', 'Column ' + (i + 1));
                P.FIELD_CHOICES.forEach(function (f: string) {
                    const o = el('option', null, f === 'ignore' ? 'Ignore' : S().BY_KEY[f].label);
                    o.value = f;
                    sel.appendChild(o);
                });
                sel.value = field;
                sel.addEventListener('change', function () { parsed.columns[i] = sel.value; rebuild(); });
                map.appendChild(sel);
            });
        }
        ta.addEventListener('input', function () { parsed = P.parse(ta.value); drawMap(); rebuild(); });

        W().SonglistEditDialog.open({
            title: 'Paste rows',
            body: body,
            buttons: [
                { id: 'cancel', label: 'Cancel' },
                { id: 'skip', label: 'Add, skipping duplicates' },
                { id: 'add', label: 'Add all', primary: true, disabled: true },
            ],
            cancelId: 'cancel',
            onReady: function (h: any) { handle = h; rebuild(); ta.focus(); },
        }).then(function (choice: string) {
            if (choice !== 'add' && choice !== 'skip') return;
            const entries = built.entries.filter(function (_e: any, i: number) {
                return choice === 'add' || built.duplicates.indexOf(i) === -1;
            });
            const keys = s.grid.addRows(entries);
            keys.forEach(function (k: string) {
                Object.keys(s.model.get(k).cur).forEach(function (f: string) { W().SonglistEditCommit.check(s.model, k, f); });
                s.grid.refreshRow(k);
            });
        });
    }

    function onAction(s: any, action: string, key?: string) {
        if (action === 'details' && key) {
            W().SonglistEditPanel.open({
                model: s.model,
                key: key,
                setValue: s.grid.setValue,
                onChange: function (k: string) { s.grid.refreshRow(k); },
                onRevert: function (k: string) { s.model.revertRow(k); s.grid.refreshRow(k); },
                onDelete: function (k: string) { s.model.remove(k); s.grid.refreshRow(k); },
            });
        } else if (action === 'paste') {
            pasteDialog(s);
        } else if (action === 'review') {
            review(s);
        } else if (action === 'commit') {
            commit(s, {}, true);
        } else if (action === 'discard') {
            W().SonglistEditDialog.open({
                title: 'Discard changes?',
                body: 'All unsaved changes to this list will be lost. This cannot be undone.',
                buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'discard', label: 'Discard', danger: true, primary: true }],
                cancelId: 'cancel',
            }).then(function (choice: string) {
                if (choice !== 'discard') return;
                const jsonPage = s.jsonPage;
                reload(s);
                W().SonglistEditDraft.clear(jsonPage);
            });
        }
    }

    function requestExit(block: any): Promise<boolean> {
        const s = find(block);
        if (!s) return Promise.resolve(true);
        s.grid.finishEdit(true);
        if (!s.model.isDirty()) { teardown(s); return Promise.resolve(true); }
        return W().SonglistEditDialog.open({
            title: 'Leave Edit mode?',
            body: 'You have unsaved changes to this list.',
            buttons: [
                { id: 'cancel', label: 'Stay' },
                { id: 'discard', label: 'Discard', danger: true },
                { id: 'keep', label: 'Keep draft' },
                { id: 'commit', label: 'Commit', primary: true },
            ],
            cancelId: 'cancel',
        }).then(function (choice: string) {
            if (choice === 'cancel') return false;
            if (choice === 'discard') { const p = s.jsonPage; teardown(s); W().SonglistEditDraft.clear(p); return true; }
            if (choice === 'keep') { s.saver.flush(); teardown(s); return true; }
            return commit(s, {}, false);
        });
    }

    W().SonglistEdit = { open: open, requestExit: requestExit };
})(jQuery);

export {};
```

Note on Discard: `reload` tears the session down first (which cancels the pending draft save), then the draft is cleared, then the fresh session opens without a draft prompt because `open` reads the draft asynchronously after `readJson` resolves.

- [ ] **Step 2: Write the styles**

`SonglistEdit.less`:

```less
/* ══════════════════════════════════════════════════════════════════
   SONGLIST EDIT MODE
   Beside the infobox like the other views; dialogs and the side panel
   float above the page.
   ══════════════════════════════════════════════════════════════════ */
.songlist-view-edit {
    display: flow-root;
    font-size: 0.875rem;
}

.sle-toolbar,
.sle-bulk {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5em;
    margin: 0 0 0.5em;
    font-size: 0.8125rem;
}

.sle-bulk {
    padding: 0.35em 0.6em;
    border-radius: 6px;
    background: var(--background-color-interactive-subtle, #f8f9fa);
}

.sle-count { margin-left: auto; color: var(--color-subtle, #54595d); }

.sle-btn {
    padding: 0.15em 0.7em;
    border: 1px solid var(--border-color-base, #a2a9b1);
    border-radius: 4px;
    background: var(--background-color-base, #fff);
    color: var(--color-base, #202122);
    font: inherit;
    cursor: pointer;

    &:hover { background: var(--background-color-interactive-subtle, #f8f9fa); }
    &:disabled { opacity: 0.5; cursor: not-allowed; }
}

.sle-btn--primary {
    border-color: var(--color-progressive, #36c);
    background: var(--color-progressive, #36c);
    color: #fff;

    &:hover { background: var(--color-progressive--hover, #447ff5); }
}

.sle-btn--danger { color: #d33; }

.sle-link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-progressive, #36c);
    font: inherit;
    cursor: pointer;
    text-align: left;
}

.sle-bulk-select,
.sle-input {
    font: inherit;
    color: var(--color-base, #202122);
    background: var(--background-color-base, #fff);
    border: 1px solid var(--border-color-base, #a2a9b1);
    border-radius: 4px;
}

.sle-grid {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;

    th, td {
        padding: 2px 4px;
        border-bottom: 1px solid var(--border-color-subtle, #c8ccd1);
        text-align: left;
        vertical-align: middle;
    }

    th { font-weight: 600; color: var(--color-subtle, #54595d); }

    th.sle-sel, td.sle-sel { width: 1.8em; }
    td.sle-no { width: 2.8em; color: var(--color-subtle, #54595d); font-variant-numeric: tabular-nums; }
    th.sle-more, td.sle-more { width: 4.5em; text-align: right; }
}

.sle-sort {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.sle-cell {
    display: block;
    min-height: 1.6em;
    padding: 2px 4px;
    border: 1px solid transparent;
    border-radius: 4px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    cursor: text;

    &:hover { border-color: var(--border-color-base, #a2a9b1); }
    &:focus { outline: 2px solid var(--color-progressive, #36c); outline-offset: -1px; }
}

.sle-td .sle-input { width: 100%; box-sizing: border-box; padding: 2px 4px; }

.sle-chips-edit {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    align-items: center;

    .sle-chips-input { flex: 1; min-width: 5em; }
}

.sle-chip {
    display: inline-block;
    margin: 0 2px 0 0;
    padding: 0 6px;
    border-radius: 999px;
    background: rgba(233, 30, 99, 0.14);
    font-size: 0.85em;
}

.sle-chip-x {
    margin-left: 2px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
}

.sle-row--changed td { background: rgba(255, 196, 0, 0.12); }
.sle-row--new td { background: rgba(0, 175, 137, 0.12); }
.sle-row--deleted td.sle-td { text-decoration: line-through; opacity: 0.6; }
.sle-td--changed .sle-cell { font-weight: 600; }
.sle-td--error .sle-cell { border-color: #d33; }
.sle-td--warn .sle-cell { border-color: #e8a400; }

.sle-more-btn,
.sle-restore-btn {
    padding: 0 0.4em;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--color-subtle, #54595d);
    font: inherit;
    cursor: pointer;

    &:hover { background: var(--background-color-interactive-subtle, #f8f9fa); }
}

.sle-commitbar {
    position: sticky;
    bottom: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 0.5em;
    margin-top: 0.5em;
    padding: 0.5em 0.75em;
    border: 1px solid var(--border-color-base, #a2a9b1);
    border-radius: 6px;
    background: var(--background-color-base, #fff);

    .sle-spacer { flex: 1; }
}

/* ── dialogs ── */
.sle-overlay {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.45);
}

.sle-dialog {
    width: min(36em, 92vw);
    max-height: 85vh;
    overflow: auto;
    padding: 1em 1.25em;
    border-radius: 8px;
    background: var(--background-color-base, #fff);
    color: var(--color-base, #202122);
}

.sle-dialog-title { margin: 0 0 0.5em; font-size: 1.1em; }
.sle-dialog-foot { display: flex; justify-content: flex-end; gap: 0.5em; margin-top: 1em; }
.sle-review h4 { margin: 0.75em 0 0.25em; }
.sle-review ul { margin: 0; padding-left: 1.2em; }
.sle-conflict { margin: 0.5em 0; border: 1px solid var(--border-color-base, #a2a9b1); border-radius: 6px; }
.sle-conflict-opt { display: block; }
.sle-paste .sle-textarea { width: 100%; box-sizing: border-box; font-family: monospace; }
.sle-paste-map { display: flex; flex-wrap: wrap; gap: 0.3em; margin: 0.5em 0; }

/* ── side panel ── */
.sle-panel {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 900;
    width: min(24em, 92vw);
    overflow-y: auto;
    padding: 0.75em 1em;
    border-left: 1px solid var(--border-color-base, #a2a9b1);
    background: var(--background-color-base, #fff);
    color: var(--color-base, #202122);
    font-size: 0.875rem;
}

.sle-panel-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5em; }
.sle-panel-close { border: 0; background: none; font-size: 1.3em; cursor: pointer; color: inherit; }
.sle-field { display: flex; flex-direction: column; gap: 2px; margin-bottom: 0.6em; }
.sle-field-label { font-weight: 600; font-size: 0.85em; }
.sle-field-error { color: #d33; font-size: 0.85em; }
.sle-field .sle-textarea { width: 100%; box-sizing: border-box; }
.sle-sites { display: flex; gap: 0.75em; }
.sle-panel-actions { display: flex; gap: 0.5em; margin-top: 1em; }
```

- [ ] **Step 3: Typecheck and build**

Run: `node node_modules/typescript/bin/tsc -p tsconfig.jest.json`
Expected: 0 errors.

Run: `node node_modules/vite/bin/vite.js build`
Expected: succeeds (the new gadget isn't registered yet, so it isn't in `dist/` yet; that's Task 9).

- [ ] **Step 4: Commit**

```bash
git add src/gadgets/contents/SonglistEdit/SonglistEdit.ts src/gadgets/contents/SonglistEdit/SonglistEdit.less
git commit -m "feat(songlist-edit): entry, draft prompt, paste dialog, styles"
```

---

### Task 9: Register the gadget

**Files:**
- Modify: `src/gadgets/gadgets-definition.yaml` (insert after the `SonglistSheet:` entry, before `SonglistMobile:`)
- Modify: `src/gadgets/contents/SonglistCRUD/SonglistCRUD.less` (end of file)
- Create: `dev-sync/save-gadgets-definition.ts`

- [ ] **Step 1: Add the definition entry**

```yaml
    SonglistEdit:
      description: "Edit mode for {{SonglistTable}}: in-place cells, paste and bulk actions, one Commit per batch. Loaded by SonglistViewSwitch on the first click of Edit."
      authors:
        - Ark
      code:
        - SonglistEditModel.ts
        - SonglistEditDraft.ts
        - SonglistPaste.ts
        - SonglistEditDialog.ts
        - SonglistEditCommit.ts
        - SonglistEditPanel.ts
        - SonglistEditGrid.ts
        - SonglistEdit.ts
        - SonglistEdit.less
      resourceLoader:
        hidden: true
        dependencies:
          - ext.gadget.SonglistCRUD
          - mediawiki.api
          - mediawiki.util
          - jquery
```

The order matters: Dialog before Commit, Panel and Grid (they use `SonglistEditDialog.el`); everything before `SonglistEdit.ts`.

- [ ] **Step 2: Hide the other views while editing**

Append to `SonglistCRUD.less`:

```less
/* Edit mode (SonglistEdit) replaces both views while it is open. */
.songlist-views--edit .songlist-view-list,
.songlist-views--edit .songlist-view-table { display: none; }
```

- [ ] **Step 3: Write the definition deploy script**

`dev-sync/save-gadgets-definition.ts`:

```ts
/**
 * Saves MediaWiki:Gadgets-definition from the built dist/ file. Targeted
 * syncs (sync.ts --gadget) skip this page, so new gadget entries need it.
 * Dry run by default: prints the lines that differ. --write saves.
 *
 *   node dev-sync/save-gadgets-definition.ts
 *   node dev-sync/save-gadgets-definition.ts --write
 */
import { Mwn } from 'mwn';
import { readFileSync } from 'node:fs';

const WRITE = process.argv.includes('--write');
const PAGE = 'MediaWiki:Gadgets-definition';
const text = readFileSync('dist/gadgets/gadgets-definition.wikitext', 'utf8');

process.loadEnvFile('.env');
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT, silent: true,
});

const live: string = (await bot.read(PAGE)).revisions?.[0]?.content ?? '';
const a = live.replace(/\r/g, '').trimEnd().split('\n');
const b = text.replace(/\r/g, '').trimEnd().split('\n');
const removed = a.filter((l) => !b.includes(l));
const added = b.filter((l) => !a.includes(l));
removed.forEach((l) => console.log('- ' + l));
added.forEach((l) => console.log('+ ' + l));
if (!removed.length && !added.length) console.log('same');
if (WRITE && (removed.length || added.length)) {
  const r = await bot.save(PAGE, text, 'Gadgets: song list edit mode');
  console.log(`saved ${PAGE} → ${r.newrevid}`);
}
```

- [ ] **Step 4: Build and check the output**

Run: `node node_modules/vite/bin/vite.js build`
Expected: succeeds; `dist/gadgets/contents/SonglistEdit/` holds the eight `.js` files and `SonglistEdit.css`; the generated `gadgets-definition.wikitext` has a `SonglistEdit[ResourceLoader|dependencies=ext.gadget.SonglistCRUD,…|hidden]` line listing them in order.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/gadgets-definition.yaml src/gadgets/contents/SonglistCRUD/SonglistCRUD.less dev-sync/save-gadgets-definition.ts
git commit -m "chore(gadgets): register SonglistEdit; definition deploy script"
```

---

### Task 10: Edit option in the switcher

**Files:**
- Modify: `src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts`
- Modify: `dev-utils/gadget-test/songlist-viewswitch.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `songlist-viewswitch.test.ts`:

```ts
describe('SonglistViewSwitch Edit option', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  afterEach(() => {
    delete g.mediaWiki.user;
    delete g.mediaWiki.Api;
    delete g.mediaWiki.loader;
    delete g.mediaWiki.config;
    delete g.SonglistEdit;
  });

  function editor(canEdit: boolean) {
    g.mediaWiki.user = { isAnon: () => false };
    g.mediaWiki.config = { get: () => 'Rinu' };
    g.mediaWiki.Api = function () {
      return { get: () => Promise.resolve({ query: { pages: [{ actions: { edit: canEdit } }] } }) };
    };
    g.mediaWiki.loader = { using: () => Promise.resolve() };
  }

  it('adds Edit for someone who can edit songs.json', async () => {
    editor(true);
    const { block, heading } = page();
    S().init(block);
    await flush();
    expect(heading.querySelector('[data-view="edit"]')).not.toBeNull();
  });

  it('leaves Edit out otherwise', async () => {
    editor(false);
    const { block, heading } = page();
    S().init(block);
    await flush();
    expect(heading.querySelector('[data-view="edit"]')).toBeNull();
  });

  it('opens Edit mode without storing it as the preference', async () => {
    editor(true);
    const opened: any[] = [];
    g.SonglistEdit = { open: (b: any, o: any) => { opened.push(o.jsonPage); return Promise.resolve(); }, requestExit: () => Promise.resolve(true) };
    const { block, heading } = page();
    S().init(block);
    await flush();
    (heading.querySelector('[data-view="edit"]') as HTMLElement).click();
    await flush();
    expect(block.classList.contains('songlist-views--edit')).toBe(true);
    expect(opened).toEqual(['Rinu/Songs/songs.json']);
    expect(localStorage.getItem('songlist-view')).toBeNull();
  });

  it('asks before leaving Edit mode and stays when refused', async () => {
    editor(true);
    let answer = false;
    g.SonglistEdit = { open: () => Promise.resolve(), requestExit: () => Promise.resolve(answer) };
    const { block, heading } = page();
    S().init(block);
    await flush();
    (heading.querySelector('[data-view="edit"]') as HTMLElement).click();
    await flush();
    (heading.querySelector('[data-view="list"]') as HTMLElement).click();
    await flush();
    expect(block.classList.contains('songlist-views--edit')).toBe(true);
    answer = true;
    (heading.querySelector('[data-view="list"]') as HTMLElement).click();
    await flush();
    expect(block.classList.contains('songlist-views--edit')).toBe(false);
  });
});
```

(`page()`, `S()` and `g` are the helpers already at the top of that file; the existing `beforeEach` clears `localStorage`.)

- [ ] **Step 2: Run to see them fail**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-viewswitch.test.ts`
Expected: the 4 new tests FAIL (no Edit option); the 10 old ones still pass.

- [ ] **Step 3: Implement**

In `SonglistViewSwitch.ts`:

1. Below `const OPTIONS = [...]`, add:

```ts
    const EDIT_OPTION = ['edit', 'fa-pen', 'Edit'];
```

2. Replace `buildSwitcher` with a version that builds from a list, plus a function to add Edit later:

```ts
    function optionButton(o: string[]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'slviews-switch__opt';
        b.setAttribute('role', 'radio');
        b.dataset.view = o[0];
        b.innerHTML = '<i class="fa-solid ' + o[1] + '" aria-hidden="true"></i><span>' + o[2] + '</span>';
        return b;
    }

    function buildSwitcher(): HTMLElement {
        const group = document.createElement('div');
        group.className = 'slviews-switch';
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', 'Song list view');
        OPTIONS.forEach(function (o) { group.appendChild(optionButton(o)); });
        return group;
    }
```

3. Add helpers above `setView`:

```ts
    function jsonPageOf(block: HTMLElement) {
        const t = block.querySelector('table.songlist-dt');
        const j = t && t.getAttribute('data-json');
        return j || ((mw.config.get('wgTitle') || '').split('/')[0] + '/Songs/songs.json');
    }

    // Signed-in users who may edit the songs.json page get the Edit option.
    // One small query per block; any failure means no Edit option. Readers
    // stop at the first line, before anything else is read.
    function canEdit(block: HTMLElement): Promise<boolean> {
        if (!mw.user || mw.user.isAnon() || !mw.Api) return Promise.resolve(false);
        return Promise.resolve(new mw.Api().get({
            action: 'query', prop: 'info', intestactions: 'edit', titles: jsonPageOf(block), formatversion: 2,
        })).then(function (r: any) {
            const p = r && r.query && r.query.pages && r.query.pages[0];
            return !!(p && p.actions && p.actions.edit);
        }, function () { return false; });
    }

    function openEdit(block: HTMLElement, sw: HTMLElement) {
        Promise.resolve(mw.loader.using('ext.gadget.SonglistEdit')).then(function () {
            return (window as any).SonglistEdit.open(block, { jsonPage: jsonPageOf(block) });
        }).then(null, function () {
            setView(block, sw, readView(), false);
        });
    }
```

4. Replace `setView` with:

```ts
    function setView(block: HTMLElement, sw: HTMLElement, view: string, focus: boolean) {
        block.dataset.view = view;
        block.classList.toggle('songlist-views--table', view === 'table');
        block.classList.toggle('songlist-views--edit', view === 'edit');
        Array.prototype.forEach.call(sw.querySelectorAll('.slviews-switch__opt'), function (b: HTMLElement) {
            const on = b.dataset.view === view;
            b.setAttribute('aria-checked', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
            if (on && focus) b.focus();
        });
        if (view === 'table') openTable(block);
        if (view === 'edit') openEdit(block, sw);
    }

    // Leaving Edit mode goes through SonglistEdit.requestExit (it may ask
    // to commit). Every other change is immediate. Edit is never stored as
    // the preference.
    function go(block: HTMLElement, sw: HTMLElement, view: string, focus: boolean) {
        const cur = block.dataset.view || 'list';
        if (view === cur) return;
        function apply() {
            if (view !== 'edit') writeView(view);
            setView(block, sw, view, focus);
        }
        if (cur !== 'edit' || !(window as any).SonglistEdit) { apply(); return; }
        Promise.resolve((window as any).SonglistEdit.requestExit(block)).then(function (ok: boolean) {
            if (ok) apply();
        });
    }
```

5. In `init`, replace the click and keydown listeners and the last line with:

```ts
        sw.addEventListener('click', function (e) {
            e.stopPropagation();
            const b = (e.target as HTMLElement).closest('.slviews-switch__opt') as HTMLElement | null;
            if (!b || !b.dataset.view) return;
            go(block, sw, b.dataset.view, false);
        });
        sw.addEventListener('keydown', function (e) {
            const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1
                : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            e.stopPropagation();
            const views = Array.prototype.map.call(sw.querySelectorAll('.slviews-switch__opt'),
                function (b: HTMLElement) { return b.dataset.view; }) as string[];
            const i = views.indexOf(block.dataset.view || 'list');
            go(block, sw, views[(i + step + views.length) % views.length], true);
        });

        setView(block, sw, readView(), false);

        // The Edit button arrives after the first setView, so it starts
        // unchecked and out of the tab order like any unchosen option.
        canEdit(block).then(function (ok) {
            if (ok && !sw.querySelector('[data-view="edit"]')) {
                const b = optionButton(EDIT_OPTION);
                b.setAttribute('aria-checked', 'false');
                b.tabIndex = -1;
                sw.appendChild(b);
            }
        });
```

- [ ] **Step 4: Run all switcher tests**

Run: `node node_modules/jest/bin/jest.js dev-utils/gadget-test/songlist-viewswitch.test.ts`
Expected: PASS, 14 tests.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts dev-utils/gadget-test/songlist-viewswitch.test.ts
git commit -m "feat(songlist): Edit option in the view switcher for editors"
```

---

### Task 11: Cut-over (remove the old tools, archive the spreadsheet)

**Files:**
- Modify: `src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts`
- Modify: `src/gadgets/gadgets-definition.yaml`
- Move: `src/gadgets/contents/SonglistSheet/` → `archive/unused-gadgets/SonglistSheet/`
- Move: `src/gadgets/libraries/jspreadsheet/` → `archive/unused-gadgets/jspreadsheet/`

- [ ] **Step 1: Remove the table's editor tools from `SonglistCRUD.ts`**

Delete:
- the whole `function processContent($content: any) { ... }`
- the three registrations that call it: `mw.hook('wikipage.content').add(processContent);`, the `mw.hook('datatables.loaded').add(...)` block, and the `$(document).on('init.dt', ...)` block
- the whole `function injectActionsColumn($table: any, jsonPage: any) { ... }`

Then run the typecheck:

Run: `node node_modules/typescript/bin/tsc -p tsconfig.jest.json`

It now reports functions that nothing calls (`noUnusedLocals`), such as `openSongModal`, `openDeleteDialog`, `findSong`, `buildSongForm` and the placement-form helpers. Delete each function it names, and run the typecheck again. Repeat until it reports 0 errors.

Keep everything the `SonglistCRUDApi` object exports, except these four test seams, which go with the form: `_buildNewEntry`, `_buildSongForm`, `_updatePlacement`, `_readPlacement` (remove those four lines from the object first, so their functions show up as unused too). `readJson`, `writeJson`, `apiErrorMessage`, `sortByDate`, `reindex`, `toast`, `attachTitleSuggestions` (if still defined), `applyPlacement`, `identity`, `PLACE_FIRST` and `refreshTable` stay.

- [ ] **Step 2: Archive the spreadsheet gadget and its library**

```bash
git mv src/gadgets/contents/SonglistSheet archive/unused-gadgets/SonglistSheet
git mv src/gadgets/libraries/jspreadsheet archive/unused-gadgets/jspreadsheet
```

In `gadgets-definition.yaml`, delete the whole `SonglistSheet:` entry and the whole `jspreadsheet:` entry (including its `comment` block). Their wiki pages stay; they no longer load once the definition stops listing them.

- [ ] **Step 3: Check nothing still refers to them**

Run: `grep -rn "SonglistSheet\|jspreadsheet\|slcrud-btn-sheet" src`
Expected: no matches, except comments you may update to say the spreadsheet was retired.

- [ ] **Step 4: Run everything**

Run: `node node_modules/jest/bin/jest.js && node node_modules/typescript/bin/tsc -p tsconfig.jest.json && node node_modules/vite/bin/vite.js build`
Expected: all tests pass, 0 type errors, build succeeds, and `dist/` no longer has `SonglistSheet`.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts src/gadgets/gadgets-definition.yaml archive/unused-gadgets src/gadgets/contents/SonglistSheet src/gadgets/libraries/jspreadsheet
git commit -m "refactor(songlist): retire the row modal and the spreadsheet for edit mode"
```

---

### Task 12: Full verification

- [ ] **Step 1:** `node node_modules/jest/bin/jest.js` — every suite passes.
- [ ] **Step 2:** `node node_modules/typescript/bin/tsc -p tsconfig.jest.json` — 0 errors.
- [ ] **Step 3:** `node node_modules/vite/bin/vite.js build` — succeeds.
- [ ] **Step 4:** Re-read the spec's Decisions table and tick each row against the code. Write down anything missing in the report instead of guessing a fix.

---

### Task 13: Deploy and check on the wiki (needs the user's go-ahead)

Deploying edits the live wiki. Ask the user before each command in this task.

- [ ] **Step 1: Sync the gadgets**

Run: `node dev-sync/sync.ts --gadget "SonglistCRUD, SonglistEdit" --summary "Song list: edit mode"`
Expected: the `SonglistCRUD` pages and the new `Gadget-SonglistEdit*` pages saved, no failures.

- [ ] **Step 2: Save the definition**

Run: `node dev-sync/save-gadgets-definition.ts` and check the printed diff: the SonglistEdit line added, the SonglistSheet and jspreadsheet lines removed, nothing else. Then: `node dev-sync/save-gadgets-definition.ts --write`.

- [ ] **Step 3: Manual checks** (signed in as an editor, desktop, light and dark theme):
  - **Entry:** List | Table | Edit shows; Edit loads the grid beside the infobox; a reader who is not signed in sees no Edit.
  - **Speed:** on Kanipan. (672 songs), Edit opens and typing in a cell stays instant.
  - **Editing:** change a title, an ID (paste a URL), a type, featured artists, a date; Esc restores; Tab and Enter move.
  - **Filters:** filter by year, tick rows, mark deleted on YouTube; change the filter and the selection clears; a changed row hidden by the filter shows in the commit bar count.
  - **Paste:** paste three rows from a spreadsheet and a few URLs; duplicates are flagged.
  - **Commit:** Review lists the changes; Commit makes exactly one edit with the generated summary; the list and table refresh.
  - **Conflicts:** with two browser windows, change the same field in both and commit both; the second shows the conflict choice.
  - **Drafts:** reload with uncommitted changes (the browser warns); come back and Restore.
  - **Leaving:** switch to List with changes pending: Stay, Discard, Keep draft and Commit all behave.
  - **Old tools gone:** no Spreadsheet button, no hover edit or delete icons in Table view.
- [ ] **Step 4: Report** what passed and anything that didn't, with screenshots of failures.
