# Utaodo Collection: design

**Date:** 2026-12-31
**Status:** approved 2026-12-31

"My call" marks a choice the user hasn't decided. Everything else was asked for or follows from what exists.

## Why

Utaodo Collection (歌踊コレ) is a posting event on Nico Nico, held in spring and autumn. Until Spring 2025 it was
called Utattemita Collection (歌コレ, "Utacolle"). The wiki has wanted pages for it since 2024, but today:

- Only one ranking can be read: the top 100 of Fall 2024, in English. The other data pages have no table, because
  the gadget that drew them is switched off.
- Four of the seven seasons on the overview are red links, and Spring 2025 is still announced as coming.
- Results in articles are typed by hand. `Yuuki Aoi` says "He achieved rank 2 in the Utattemita Collection Autumn
  2024 TOP100 ranking". Other utaite with results have nothing.

Romanizing is what held the work back: there are 1,393 names, and most belong to people without an article.

**Goals**

- All ten seasons, Spring 2022 to Autumn 2026, complete and easy to search.
- A name links to its article without anybody typing the link.
- An article can show its own results, always up to date.
- A new season is one import, not a writing project.

**It has failed if** a season waits for romanizing again, if a name links to the wrong person, or if pages fill up
with red links.

**Not part of it**

- The odottemita rankings. The joint category (歌踊コラボ) is in, as it was in the earlier tool.
- The rules of each season: the page links to the official ones.
- View counts and thumbnails.
- An editor for rankings. See "Later".

## Approaches

| | What | Trade-off |
|---|---|---|
| **Chosen by the user** | Imported data, read-only tables, links by Nico Nico account | Needs one lookup per video; corrections go through the data |
| | Adapt the song list editor for rankings | Anyone can fix a row, but it is the most work, for data that hardly changes after the event. The editor has no rank or uploader, and sorts by date when saving |
| | Highlights only, with a link to the official site | Quick, but lower places are lost, and articles could only show top results |

## Pages

| Page | What it is |
|---|---|
| `Utaodo Collection` | Overview: what the event is, its two names, a table of seasons with the winners |
| `Utaodo Collection/2026/Autumn` | One page per season, ten in all |
| `Utaodo Collection/2026/Autumn/data.json` | The data of that season |

- `Festival/Utattemita Collection` and its season pages become redirects. So do `Utacolle` and `Utattemita Collection`.
- My call: "Autumn", as on the official site. The old pages say "Fall".
- My call: seasons up to Spring 2025 keep the name Utattemita Collection in their title, as it was the name then.
- `Festival` stays as it is for the planned Utaite Koshien. Only its link changes.

### A season page

```
Utaodo Collection Autumn 2026
24–28 September 2026 · Official site                 ‹ Spring 2026

Winners
Top 100   神谷玲      一騎当千 …
Rookie    そらのうみ   からっぽへ …
Maiki P   あられ      キングスレイヤー …

[Top 100] [Rookie] [Group] [Maiki P] [Utsu-P] [Collab] [Awards]
Search …
 No.  Singer          Video
  1   神谷玲           【下剋上】一騎当千 …
  2   Glutamine       【そんなふいんきで歌ってみた】ゴーストルール …
      ぐるたみん
```

- **Singer:** with an article, its name as a link and the Japanese name small below. Without one, the name as plain
  text. Never a red link.
- **Video:** the Japanese title, linked to Nico Nico. A romanized title shows below it if there is one.
- **Search and pages** come from the existing `Datatables` gadget, which also makes cards on phones. Without
  JavaScript the tables are complete.
- **Awards** is a tab only in seasons that have them (from Spring 2025). An award without a video shows the song only.
- **The user's decision: all rankings of a season on one page, in tabs**, to keep the number of pages low. A season has
  about 390 rows. If the page is slow on the local wiki, it is made faster first: lighter rows, and a table that is
  only set up when its tab is opened. A page per ranking is the last resort, and the user is told before that.

### The overview

The seasons, their dates and links are a short list in `Module:Utaodo Collection/seasons`, written by the import. The
winners are the rows with rank 1 in Bucket. So the overview never loads the data of all ten seasons.

### Results in an article

`{{Utaodo Collection results}}` shows the results of the utaite whose article it is on:

```
Utaodo Collection
Autumn 2024   Top 100   #2    アンノウン・マザーグース
Autumn 2025   Top 100   #1    熱異常
```

- Newest season first. More than 8 results fold behind "Show all" (my call).
- It shows nothing if there are no results, with a note in the preview.
- `{{Utaodo Collection results|Tsukimi}}` shows those of somebody else.
- My call: an editor adds it to an article. It is not in the infobox, which every article loads. A list on the
  documentation page of the template names the articles that have results but not the template.
- My call: I add it to at most five articles at first, and the user sees those before the others.

## Data

One JSON page per season, about 90 KB:

```json
{
  "season": "2026-autumn",
  "name": "Utaodo Collection",
  "start": "2026-09-24", "end": "2026-09-28",
  "url": "https://utaodo-collection.jp/2026-autumn/",
  "rankings": [
    { "id": "top100", "label": "Top 100", "rows": [
      { "rank": 2, "video": "sm46848561", "uploader": "ぐるたみん", "user": "5390149", "title": "…" }
    ] }
  ],
  "awards": [
    { "award": "NRC賞", "tier": "優秀賞", "video": "", "uploader": "…", "title": "…" }
  ]
}
```

(The values only show the shape.) Optional in a row:

- `uploader_romaji` and `title_romaji`: shown when filled in, never required.
- `article`: a page name, for somebody whose account isn't known here. It wins over the account.

### How a name finds its article

1. `article`, if the row has it.
2. Otherwise `user` is looked up in `Bucket:Social accounts` (site `niconico`), which the infobox fills already.
3. Otherwise plain text. **A name alone never makes a link:** in a test, two people had the name of somebody else's
   article (ゆーき, key).

Tested: 10 of 10 known utaite matched the right article. In a random sample, 106 of 108 videos still gave an
account, and none of those had an article. So most rows are plain names, and that is expected.

If two articles have the same account, the row doesn't link, and the season page gets a tracking category (my call).

A page checks the accounts again after an hour at most, as `Module:SNS` does it. So a new article is linked by itself.

### `Bucket:Utaodo results`

The season page saves a row per place: `season`, `ranking`, `rank`, `video`, `title`, `uploader`, `user`, `article`.
Awards are saved too, with `award` and `tier` in place of a rank. The results template asks for the rows with the
accounts of its article, and for those with `article` set to it. Bucket ignores upper and lower case, so rows are
matched by exact name in Lua (LAN and LaN).

Only the uploader gets a result. Singers who take part in a group video are only named in its title.

## Importing

A script in this repository, `dev-utils/utaodo/`. The earlier tool is only read, never changed.

| Seasons | Source |
|---|---|
| Spring 2022 to Spring 2026 | The CSV files of the earlier tool |
| Rookie, Group and Producer of Autumn 2024 | The live `data.json` pages: the tool only has the Top 100 |
| Autumn 2026 | The official site. Its pages are built differently this season, so it needs a new reader. Tested: all 388 entries in 6 rankings can be read, each with its rank |
| Awards | The CSV files for Spring and Autumn 2025. The two 2026 seasons are collected by hand into the same format, with a source per award: about ten awards, and nearly every page has its own layout |
| Dates, official link and producer names | Typed once per season into a small file of the import, each with its source. A date without a source stays out, and the page then shows only the season |

- **Up to 2024, the column `uploader_rom` holds the Japanese name.** It goes to `uploader`, not to the romanized field.
- The 81 romanized names of the live Autumn 2024 Top 100 are kept as `uploader_romaji`, its English titles as
  `title_romaji`. Links typed there are not trusted as `article`.
- The guest producer categories get their proper names as labels ("Hiiragi Magnetite", not `hiiragimagnetite`).
- **Account lookup:** once per video, about 3,200, one per second at most (about an hour), with every answer kept on disk so that a
  stopped run continues. A deleted video stays without an account. About 2% are.
- **The import stops** if a ranking has a gap or a rank twice, a video twice, an empty name, or another number of rows
  than expected. It says which one.
- A second import keeps `article`, `uploader_romaji` and `title_romaji` from the wiki, matched by video.
- A dry run is the default. It shows the difference to the wiki.
- My call: TypeScript, like the other tools here, so that its tests run with the rest.
- An award whose winners aren't announced is left out.

## Parts

| Part | What it does |
|---|---|
| `Module:Utaodo Collection/seasons` | The list of seasons |
| `Module:Utaodo Collection` | Season page, overview table, results of an article, saving rows |
| `{{Utaodo Collection season}}`, `{{Utaodo Collection seasons}}`, `{{Utaodo Collection results}}` | Call the module |
| `Bucket:Utaodo results` | See above |
| `dev-utils/utaodo/` | Import |
| `dev-sync/deploy-utaodo.ts` | Publishes, like the other deploy scripts |

The switched-off gadget `utacolle` moves to `archive/unused-gadgets`. It only knows the old data pages.

## Safety

Names and titles come from strangers on Nico Nico. The module shows them as plain text with `mw.text.nowiki`, and
accepts a video only as `sm`, `so` or `nm` and digits, and an account only as digits. Tests cover titles with
`[[`, `{{`, `|`, `<script>` and a leading `=`.

## Checking

- Unit tests for the module and for the import, with small saved samples of each source.
- After the import: every ranking of all ten seasons has the expected number of rows, and the first and last three of
  each are compared with the source.
- Every link made by the account lookup is listed. The user looks through that list once, before anything goes live.
- On the local wiki: overview, the biggest season and an article with results, on desktop and phone, in all five
  themes, with the Citizen 4 preview on and off. The time to build the biggest season is measured.
- **The user sees the pages on the local wiki before anything goes live.**

## Publishing

1. Bucket (an administrator saves it), module, templates.
2. Data pages, then season pages, then the overview.
3. Redirects.
4. The results template in the first articles. The hand-typed line in `Yuuki Aoi` stays until the user says otherwise.
5. `Utaodo Collection` in the Events column of `MediaWiki:Sidebar`, last.

To undo: take the menu link out and turn the redirects back. Nothing old is deleted. The old `data.json` pages,
`{{FUCE}}`, `{{UtaColle/Table}}` and `{{UtaColle/Row}}` are unused afterwards; removing them is a separate question.

## Later

- An editor for the romanized titles and `article`, built from the drafts, merging and review of the song list editor.
  Worth it only if other editors want to help.
- The songs written for the winners of the producer categories, as original song pages.
- A list of singers who are often ranked and have no article.

## Changed while building (2026-12-31)

- **Winner and first place are two things.** In the categories of guest producers the producer chooses the winner. They
  can have any place (Ine, Spring 2024: 38th) or none (kemu, Spring 2024). The official winners are in `winners.csv`, each
  with its source. In Bucket and in articles they are marked "Winner".
- **Titles of 2022 to 2024 come from the official pages**, which are all still online (`rankings-2022-2024.csv`). The old
  files had lost everything in 「」 and other parts, in about half of the titles. All 2,040 video IDs are the same in both.
- **Dates are the days for uploading covers.** Autumn 2026 is 25–28 September; the whole event with the dance rankings
  began on the 24th. Autumn 2024 was postponed to 22–25 November.
- **No section headings on a season page:** phones fold every section, and the page looked empty.
- **Awards announced without a video** get the ranked video of that season if singer and song both match and only one does.
- **Fields in Bucket** are called `place`, `singer` and `account`, not `rank`, `uploader` and `user`.
- **A typed `article`** may be a redirect or start with a small letter. If the page doesn't exist, the name stays text.
- **A later import** stops if the wiki has rows that it doesn't know (`--remove` takes them out), keeps the accounts of
  videos deleted since, and never overwrites an edit made in the meantime.
- **After publishing data,** `deploy-utaodo.ts --step=refresh` rebuilds the pages.
- **The data is in the Module namespace,** `Module:Utaodo Collection/2026/Autumn/data.json`. The live wiki refused JSON pages
  among the articles to the bot, although it has the right. In this namespace they are JSON by themselves.
