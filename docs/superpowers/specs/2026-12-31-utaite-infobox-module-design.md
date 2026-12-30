# Utaite infobox as a Lua module: design

**Date:** 2026-12-31
**Status:** approved 2026-12-31
**Covers:** round 1 in full, round 2 as an outline

"My call" marks a choice the user hasn't seen or decided yet.

## 1. Why

`Template:Utaite` repeats the same block for every account field. An article can only have as many accounts per site as somebody copied blocks for, and anything else disappears without a word. On the 608 articles today:

- 13 accounts are in the wikitext but never show (`Twitcasting`, `ythandle`, `Twitter5`, `Threads2`, `NNDuserpag e`...).
- NORISTRY's Twitcast icon links to an account called "main", because the field is filled in twice.
- Robo Frostor's Marshmallow link is broken, because the whole URL was pasted in.
- Four rows in `Bucket:Utaite` have junk in `category`, because `gender` contains a `<ref>`.

## 2. Goals

1. Any number of accounts per site, sorted by the module.
2. One list of sites. Adding a site is one entry.
3. Every existing article keeps working without an edit.
4. Mistakes are visible to the editor instead of silent.
5. The infobox, Google data, SEO, Bucket and categories all use the same cleaned data.

**Not in round 1:** switching `{{Youtaite}}`, a new look, moving hand-made `othersns` icons into the new fields. Folding extra icons and a per-article icon order are parked (アイデア置き場).

**It has failed if** articles need edits to keep working, an account that shows today stops showing, or the box looks different.

## 3. Approaches

| | What | Why or why not |
|---|---|---|
| **A (chosen)** | The module makes the whole infobox, still drawn by PortableInfobox (PI), and also does the categories, SEO, Google data and Bucket | Same look; old and new can be compared; one place for the data |
| B | The module makes only the SNS part | PI can't take a changing number of cells from a module inside it, and the data stays in two places |
| C | The module makes the whole infobox with its own HTML | Styles, folding, phone layout and preview image would all have to be rebuilt |

The user chose A and asked to stay with PI.

## 4. Parts

| Page | Job |
|---|---|
| `Template:Utaite` | One call to `Module:Utaite`, plus documentation |
| `Module:Utaite` | Names, birthday, image, samples, signature, PI markup, SEO, Google data, Bucket, categories |
| `Module:SNS` | Reads account fields, cleans, sorts, warns, draws icons. Doesn't know about utaite, so `{{Youtaite}}` and `{{SNS\|Ado}}` can use it later |
| `Module:SNS/sites` | The site list. Data only |
| `Bucket:Social accounts` | One row per account |

`Module:Utaite` is a redirect to `Module:UtaiteParameter` today and gets overwritten. `Module:SNS` and `Template:SNS` don't exist yet.

**Drawing with PI.** The module builds a table of cleaned values and calls the tag from a child frame:

```lua
frame:newChild{ title = 'Template:Utaite', args = values }
     :extensionTag('infobox', markup, { theme = 'utaite-infobox',
       ['accent-color-source'] = 'uaca', ['accent-color-text-source'] = 'utca' })
```

This was tested in memory on the local wiki: same `pi-*` markup, theme colors, references and links, with `Twitter`, `Twitter0`, `Twitter2` and `Twitter6767` together. Values must go in through `args` and `<data source>`, never pasted into the markup, or a `&` or `<ref>` can break it.

Icons keep coming from the site templates (`{{Twitter}}`, `{{TmBox}}`...), so a template edit still changes the icon everywhere.

## 5. Account fields

### 5.1 How a field name is read

```
name   +  number   +  i or d
x         2           i          →  x2i
```

- **Name:** any name from the site list, in any case. `x`, `X`, `Twitter` and `twitter` are the same.
- **Number:** optional. `0` or a number without leading zeros. No upper limit, gaps are fine.
- **Ending:** optional. `i` or `info` is the note; `d` or `deleted` marks a closed account.

**Notes and deleted marks belong to the field with exactly the same start.** Take the account's field and add `i` or `d`:

```
|x   = example          an account
|xi  = main             the note for x

|x1  = example_staff    another account
|x1i = staff            the note for x1
```

`x` and `x1` are two accounts, not two ways to write the first one. This explanation, with the example, also goes into the template documentation.

**Not accepted**, on purpose: leading zeros (`x002`, `x003`, `aptx04869`), spaces (`Twitter 3`), a number after the ending (`YTHinfo2`), and spelling mistakes. They get a warning and a check category (5.5).

### 5.2 Names

| Site | Short | Other names | Notes |
|---|---|---|---|
| YouTube channel | `ytc` | `YTchannel` | |
| YouTube user | `ytu` | `YTusername` | old notes `YTinfo`, `YT2info` |
| YouTube handle | `yth` | `YThandle` | old notes `YTHinfo`, `YTH2info` are `yth` + `info` already |
| Niconico user | `nnd` | `NNDuserpage` | |
| Bilibili | `bili` | `BBuserspace` | |
| Twitter | `x` | `Twitter` | |
| Instagram | `ig` | `Instagram` | |
| TikTok | `tt` | `Tiktok` | |
| LINE | | `Line` | |
| LINE page | | `LinePage` | |
| LINE QR | `lineqr` | `Lineqrpage` | keeps its `@` |
| Threads | | `Threads` | |
| Weibo | | `Weibo` | |
| Bluesky | `bsky` | `Bluesky` | |
| Ameba (new) | | `ameba` | |
| Pixiv (new) | `pxv` | `pixiv` | |
| Twitcast | | `Twitcast`, `Twitcasting` | no `tc`: ambiguous |
| Twitch | | `Twitch` | |
| CHZZK (new) | | `chzzk` | |
| Spotify | | `Spotify` | |
| SoundCloud | `sc` | `Soundcloud` | |
| Nana | | `Nana` | |
| Apple Music (new) | | `applemusic` | |
| TuneCore (new) | | `tunecore` | |
| Piapro (new) | | `piapro` | |
| Booth | | `Booth` | |
| Marshmallow | | `Marshmallow` | |
| Fanbox (new) | | `fanbox` | |
| lit.link (new) | | `litlink` | |
| Other | | `othersns` | see 5.4 |
| Voiceblog | | `Voiceblog` | closed, `{{Voiceblog}}` |
| TmBox | | `Tmbox` | closed, `{{TmBox}}`; `{{Tmbox}}` is a different template |
| Mylist | | `mylist` | own group |
| Niconico community | | `nicommu` | own group, closed |
| Niconico channel | `nndch` | `NNDchannel` | in the community group |

No name plus `i` or `d` equals another name or an existing field (checked).

### 5.3 Order

The order the user approved on 2026-12-31 stays: videos, social, live, music, shop and questions, other, closed sites. Inside a site: the field without a number, then 0, 1, 2... YouTube shows channels, then users, then handles, as today.

My call for the new sites: Ameba and Pixiv after Bluesky; CHZZK after Twitch; Apple Music, TuneCore and Piapro after Nana; Fanbox after Marshmallow; lit.link first in "other".

If `x` and `Twitter` are both filled in, both show, `Twitter` first. **The same account twice shows once**, with the first note that isn't empty. Upper and lower case count as different only where the site cares (YouTube channel, Spotify, LINE).

### 5.4 Values

- Spaces, a leading `@` and a trailing `/` are removed. LINE QR keeps its `@`.
- A pasted URL of the same site becomes the ID. Any kind of YouTube URL works in any YouTube field.
- In a YouTube field, a value starting with `@` is a handle, as today. In `ytc`, only the first word is the ID; the rest becomes the note if there is none (13 articles rely on this).
- A URL of another site is left out, with a warning, because the icon would link to the wrong place.
- A value that doesn't look like that site's ID still shows, with a warning.
- **`othersns`:** hand-made icons and other wikitext show unchanged. A plain URL gets an icon: if the domain is in the site list, it is treated as that site's account (sorted, saved, warned about); otherwise it is a globe icon with a link.
- **Deleted:** `true`, `yes` and `1` mean deleted; empty, `false`, `no` and `0` mean not. Anything else counts as not deleted, with a warning.
- **Closed sites** have `closed = true` in the site list, and all their links are off.
- **Hover:** account name, then the note: `@example, main`. My call: where the ID is only a code (Niconico numbers, `UC...`, Spotify), the hover shows just the note, or the code if there is no note. Links and formatting in a note become plain text. Deleted accounts keep today's `Deleted: name, note`.

Seven existing templates need a deleted look, added so that other uses don't change: `{{Tiktok}}`, `{{Line}}`, `{{Nicovideo}}`, `{{BBSpace}}`, `{{Twitcast}}`, `{{Spotify}}`, `{{Marshmallow}}`. `{{Twitcast}}` also ignores its note today.

### 5.5 Warnings and check categories

Warnings show only to editors, in the preview (`mw.addWarning`). Readers see nothing. Articles land in a hidden category:

| Category | When |
|---|---|
| `Utaite with unknown fields` | A field the infobox doesn't know, including rejected names, and a note or deleted mark without an account |
| `Utaite with accounts to check` | Same account twice, strange ID, URL of another site, unclear deleted value |
| `Utaite with a field filled in twice` | The same field written twice with a value |

- MediaWiki passes on only the last of two equal fields, so the module has to read the article's own text (`getContent()`) and look at the top-level fields of its `{{Utaite` call. In a preview it must check the text being previewed; prove this first.
- `site` (48 articles) and `cat` (40) do nothing today. They are ignored without a warning. `age` keeps its own category.

## 6. Everything else in the infobox

It moves over with the same labels, order and results: names, image and caption rules, birthday, age and citation, status, years, affiliation, partners, other activities, samples, signature, `uaca` / `utca`. Fields that aren't accounts keep their exact spelling in round 1, because `Module:UtaiteParameter` looks for exactly that in the article text. The exception is the sample fields, which accept any case (Shamuon and Rishe use `YTsample`).

Details that are easy to break:

- **Categories that others read:** `Today's Birthdays` (birthday gadget), `Birthday/MM/DD` (birthday lists), `Male Utaite` and the like, `Inactive Singers`, `Has NND`. `{{Active}}` and `{{Inactive}}` add their own.
- **Months and days** are written both `4` and `04`. Compare them as numbers, in JST.
- **`.blacklist-pPreview`** has to stay around the box; link previews use it.
- **Main namespace only:** categories, SEO and Bucket. Eleven other pages use the template too.
- **`gender`** is cleaned of references before it is used for categories and Bucket.
- **Removed:** the hidden Semantic MediaWiki leftovers, which add three junk links to every article.

**Google data.** `#utaite-schema-data` gets one more attribute with the URLs of all accounts that aren't deleted or closed. `src/mediawiki/Common.ts` uses it, and falls back to today's attributes for pages that are still cached.

## 7. Bucket

`Bucket:Utaite` keeps its fields, with clean values. New `Bucket:Social accounts`, one row per account:

| Field | Type | |
|---|---|---|
| `name` | TEXT | who it belongs to |
| `profile` | TEXT | `utaite`, later also `youtaite` |
| `site` | TEXT | fixed key from the site list |
| `account` | TEXT | the cleaned ID |
| `account_key` | TEXT | for lookups: lower case where the site ignores case |
| `url` | TEXT, no index | empty for closed sites |
| `info` | TEXT, no index | the note as plain text |
| `deleted` | BOOLEAN | |
| `position` | INTEGER | place in the infobox |

Hand-made `othersns` icons aren't saved. A Bucket error must not break the article (see `Module:OriginalSong`).

My call: a small `{{SNS users|bsky}}` lists everyone on a site, and `{{SNS users}}` alone shows totals per site.

## 8. For editors

- **New icon templates, made first:** `{{Litlink}}`, `{{Ameba}}`, `{{TuneCore}}`, `{{Apple Music}}`, `{{Chzzk}}`, `{{Piapro}}`. Their logos are already on the wiki. Fanbox uses `{{Fanbox}}`, Pixiv uses `{{Pixiv/2}}`.
- **Documentation and VisualEditor:** the field list and TemplateData are made from the site list (tested locally), with one field per site and the line "add a number right after the name for more, like `x2`".
- **Preload:** short names, one line per site, the same explanation in a comment.

## 9. Checking

1. **Unit tests** (Jest with fengari, as for Album): field names, cleaning, order, duplicates, warnings.
2. **Old against new on all 608 articles**, on the local wiki, in memory. Compare icons and links in order, all other rows, categories, SEO, Google data and Bucket rows. Only these differences are allowed:
   - the 10 accounts, and the notes and samples, that come back
   - hover texts
   - an account listed twice shows once
   - broken links that are now right
   - categories of articles with a reference in `gender`
   - the check categories, and the Semantic MediaWiki leftovers gone
3. **By eye:** desktop and phone, all five themes, Citizen 4 preview on and off.
4. **Speed:** not slower than now (about 0.19 s on Mafumafu).
5. **Live, before saving:** some real articles rendered with the unpublished template through TemplateSandbox.

## 10. Publishing

Compare each live page with the repo first; stop if live is newer.

1. Icon templates.
2. `Bucket:Social accounts`, then `Module:SNS/sites`, `Module:SNS` and `Module:Utaite`. No article uses them yet.
3. `Common.js`.
4. `Template:Utaite`. This is the switch.
5. Documentation, preload, category pages, `{{SNS users}}`.
6. Wait for the articles to refresh, then check the rows and the check categories.
7. Fix by hand, after the user's OK: LaN, Rika and Tigusakun (hidden accounts), NORISTRY and Chano (field twice), and what else the categories show.

**To undo:** revert `Template:Utaite`. The modules can stay.

The three modules need the same protection as `Template:Utaite`.

## 11. Round 2 (outline)

It gets its own short design.

- **Reverse lookup:** type an account, get the utaite.
- **`{{SNS|Ado}}`:** someone's icons on any page.
- **Bucket instead of article text** (the user's idea): add `birthyear`, `birthmonth` and `birthday` to `Bucket:Utaite`, wait until all articles have refreshed and check the values, and only then switch `ProcessSingerPage/Birthday`. Keep leaving out `Deceased Utaite`. `UtaiteGroupCard` reads group pages, so it needs a bucket for groups.
- After that `Module:UtaiteParameter` and `{{ProcessSingerPage}}` have no users. Ask the user before retiring them.
- **To test first:** in Bucket's code, a page that reads a bucket isn't refreshed when the data changes. Check how long the main page and group cards would stay old.

## 12. Left to the builder

How the modules are split inside, the exact ID patterns, the wording of warnings, and how the comparison is run.
