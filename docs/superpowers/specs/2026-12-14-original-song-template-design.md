# Original song template — design

Date: 2026-12-14
Status: approved in conversation, pending written-spec review

## Goal

A new template, `{{OriginalSong}}`, for utaite original-song pages such as
`SIXFONIA/Songs/廻 (Meguri)`. It is a new template, not a rewrite of
`{{Utattemita}}` (Famous Utattemita covers, 102 pages), which stays as it is.

It must stay visually appealing even with every field filled: titles, singers,
credits, release info, streaming links and view counts.

### Why not `{{Utattemita}}`

Its flaws, which the new template must not repeat: fixed-width layout tables (no
mobile layout), obsolete `<font size>` tags, hard-coded light colors (`#c3e6f9`,
a forced `#000`) that break dark mode, a required image (`[[File:{{{Image}}}]]`
breaks without one), producers inside a scrollbox, and a stray second table used
as a divider.

## Decisions

| Question | Decision |
|---|---|
| Form | A hero header at the top of the page, not an infobox |
| Media | EmbedVideo player when `videoid` is given, otherwise the cover image |
| Fields | Titles, singers, credits, release info, streaming links, view counts |
| Singers | From the color-coded-lyrics group data (icons, colors, aliases) |
| Page heading | Hide the subpage path with DISPLAYTITLE |
| Build | Lua module + TemplateStyles, reusing `Module:ColorCodedLyrics` |
| Data | Save each song to Bucket |
| Docs | Doc page with TemplateData |

## Layout

Three tiers, most important first; small labels above values rather than a
label/value table, so the eye lands on the values.

1. **Top:** a thin bar blending the singers' colors (the same blend as the
   lyrics), then the title, large, with one quiet line under it:
   romanization · English title · "Original song by GROUP".
2. **Middle:** two columns. Left: the media (16:9 EmbedVideo player, or the cover
   image). Right: **Singers** — each member's round photo and name in their color,
   as in the lyrics legend — then the **credits** in a two-column grid.
3. **Bottom strip:** three short columns — **Released** (date, "on *Album*"),
   **Listen** (icon links), **Views** (per platform, with an "as of" date).

Color appears only in the top bar and the singers; everything else is neutral,
so the header works in Light and Dark (including Automatic). On a phone every
tier stacks into one column. Any field left empty is not rendered, and a tier
with nothing in it disappears.

### Credits

- Fixed order: lyrics, music, arrangement, mix, mastering, illustration, video,
  then extras.
- Roles whose values are identical (whole-value comparison after trimming) merge
  into one cell with a joined label, e.g. "Music · Arrangement". One person
  doing everything gives a single "Lyrics · Music · Arrangement" cell.
- Different people get separate cells. Several people in one role are written
  as the editor writes them (`Person B, Person C`).
- Extra roles: `creditNlabel` / `creditN` pairs, N = 1, 2, …, rendered after the
  standard roles, in N order. A pair without a label or without a value is
  skipped.

## Parameters

Everything is optional; empty fields don't render.

| Parameter | Meaning | Default |
|---|---|---|
| `title` | Original title | Page name (last segment) before ` (…)` |
| `romaji` | Romanization | The text in the trailing parentheses of the page name |
| `english` | English title | — |
| `englishofficial` | `yes` labels the English title "Official English" | no |
| `group` | Group, as in `Module:ColorCodedLyrics/data/<GROUP>` | Root page name |
| `singers` | Member keys or aliases, comma-separated | The whole group |
| `guests` | Featured artists outside the group, free text | — |
| *member key or alias* | Per-song photo, e.g. `lan=File.png` | Group default |
| `videoid` | YouTube video ID, embedded with EmbedVideo | — |
| `image` | Cover image, shown when there is no `videoid` | — |
| `lyrics`, `music`, `arrangement`, `mix`, `mastering`, `illustration`, `video` | Credits | — |
| `creditNlabel`, `creditN` | Extra credit roles | — |
| `date` | Release date, `YYYY-MM-DD` (also `YYYY-MM`, `YYYY`) | — |
| `album` | Page the song was released on | — |
| `youtube` | YouTube video ID | `videoid` |
| `niconico` | Niconico ID (`sm…`) | — |
| `bilibili` | Bilibili ID (`BV…`) | — |
| `spotify` | Spotify track ID | — |
| `applemusic` | Apple Music URL | — |
| `views_youtube`, `views_niconico`, `views_bilibili` | View counts, plain numbers | — |
| `viewsdate` | When the counts were taken, `YYYY-MM` or `YYYY-MM-DD` | — |
| `displaytitle` | `no` keeps the page's own heading | yes |

Formatting: a full date shows as "February 21, 2026" (`YYYY-MM` as "February
2026"); view counts as "5,000,000+"; `viewsdate` as "as of December 2026".

## Architecture

```
Template:OriginalSong            {{#invoke:OriginalSong|main}}
Module:OriginalSong              parse args, build the header, SEO, Bucket, categories
Template:OriginalSong/styles.css layout and theming (TemplateStyles)
Module:ColorCodedLyrics          gains exported helpers (below), behavior unchanged
Bucket:Original songs            schema
Template:OriginalSong/doc        usage, examples, TemplateData
```

`Module:ColorCodedLyrics` exports, for reuse:

- `loadGroup(name)` → group data or nil
- `groupName(args)` → `args.group` / `args[1]` or the root page name
- `iconFor(member, args)` → per-page photo override or the default
- `addMember(parent, data, member, args, withName)` → the member chip
- `styles(frame, data)` → the group sheet + shared lyrics sheet

The header's singer chips therefore come from the same data, sheet variables and
photo overrides as the legend and the tooltip. The header loads the group sheet
(for the member color variables) and its own sheet.

`Module:OriginalSong` is split into pure functions the tests can call directly:
`_titlesFromPage`, `_mergeCredits`, `_formatDate`, `_formatViews`,
`_selectSingers`, and `_render` (args → HTML) — `main` only wires frame, SEO,
Bucket and categories around them.

## Behavior

- **DISPLAYTITLE:** on a subpage, the module sets
  `{{DISPLAYTITLE:<span style="display:none">SIXFONIA/Songs/</span>廻 (Meguri)}}`
  so the heading reads "廻 (Meguri)" while the real title, links and search are
  unchanged (the displayed text still matches the real title, as
  `$wgRestrictDisplayTitle` requires). Off with `displaytitle=no`; not set on
  root pages. The first implementation step checks with a parse that this wiki
  keeps the hidden span; if it strips it, the fallback is to show the path in a
  small muted span (`<span class="os-path">SIXFONIA/Songs/</span>`) instead of
  hiding it.
- **Media:** `videoid` → EmbedVideo through its parser function
  (`frame:callParserFunction('#ev', …)`), 16:9 and responsive. Otherwise
  `image` as a file, fitted whole into the same 16:9 box on a neutral
  background (covers are usually square; cropping would cut a third of them). Neither → the media column is
  dropped and singers/credits take the full width.
- **SEO:** `#seo` with title "<title> (<romaji>) — <GROUP> original song — Utaite
  Wiki", a description from singers, music credit and date, `image`, type
  `music.song` — the same parser function the other templates use.
- **Categories (main namespace only):** `Original songs` and
  `<GROUP> original songs`; the implementation uses the wiki's existing category
  names if they already exist.
- **Bucket:** one row per page in `Bucket:Original songs`:

  | Field | Type |
  |---|---|
  | `title`, `romaji`, `english` | TEXT |
  | `group`, `album` | PAGE |
  | `singers` (member keys), `lyricists`, `composers`, `arrangers` | TEXT, repeated |
  | `date` (ISO as given) | TEXT |
  | `year` | INTEGER |
  | `videoid`, `youtube`, `niconico` | TEXT |
  | `views_youtube`, `views_niconico` | INTEGER |

  If the bot may not create the `Bucket:` page, the user creates it from the
  schema in the repo.

## Errors

The header always renders; problems go to tracking categories, never to an error
box on a reader's page:

- Group without data → the group name as text, no chips;
  `Original songs with unknown group`.
- Singer key not in the group → shown as text; `Original songs with unknown singers`.
- Unreadable `date` or `viewsdate` → shown exactly as typed;
  `Original songs with unreadable dates`.
- Non-numeric view count → shown as typed, not formatted, not saved to Bucket.

## Constraints

- Parsoid-safe: no Variables (`#var`, `VariablesLua`), no unbalanced output; the
  template returns one complete block.
- TemplateStyles only (validated with the `sanitized-css` parse oracle); no new
  gadget code.
- Comments stay in the repo sources; the wiki gets what the repo holds
  (`wiki/modules/`, `wiki/templates/`).

## Testing

- Lua unit tests through `dev-utils/lua-test/lua-harness.ts`: title defaults,
  credit merging (same people, different people, all one person, extras), date
  and view formatting, singer selection (subset, alias, unknown key, missing
  group).
- Parse checks on the wiki before switching anything live: full example, minimal
  example (titles only), missing group, odd input.
- `sanitized-css` oracle for the stylesheet.
- Browser check of the rendered page in Light, Dark and phone width before it is
  published, with screenshots to the user first.

## Out of scope

- Changing `{{Utattemita}}` or its 102 pages.
- Lists or discographies built from the Bucket data (the data is saved now so
  they can come later).
- Fetching view counts automatically.
