# Merging Template:Album into the main design

Date: 2026-10-08. Follows [2026-08-30-album-template-unification-design.md](2026-08-30-album-template-unification-design.md).

## Where things stand

Both templates already render through `Module:Album` (live rev 296006):

| Template | Invocation | ns-0 pages |
|---|---|---|
| `Template:AlbumType2` | `{{#invoke:Album|main}}` | 185 |
| `Template:Album` | `{{#invoke:Album|main|variant=legacy}}` | 338 |

The engine merge is done. What is left is giving Album's 338 pages the main design
without losing anything the legacy design shows. Every number below was measured
on the live wiki on 2026-10-08 across the 513 pages that use either template.

## What the legacy design shows that the main design does not

| Content | Live use | Decision |
|---|---|---|
| `image3`, `image4` | 14 uses on 8 pages, 1 use | Join the alternate covers in the Cover Art tab |
| `albumdescr` | 2 uses: `with {{VW|CircusP}}`, `[[wikipedia:Touken Ranbu|Touken Ranbu]]` | Card subtitle line |
| `download`, `downloads`, `download2` | 14 uses, 7 pages | "Downloads" section of the Shops & Downloads tab |
| Short-form anchors (title cut at `~`, cut at `(`) | 386 of 1,415 titles (27%) | Invisible `<span id>` aliases |
| `type=unit` adds no category | 85 uses, 19 pages | Adds `[[Category:Units with Albums or Singles]]` |

`image1`, `image2` and `image5` have no uses on either template. `download2` is
dropped by the legacy design too (Kasuka); the merge picks it up.

## Module changes (main design only; the legacy design is untouched)

### Alternate covers

The cover list becomes the legacy design's, in its order: `imagealt`, `imagealt1`,
`imagealt2`, `image3`, `imagealt3`, `image4`, `imagealt4`, `image5`. When any is
set, the main cover and every alternate are drawn with `{{Gallery}}`, captioned
"Main cover" and "Alternate cover N", after the page's own `|gallery=`.

`|gallery=` is always a `{{Gallery|file|caption|…}}` call (71 of 71 uses), so
drawing covers with the same template gives the tab one look instead of two. The
call uses named positions (`|1=file|2=caption`) so a filename holding `=` cannot
turn into a named argument. `{{Gallery}}` holds 40 images; an album has at most 8 covers.

### albumdescr

Added to the card's subtitle line after the romanised and English titles, joined
by ` · ` like them. Both live values are short taglines; the `intro` block above
the tabs would give one line a full-width paragraph.

### Downloads

`download` (or `downloads` when `download` is empty) and `download2`, joined by a
space, render under an `<h4>Downloads</h4>` heading after Japan Only and
International. The Shops & Downloads tab appears when any of the three sections has content.

### Anchor aliases

The legacy design emits three hidden anchors from the raw `albumtitle`: the title
up to `~`, up to `(`, and whole. The main design emits a heading whose id is the
plain title. The merge adds the legacy forms as `<span id="…"></span>`, encoded
with `mw.uri.anchorEncode` exactly as the legacy design does, skipping duplicates
and any that equal the heading's id. They are emitted even with `notoc` (no heading,
so the whole title is kept too), as the legacy design does.

Two editions on one page (`Foo (Limited)`, `Foo (Regular)`) both produce `#Foo`;
the first wins, as it does today.

### Track numbers with a letter: `t<N><letter>`

`t14btitle` is ignored today: the key scan accepts only `t<N>title` and
`track<N>title`. It becomes a track between 14 and 15:

- Keys: `t<N><letter><field>` and `track<N><letter><field>`, one lowercase letter a–z, any field.
- Order: by N, then letter, no letter first: 14, 14a, 14b, 15.
- Label: `14b` by default; `t14bn=` still overrides it.
- Misspelt stems (`trac14bsinger`) are repaired like unsuffixed ones. An exact
  field name wins over reading its first letter as a suffix, so `t14arranger` is
  the arranger of 14. No accepted field or typo is a letter followed by another
  field, so this is never ambiguous.

`t<N>n=` (263 live uses, such as `t18n=18-A`) keeps working unchanged.

## Template changes

`Template:Album` becomes the one template:

```
<includeonly>{{#invoke:Album|main}}{{#ifeq:{{NAMESPACE}}|{{ns:0}}|{{#switch:{{{type|}}}|collab={{#invoke:Bucket|put …unchanged…}}|unit=[[Category:Units with Albums or Singles]]|#default=[[Category:Singers with Albums or Singles]]}}{{#if:{{{imagealt3|}}}|[[Category:AlbumType2-imagealt3]]|}}|}}</includeonly>
```

- `collab` writes to the Bucket and adds no category: Album's rule. Nine
  AlbumType2 pages leave the Singers category (TOKOTOKO Albums, Misc. Albums,
  RetasuP Albums, Neru Albums, Defstar Records Inc. Albums, CREST Albums,
  TAMUSIC Albums, two UraShimaSakataSen/Discography subpages): producer, label and unit pages.
- The Bucket write is guarded to ns 0, as Album does today. AlbumType2 writes from
  any namespace; with the guard, sandbox and user-space drafts no longer add rows.
- `Template:AlbumType2` becomes `#REDIRECT [[Template:Album]]`.
- `Template:Album/doc` takes AlbumType2's 2026-10-03 documentation, renamed;
  `Template:AlbumType2/doc` redirects to it.
- `Template:Album/preload` gets AlbumType2's preload; the old preload page stays.
- `Category:Units with Albums or Singles` is created.

`variant=legacy` stays in the module. Rolling back is one edit: put
`|variant=legacy` back into `Template:Album`. Removing the legacy code is a later cleanup.

## Mobile sort

`mobile-datatables-helper`'s `track-number-pre` matches `^(\d+)(?:-([a-z]+))?`, so
`14b` sorts as 14. It becomes `^(\d+)-?([a-z]+)?`. The desktop sorter already
handles both forms. Deployed with `sync --gadget` after diffing against live.

## Verification on the live wiki

No local runs. Everything is tested on live pages before production changes:

| Page | Holds |
|---|---|
| `Module:Album/sandbox` | The new module (Scribunto only invokes the Module namespace) |
| `User:Arknomahounorobotto/sandbox/Album` | The merged template, invoking `Module:Album/sandbox` |
| `User:Arknomahounorobotto/sandbox` | One album per case: letter suffix, `albumdescr`, `download2`, `image3`, `unit`, `gallery` with alternates, `notoc` |

### Merge parity check

The existing check compares track tables, which the legacy design does not have,
and both designs read tracks through the same `_collectTracks`. This merge needs a
different question answered: does anything the current render shows go missing?

`dev-utils/wiki-audit/album-merge-parity-cli.ts` renders each of the 513 pages
twice: as it is (`action=parse&page=`, from the parser cache), and with every
`{{Album`/`{{AlbumType2` call pointed at the sandbox template
(`action=parse&text=`). It compares what MediaWiki reports: external links,
files, internal links, categories, and element ids.

- **Fails:** anything in the current render that the sandbox render lacks.
- **Allowed:** a YouTube or niconico link whose video id appears in the sandbox
  render (legacy crossfade links become embeds); the legacy crossfade icons; the
  Singers category dropping off a page whose every album is `collab` or `unit`.
- **Reported, not failed:** anything new in the sandbox render.

Page sources are fetched 50 per request; parses run one at a time, 1.5 s apart.
Only the sandbox side is an uncached parse, halving the load of the old check.

### Progress

A shared `lib/progress.ts` prints, per page:

```
[ 37/513]   7%  4m12s elapsed  ~53m left  ok  Kasuka
```

The estimate is the average time per finished page times the pages left. Both
parity CLIs use it.

## Rollout

1. Save `Module:Album/sandbox`, the sandbox template and the test page. Check the test page.
2. Run the merge parity check on all 513 pages. It must pass.
3. Save `Module:Album`. Additive: legacy pages are unchanged; AlbumType2 pages gain the aliases, covers in `{{Gallery}}` and the new fields.
4. Save `Template:Album`. Album's 338 pages switch design.
5. Redirect `Template:AlbumType2` and its doc; save the doc, preload and category pages.
6. Deploy the mobile sorter fix.

## Out of scope

Removing the legacy code; the 7 remaining `{{Track}}` uses; `imageartist` (one
use, read by neither design).

## Found during verification

- 17 cover values are written `File:X.png` or `[[File:X.png|thumb|left]]`. The
  legacy infobox accepted them; the main design built `[[File:File:X.png]]` and
  showed nothing (Amanda Lee, Momobako, Hydamio, …). Both the main cover and the
  alternates now reduce any of these forms to the bare filename.
- On Akiba Koubou Albums (22 albums) the legacy design runs out of Lua time
  ("The time allocated for running scripts has expired") and the page is in
  Pages with Script Errors. The main design renders it whole. The parity check
  treats losing that category as expected, and gaining it as a failure.

## Picked up again, 2026-12-31

- The user confirmed the merge: AlbumType2's design stays, under the name `Template:Album`.
  The old content goes to `Template:Archive/Album`, with its doc and preload.
- The October check covered articles only. About 35 group pages are categories
  (AHO Project, RootFive, ...), so the check now covers namespaces 0 and 14.
- `Template:AlbumType2/preload` also becomes a redirect.
- The mobile sort needs no change any more: `trackNumber` in `src/gadgets/core/datatables/shared.ts`
  sorts `14b` on every width.
- October result: 12 of 510 articles "lost" something. Most were messy crossfade values that
  are now a player, or values without a video id (`???`, a playlist address), which gave a dead link.
- Result of the full check on 2026-12-31 (558 pages, 3 skipped as indirect, no errors): 5 pages
  are flagged, and none loses anything that works. Their crossfade value has no video id: a
  placeholder (the unit sandbox), a name (MOVE ON Entertainment), a channel address (Nanawo Akari),
  a playlist id (Nuge) and an id with a character missing (Tsukino).
- 23 pages would join Pages with broken file links: their cover was never uploaded. The old design
  hides that; the new one shows a red link to the file, as AlbumType2 always did.
