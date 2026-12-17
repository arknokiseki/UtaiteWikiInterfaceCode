# Song list views (classic and table) — design

Date: 2026-12-17
Status: approved in conversation, pending written-spec review

## Goal

`{{SonglistTable}}` gets two views of the same `songs.json`:

- **Classic** (the default): a server-rendered list, like `{{Playlist}}` on
  `Hakka Mitsuki`. It is in the page HTML, so Ctrl+F finds every song.
- **Table**: the DataTables view for sorting, filtering, and editing.

A switcher moves between them. Classic is what every reader sees first.

### What is wrong today

Seen on `Ameno Kosame` (97 songs) and `Rinu` (246 songs):

- **The table leaves a large gap.** The toolbar sits beside the floated
  infobox, but the 100%-wide table cannot fit there, so it drops below the
  infobox. That leaves about 1000px of empty space between "Columns" and the
  first row.
- **The list overlaps the infobox.** The sticky year bar (`.songlist-ml-yr`) is
  a full-width block with a background. It runs under the float and paints
  over it.
- **Rows are noisy.** Greyed-out icons for missing sites, "N/A" and "–" in empty
  cells, and a red Delete button on every row.
- **The toolbar is scattered** over three rows, and only signed-in editors get
  the Type filter.
- **Featured lists are loud.** `{{feat}}` is a saturated pink pill with a shadow
  and a hover lift. Rows on Rinu's and Jel's pages carry up to 10 of them.
- **Mobile rows are tall** (title, then the date on its own line), and the list
  numbers do not show.

## Decisions

| Question | Decision |
|---|---|
| Default view | Classic, for everyone, editors included |
| Switcher | Segmented "List \| Table" control in the section header (option A) |
| Remembering | The reader's choice, in `localStorage`, across all artist pages |
| Classic row | One line: title, link icons, notes on the left; date aligned right |
| Featured artists | Soft-tint chips on their own line under the title, only when present |
| `{{feat}}` style | Restyled inside the song list only; the template itself is unchanged |
| Page owner in featured lists | Hidden at render time; `songs.json` is unchanged |
| Long lists on desktop | Scroll container beside the infobox |
| Mobile | List only, no switcher, no scroll container |
| Table layout | Beside the infobox, four columns plus editor actions |
| Table toolbar | One compact row; filters for every reader |
| `listview=true` | Accepted, does nothing (list is the default everywhere) |

## Classic view

Rendered by `Module:SonglistFromJson` (`renderMobile`), as today. It stays the
only rendering with no JavaScript.

### Row

```
42. "We Are!" (translation) -ver.- [yt][nnd][bb]  (note) [Original] [Deleted]   2019-04-10
    [Root] [Vau] [Terutokun] [Pretz] [Atto] [Ketchup] [Shion] [Rose] [Lapis]
```

- The row is a two-column grid: content on the left (`minmax(0, 1fr)`), date on
  the right (`auto`, tabular numbers, no wrap).
- **Line 1:** the title in quotes, then the translation, version and title note
  in `<small>`, then link icons for the sites the song has (YouTube,
  NicoNico, Bilibili, as the list shows today; other services stay
  table-only). Icons for missing sites are left out; today YouTube and
  NicoNico show greyed out in the table. Then the
  notes, the Original and Self-cover badges, and the Deleted and Privated
  badges.
- **Line 2** (only when the song has featured artists): the chips, wrapping
  freely.
- **Unknown dates** show nothing in the date column, not "N/A".
- On phones the link icons keep their own column on the right with the 44px tap
  targets, as now. The date moves under the title in small text, and the list
  numbers show again.

### Year groups

- A year heading reads "2020 · 14 songs".
- The year chips stay as plain fragment links (`#songlist-y2020`).
- On desktop the year heading sticks to the top of the scroll container, not
  the page, so it can't hide behind the site's sticky header.

### Featured chips (soft tint)

- Scoped override: `.songlist-ml-wrap .orikyoku-badge__featuring` and the
  table's Details cell.
- Pink at about 14% strength as the background, with dark pink text (light pink
  in dark mode). No shadow and no hover lift; links inherit the chip text color.
- `{{feat}}` is used on 441 articles. Its site-wide style in `badge.less` stays
  as is; whether to adopt the soft tint site-wide is a later, separate decision.

### Hiding the page owner

- The owner is the root of the JSON page path: `Rinu` for
  `Rinu/Songs/songs.json`. This is the same root `getOptions` already derives.
- An artist entry is dropped when its link target or display text equals the
  owner. The comparison ignores case, treats `_` as a space, and strips the
  `[[ ]]` brackets.
- Variant spellings and aliases do not match and stay visible. That is
  accepted.
- The Lua list and the JS table apply the same rule. On Rinu's page this
  removes a chip from 20 of the 34 collab rows; on Jel's, from 10 of 14.

### Layout beside the infobox

- **Desktop:** the list wrapper gets `display: flow-root`, so it sits beside the
  floated infobox instead of running under it.
- **Long lists, desktop only:** when there are more than 20 songs, Lua adds
  `songlist-ml-wrap--long`. That class sets `max-height: 70vh` and
  `overflow: auto`. Shorter lists stay flat.
- **Not on phones:** the container never applies on mobile (`.mw-mf`,
  `.is-mobile-device`). The mobile stylesheet records that a nested scroll
  region made the list unusable there.
- **Print:** `@media print` removes the height limit.
- Ctrl+F and the year-chip anchors scroll the container to the match. That is
  browser behavior for nested scroll regions, and needs checking in Chrome and
  Firefox.

## Switcher

- It is drawn by JS only, so a reader without JS never sees a control that does
  nothing.
- **Placement:** the end of the section heading that contains
  `{{SonglistTable}}` (the nearest preceding `.mw-heading`), next to Citizen's
  edit and collapse icons. When no heading precedes the block in the same
  section, it goes at the top right of the block.
- **Markup:** a two-button segmented control, "List" and "Table", each with an
  icon. `role="radiogroup"` with `aria-checked`, and arrow keys move between the
  options.
- **Stored state:** `localStorage` key `songlist-view`, value `list` or `table`.
  A missing or invalid value means `list`. When `localStorage` is unavailable
  (private mode), the switcher still works but forgets the choice.
- **Initial view:** a reader who stored `table` sees the list first, then the
  table once the gadget runs. That short flash is accepted.
- **Not rendered on mobile.**
- **Several lists on one page:** each `{{SonglistTable}}` gets its own
  switcher, and all of them share the stored preference.

## Table view

### Layout

- The table block (toolbar, table, footer) also gets `display: flow-root`, so it
  sits beside the infobox like the list. It never drops below it, so switching
  views never opens a gap.
- **Lazy initialization:** DataTables starts on the first switch to Table, not
  at page load. Readers who stay on the list never fetch the `songs.json` raw
  page through AJAX, and the column widths come out right because the table is
  visible when it is measured.

### Columns

| # | Column | Content |
|---|---|---|
| 0 | No. | Row number, numeric sort |
| 1 | Title | Title, translation, version and title note, then link icons for the sites the song has |
| 2 | Details | Featured chips (soft tint, owner hidden), notes, Original and Self-cover badges, Deleted and Privated badges, status text. Blank when empty |
| 3 | Date | Right-aligned, tabular numbers. Blank when unknown; sorted with `dateSortKey` |
| 4 | (editors) | Edit and delete icons, shown when a row is hovered or has focus |

- The thead in `Template:SonglistTable` drops to these four columns (the action
  column is injected by JS, as today).
- The column-visibility ("Columns") button is removed for song lists.

### Toolbar (one row)

- **Search box:** 24px tall, about 130px wide, with a magnifier icon.
- **Type chips:** All, Covered, Original, Self-cover, Stream, Privated, Deleted.
  These are the seven existing filter values, now small chips with one active
  at a time, and available to every reader. The per-page memory
  (`_filterMemory`) keeps working.
- **Year:** a small text menu ("Year All ▾") listing the years in the data.
- **Editors only, at the right end:** Spreadsheet and Add song, at the same
  small size.

### Footer

- "41–45 of 246 · Show 50 ▾" on the left, pagination on the right.
- The page-size menu offers 25, 50, 100 and All. "All" lets Ctrl+F work in the
  table too.

## Files touched

| File | Change |
|---|---|
| `wiki/modules/SonglistFromJson.lua` | New row markup; featured line; owner hiding; year counts; `--long` class; blank unknown dates; no disabled icons |
| `wiki/templates/SonglistTable.wikitext` | List shown everywhere; table block hidden until opened; four-column thead; `listview` becomes a no-op |
| `src/gadgets/contents/SonglistMobile/SonglistMobile.less` | Row grid; soft-tint chips; `flow-root`; desktop scroll container; print rule; mobile numbers |
| `src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts` | Four columns; owner hiding; blank empty cells; present-only icons |
| `src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts` | Toolbar and type filter move out to SonglistToolbar; editor buttons join its slot; hover action icons; column indices updated |
| `src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts` (new) | Switcher, stored preference, lazy table initialization |
| `src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts` (new) | Search, type chips and year menu for every reader; slot for editor buttons |
| `dev-sync/deploy-songlist-views.ts` (new) | Save the module and template; purge the pages that use the template |
| `src/gadgets/contents/SonglistCRUD/SonglistCRUD.less` | Toolbar, chips, switcher, action icons |
| `src/gadgets/core/datatables/datatables-helper.ts` | Skip song-list tables until the switcher opens them; page-size menu with All; no colvis for song lists |
| `src/gadgets/gadgets-definition.yaml` | Add `SonglistViewSwitch.ts` to `SonglistCRUD` |

`SonglistMobile` stays styles-only (no `.js`), as its header comment requires.

## Risks

- **Column indices.** `SonglistCRUD.ts` reads cells by index (the action column,
  the Info cell, the No. column type). Going from 6 to 4 columns needs every
  index constant updated. Edit and delete must be checked after sorting and
  filtering.
- **Two renderers.** Lua and JS must agree on owner hiding, blank values and
  icon sets. Pages are parser-cached, so the Lua change shows only after a
  purge or a new edit.
- **Infobox-less pages.** `flow-root` and the scroll container must look right
  when there is no float; the block then takes the full width.
- **Shrinking width.** A `flow-root` block next to a float keeps that narrower
  width for its whole height, even below where the infobox ends. That is
  accepted, since the scroll container's height is limited.

## Testing

- **Lua** (`dev-utils/lua-test` harness): row markup, featured line, owner
  hiding (exact, case, underscores, `[[Target|Display]]`, non-match), year
  counts, the `--long` threshold, blank unknown dates.
- **Jest:** renderer columns, owner hiding matching the Lua cases, switcher
  state (stored value, invalid value, no `localStorage`).
- **Manual, desktop**, on `Ameno Kosame`, `Rinu`, `Jel` and `Hakka Mitsuki`:
  - no overlap with the infobox, and no gap in table view
  - Ctrl+F finds songs inside the scroll container
  - the year chips scroll the container
  - the reader's choice persists across pages
  - edit and delete hit the right row after sorting and filtering
- **Manual, mobile** (Citizen and Minerva): list only, no switcher, no scroll
  container, numbers visible, tap targets unchanged.
- Dark and light themes for every check.

## Out of scope (next brainstorm)

- **Inline editing in the table:** editable cells, dropdowns for enum columns,
  wikitext cells shown raw while focused, and many changes saved as one edit.
  This replaces editing row by row in modals and the spreadsheet mode.
- **Site-wide restyle of `{{feat}}`.**
