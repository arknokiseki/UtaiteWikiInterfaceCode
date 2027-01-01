---
name: merge-discography
description: Merges the discography of one artist, spread over year pages, group pages and an "X Albums" page, into one page named <Artist>/Discography on utaite.wiki, without losing a track, cover or link. Use it whenever the user wants to merge, combine, clean up or fill in a discography, or says "do the same for Rib", "let's do Yuikonnu next" or "this discography looks scary", and also for turning edition tabs into single albums.
---

# Merge a discography into one page

The result is one page `<Artist>/Discography` with one `{{Album}}` per album. The old pages become redirects. Good examples on the wiki: `Amatsuki/Discography`, `Hanatan/Discography`, `Gazelle/Discography`.

## 1. Fetch the old pages

```
node dev-utils/discography/cli.ts fetch --artist="Rib" --also="Rib Albums"
```

- `--also` takes pages outside `<Artist>/Discography`, separated by `|`. Leave it out if there are none.
- Everything goes into `.scratch/discography/<Artist>/`: the old pages, `links.json` with the links from other pages to an anchor, and `redirects.json`, which you fill in later.

Read every old page in full. Year pages often have two or three rows of tabs, albums inside comments, or unbalanced braces. Then tell the user how many pages and albums there are and which albums are split into tabs.

If they only asked how big it is, stop here. If they asked for the merge, continue.

## 2. Write merged.wikitext

Save it as `merged.wikitext` in the same folder.

**Order.** Sort the albums from oldest to newest. If the artist released under several names or groups, give each its own section, with the solo albums first. Remove the tabs that switched between the old pages, and keep the tabs that lead back to the artist's article.

**One `{{Album}}` per album.** Never use a tabber with one tab per edition:

- Tracks that all editions share appear once, with their normal number.
- A track that only some editions have gets a short label in `t<N>n`, such as `6-fr`. Write the full name of the shop or edition in `t<N>info`.
- `t<N>group` says which disc the track is on, such as "Bonus CD" or "DVD". Set `groupstyle = badge`. Whole discs, and vocal or instrumental parts, are sections instead, so leave `groupstyle` out there.
- Put all covers into `|gallery={{Gallery|file|caption|…}}`, with the regular edition first, and the regular cover into `|image=`.

| Label | Edition or shop | Label | Edition or shop |
|---|---|---|---|
| `-r` | regular | `-ani` | Animate |
| `-lim` | limited | `-tora` | Toranoana |
| `-fr` | first press | `-twr` | Tower Records |
| `-A`, `-B` | Limited Edition A, B | `-tty` | Tsutaya |
| `-anm` | anime edition | `-gmr` | Gamers |
| `-ep` | EP | `-wg` | WonderGOO |
| `-dvd` | DVD | `-mel` | Melonbooks |
| `-d2` | disc 2 | `-amz` | Amazon |
| `-ins` | instrumental part | `-hmv`, `-vv` | HMV, Village Vanguard |

For a shop that is not in the table, choose a label of two to four letters. Longer ones break in the middle of the word on phones.

**Titles.** Don't romanize the title yourself. Copy a title exactly as the official source writes it. If an editor already added a romanization, keep it unchanged, and if it looks wrong, tell the user instead of correcting it. The same goes for names of people. English labels such as "Instrumental" or "Limited Edition" are fine.

**Old links.** Put `{{Anchor|2016-2020}}` where the albums of an old page start. Do the same for each anchor in `links.json` that has no heading or album of that name. Then fill in `redirects.json`: old page on the left, anchor on the right.

**Settings that are easy to miss:**

- An edition list with more than 15 tracks becomes a sortable table and mixes the editions up. Set `|tablefilter = never`.
- An album under a level-4 heading needs `|headinglevel=5`.
- An album from an "X Albums" page needs `|type=collab` and an `|albumtitle=`, or it drops out of the list of collaboration albums.

## 3. Fill in what is missing

Do this only if the user wants missing albums, tracks or covers filled in. A plain merge doesn't change the content.

- Take tracks, credits, dates and catalog numbers from the artist's official site. If it contradicts the wiki, look for a second source before changing anything. Official sites have typos too.
- Download missing covers from the official site yourself, and ask the user only for the ones you can't reach. Convert them to sRGB, and save WebP copies in a `webp` folder next to the originals. The wiki does not accept JPG files. The user uploads them with Special:BatchUpload.
- Amatsuki's old site, amatsuki.jp, is closed. Use amatsuki-official.com.

## 4. Check that nothing got lost

```
node dev-utils/discography/cli.ts check --artist="Rib"
```

It renders the old pages and the new text on the live wiki without saving, and compares them. It writes `plan.json` once nothing is open.

- **LOST:** a track, image, address or category that the new page does not have. Go through every line. A changed credit or a corrected typo shows up here too, next to its new version under "New or changed tracks".
- **Fewer times than before:** right for tracks that several editions share. Check that nothing else is in that list.
- **LINKS that would lead nowhere:** add the missing `{{Anchor}}`.

Use `--accept-lost` only when you can explain every line under LOST. Name those lines in your report.

## 5. Test and publish

1. Save it on the local wiki: `node dev-sync/publish.ts --plan=.scratch/discography/Rib/plan.json --write`. Look at the page at desktop and phone width. The labels must not break in the middle of a word, and the redirects must lead to the right album.
2. Publish the same plan by following the `publish-live` skill. If somebody edited an old page in the meantime, nothing is saved. Bring their edit into `merged.wikitext`, put the new revision ID into `pages.json`, and run the check again.

If the user asked for the merge and didn't ask to see a draft, publish without asking again. Ask first when you had to leave content out.

## 6. Report

Say how many pages and albums were merged, and which labels you chose. List what looked wrong but was left alone, such as shop links on the wrong edition or missing covers. Don't fix those without asking.

The merge happens only on the wiki, so there is nothing to commit.
