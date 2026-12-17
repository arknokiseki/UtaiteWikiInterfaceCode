# Song list edit mode — design

Date: 2026-12-17
Status: approved in conversation, pending written-spec review
Follows: `2026-12-17-songlist-views-design.md` (List and Table views, live)

## Goal

One place to edit a song list: an **Edit** mode on the table, next to List
and Table. Editors change cells in place, add or paste many rows, apply bulk
actions, and save everything as **one** wiki edit with **Commit**. It
replaces three tools: the per-row modal (Add song, Edit, Delete) and the
Spreadsheet editor.

### What is wrong today

- **Editing is invisible by default.** Add and Edit exist only in table view,
  and classic list is now the default, so an editor on the list sees no
  editing controls.
- **One modal per song, one wiki edit per save.** Fixing ten songs means ten
  modals and ten edits.
- **The spreadsheet is feared.** It already saves in one edit, but it is a
  full-screen beta with a steep learning curve, and early versions lost
  editors' work. Its commit rewrote the whole file from the copy loaded at
  open time.

### What editors do

All four are common: adding new covers, fixing a few rows, marking videos
deleted or privated, and building or importing whole lists.

## Decisions

| Question | Decision |
|---|---|
| Approach | Edit mode on the table (approach A); queued modals and a polished spreadsheet rejected |
| Entry | Third switcher option, List \| Table \| Edit, for signed-in users who can edit `songs.json` |
| Saving | Changes stay local until Commit; Commit writes one edit |
| Filters while editing | Stay enabled; rules below keep edits safe |
| Common fields | Edited in the grid |
| Rare fields | Side panel per row |
| Bulk work | Row checkboxes and a bulk bar; Paste rows for imports |
| Drafts | Only changes, in `localStorage`, per artist |
| Conflicts | Three-way merge per field; same field changed on both sides asks |
| Spreadsheet | Retired at cut-over; code and library archived |
| Old modal tools | Kept until Edit mode ships, removed in the same release |
| Phones | No Edit mode |

## Entering and leaving

- **The Edit option is drawn** only for signed-in users, and only after one
  `action=query&prop=info&intestactions=edit` check on the `songs.json` page
  says they can edit it. Others never see it.
- **Edit mode code is a separate gadget, `SonglistEdit`**, loaded on the
  first click of Edit (like SonglistSheet was). Readers' page weight does not
  change.
- **Opening Edit** loads `songs.json` fresh (`readJson`, which also gives the
  revision timestamp used for conflict checks) and shows every song on one
  page: no pagination.
- **A waiting draft** for this artist (see Drafts) asks: Restore or Discard.
- **Leaving Edit** (switching to List or Table) with changes pending asks:
  Commit, Keep draft, or Discard.
- **The stored view preference** never becomes `edit`. A reload with a draft
  opens Table, and the draft prompt appears on the next click of Edit.

## The grid

Edit mode sits beside the infobox like the other views (`display:
flow-root`), in about 780px.

**Columns:** ☐ · No. · Title · YouTube · NicoNico · Type · Featured · Date · ⋯

| Field | Where | Control |
|---|---|---|
| Title | grid | Raw wikitext while focused, rendered otherwise |
| YouTube, NicoNico | grid | ID input, validated with the schema's patterns; a pasted URL keeps just the ID |
| Type (`song_type`) | grid | Dropdown: cover, original, stream, privated |
| Featured | grid | Chip input: Enter or comma makes a chip; autocomplete from names already in this list; raw wikitext while focused. The owner is shown here (hidden only in read views) |
| Date | grid | Text; soft warning when not `YYYY-MM-DD`, never a block |
| Bilibili, translation, version, title note, YT offset, status, Original and Self-cover flags, notes, "original with", other services, deleted and privated sites | side panel | Inputs, checkboxes, list editors |
| `sort_index`, `order` | nowhere | Set on commit by `normalizeForWrite` and `reindex`, as today |

- **Rendering:** cells are plain text until focused; only the focused cell
  becomes an input. 672 rows (the largest list, Kanipan.) × 9 columns is about
  6,000 text cells.
- **Keyboard:** Tab and Shift+Tab move between cells; Enter confirms and moves
  down; Esc restores the cell's value from before the edit. The row's ⋯ menu
  has Revert row and Open details.
- **Row colors:** changed rows yellow (`--bg-warning`-like tint), new rows
  green, deleted rows struck through until Commit.
- **Validation:** invalid cells get a red outline with the reason on hover,
  from `SonglistSchema.sanitizeValue`. Commit is blocked by errors in fields
  the editor changed and in new rows (`validateEntry`). Untouched old values
  never block, as in the spreadsheet. A bad date is only a warning.

### Side panel

- **Opens from the right, over the infobox,** for one song.
- **Edits go into the same draft** as the grid; closing the panel keeps them.
- **Placement** ("place after …" among songs on the same date) works as in
  today's modal, reusing `applyPlacement` at commit time, so removing the
  modal loses nothing.

## Filters, sorting and selection

The toolbar keeps search, type chips and the year menu. While editing:

1. **Edits belong to the song, not the row position.** Each song gets a
   stable key when Edit opens (its index in the loaded file). Sorting,
   filtering and searching only change what is visible.
2. **Nothing moves while you type.** A cell edit never re-sorts or
   re-filters; the table re-applies filters and order only when a filter, the
   search, or a column header is used.
3. **Selection covers visible rows only.** Changing a filter or the search
   clears it, so bulk actions never touch hidden rows.
4. **Hidden changes are named in the commit bar:** "… · 2 hidden by the
   current filter · Show all". Show all clears the filters.
5. **Review and Commit cover every change**, whatever is visible.

## Adding, pasting, deleting

- **+ Add row** inserts a blank row at the top (green), focuses Title, and
  defaults Type to cover and Date to today. On commit, new rows are placed by
  date, as today.
- **Paste rows** opens a box for copied cells (Google Sheets, Excel) or one
  URL per line:
  1. Columns are guessed from a header row if present, else from content
     (11-character IDs → YouTube, `sm…`/`nm…`/`so…` → NicoNico,
     `YYYY-MM-DD` → date, the rest → title). A dropdown above each column
     corrects a guess.
  2. A line with only a video URL becomes a row with that ID.
  3. A preview shows how many rows will be added, likely duplicates (same
     YouTube or NicoNico ID as an existing song), and rows with errors.
  4. **Skip duplicates** or **Add anyway**; the rows join the draft as new.
- **Delete rows** (bulk bar) strikes the rows through until Commit; one click
  restores each.

### Bulk bar

Shown when rows are ticked: **Mark deleted on…** (YouTube, NicoNico,
Bilibili), **Mark privated on…**, **Set type…**, **Delete rows**.

## Commit

### Review

The commit bar's **Review** opens a summary:

- one line per song with old → new per changed field, e.g.
  `Your — Featured: + Hima72`
- added and deleted songs listed apart
- validation errors first; clicking one jumps to its cell

All text in Review is set with `textContent`.

### Writing

1. Re-read `songs.json` (`readJson`).
2. **Three-way merge per field.** *Base* is the file as loaded when Edit
   opened, *mine* is base plus the draft, *theirs* is the fresh file.
   - Songs are matched base → theirs by the whole base row first, then by
     the fingerprint `title + youtube_id + niconico_id + upload_date +
     version` (the same idea as `findSong`).
   - A field changed only in mine takes mine; changed only in theirs takes
     theirs; changed in both to different values is a **conflict**.
   - A song I changed that they deleted, or that I deleted and they changed,
     is a conflict.
   - My added rows are appended; my deleted rows are removed if still
     present.
3. **Conflicts** stop the commit. Review shows each conflicting field with
   both values and a choice; Commit is enabled once every choice is made.
4. `normalizeForWrite`, `sortByDate`, `reindex`, then one `writeJson` with
   `basetimestamp` / `starttimestamp` from the fresh read. If the wiki
   rejects it as an edit conflict (someone saved during the merge), go back
   to step 1.
5. **Edit summary** from the changes:
   `[SonglistCRUD] 2 added, 3 changed, 1 deleted (Kilmer, Your, KING…)`.
6. On success: clear the draft, refresh the table and list (as
   `refreshTable` does), and stay in Edit mode on the fresh file.

The file is never written from the copy loaded at open time. That is the
spreadsheet's old failure, and step 2 is what prevents it.

## Drafts

- **Key:** `songlist-draft:<jsonPage>`.
- **Content:** only changes. For each changed or deleted song, the changed
  fields and the song's whole base row (to re-find it, about 475 bytes);
  for new songs, the row; plus the base revision timestamp. Fixing 20 songs
  is about 5 KB; every song of the largest list stays under 319 KB, far
  below the browser's ~5 MB per site.
- **Saved half a second after the last change**, not per keystroke.
- **Restoring** re-finds each song in the current file with the matching
  rules above. Songs that can no longer be found are left out, and a notice
  says how many.
- **Storage full or blocked:** editing continues, and the commit bar says
  "Draft can't be saved on this device".
- **Leaving the page** with changes pending triggers the browser's
  `beforeunload` warning.

## Security

Every input path is untrusted:

| Path | Handling |
|---|---|
| Grid and panel display | Rendered through the renderer's `escapeHtml` / `parseWikiMarkup` (allows only `http(s)` links); inputs filled with `.value`, text with `textContent`, never `innerHTML` from data |
| Paste | Only `text/plain` from the clipboard; every value through `SonglistSchema.sanitizeValue`, every row through `validateEntry` |
| URL → ID | Only YouTube, NicoNico and Bilibili hosts; the ID must pass the schema pattern |
| Restored draft | `try/catch` around `JSON.parse`; shape checked; every value through `sanitizeValue`; a bad draft is dropped with a notice |
| Review | `textContent` only |
| Save | `mw.Api` with the CSRF token (`writeJson`, as today) |
| Rendered page | Wikitext fields hold only what an editor could already write on the wiki; Lua escapes (`esc`, `safeId`, `sanitiseArtist`) and MediaWiki's sanitizer runs on top |

Tests cover hostile values: `<img src=x onerror=…>`, `javascript:` links,
`}}{{template` in IDs, and a tampered draft.

## Units

| File | Responsibility |
|---|---|
| `SonglistEdit/SonglistEditModel.ts` | Pure: base rows with keys, patches, adds, deletes, revert, summary, three-way merge |
| `SonglistEdit/SonglistEditDraft.ts` | Pure apart from `localStorage`: save (debounced), load, validate, drop |
| `SonglistEdit/SonglistPaste.ts` | Pure: parse pasted text, guess columns, extract IDs from URLs, find duplicates |
| `SonglistEdit/SonglistEditGrid.ts` | DOM: grid, focus-to-edit cells, keyboard, selection, bulk bar, commit bar |
| `SonglistEdit/SonglistEditPanel.ts` | DOM: side panel for one song |
| `SonglistEdit/SonglistEditCommit.ts` | Review dialog, conflict choices, write |
| `SonglistEdit/SonglistEdit.less` | Styles |
| `SonglistCRUD/SonglistViewSwitch.ts` | Third option, rights check, lazy load of `ext.gadget.SonglistEdit` |

`SonglistEdit` depends on `ext.gadget.SonglistCRUD` (for `SonglistSchema`,
`SonglistRenderer` and `SonglistCRUDApi`) and is registered without
`default`.

## Cut-over (the release that ships Edit mode)

- Remove from `SonglistCRUD.ts`: the modal Add, Edit and Delete, the hover
  row icons, the editor buttons in the toolbar, and the Spreadsheet button.
  Keep `readJson`, `writeJson` and the other helpers that `SonglistCRUDApi`
  exposes.
- Move `src/gadgets/contents/SonglistSheet/` and
  `src/gadgets/libraries/jspreadsheet/` to `archive/unused-gadgets/`, and
  remove both entries from `gadgets-definition.yaml`. Their wiki pages stay;
  they load only when listed in the definition.

## Testing

- **Model:** patch, revert, add, delete, summary; merge with no overlap,
  theirs-only changes, both-changed conflicts, deleted-vs-changed, songs
  matched by fingerprint after reordering.
- **Draft:** round-trip, debounce, quota error, tampered and malformed
  drafts dropped.
- **Paste:** TSV with and without headers, URL lines, column guesses, ID
  extraction (only allowed hosts), duplicates, hostile values.
- **Grid (jsdom):** focus-to-edit, Esc revert, Tab order, selection cleared on
  filter change, no re-sort on edit, hidden-changes count.
- **Manual on the wiki:** Kanipan. (672 songs) for speed; two editors
  committing at once for conflicts; a reload with a draft; the leave-page
  warning; light and dark themes.

## Out of scope

- Drag-and-drop reordering (Placement in the side panel covers same-day order).
- Editing on phones.
- A site-wide restyle of `{{feat}}`.
