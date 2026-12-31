# Utaodo Collection: names, prize songs, singers without an article

**Date:** 2026-12-31
**Status:** approved in conversation 2026-12-31. Follows `2026-12-31-utaodo-collection-design.md`

"My call" marks what the user hasn't seen.

## 1. Names

Romanized names and titles are optional. Today the only way to add one is to edit the data of a season by hand, row by row.

- **A name belongs to an account, not to a name.** Three names in the rankings are used by two accounts each, and 93
  accounts changed their name between seasons. So a name typed once shows in every place of that account.
- 170 singers without an article have five or more places, together 1,328 of 3,556.
- Everything is in one page, `Module:Utaodo Collection/names.json`. The import never touches it:

```json
{ "singers": { "91400165": { "name": "…", "article": "…" } }, "videos": { "sm9": { "title": "…", "name": "…", "article": "…" } } }
```

- `videos.*.name` and `.article` are only for the 148 places without an account (the video is gone).
- What is typed here wins over the data of the season. An article that doesn't exist is ignored, as before.

**The editor.** Signed-in people who may edit the names page get a button "Edit names" above the tabs. It puts a pencil
on each row. The pencil opens a small dialog:

```
あられ · 21 places
Romanized name  [ Arare ]           → all 21 places
Article         [       ]           → all 21 places
This title      [ Unhappy Refrain ] → this video
                      [Cancel] [Add change]
```

- A singer who links by their account shows the article and no field for it (my call): the infobox decides that.
- One edit for everything (changed afterwards, at the user's request): the dialog only collects changes. A bar at the
  bottom lists them, warns that they are not on the wiki yet, and "Save 5 changes" saves all of them in one edit. They
  are kept in the browser (localStorage, by user name), so they follow to other seasons and survive a reload. Leaving
  the page with unsaved changes asks first.
- Saving reads the page again, changes only these keys and refuses to overwrite: if somebody changed the same key in the
  meantime, nothing is saved; the list shows their value, and saving again uses yours.
- The rows on the page change at once. Other seasons follow by themselves.
- Readers download nothing: `OnDemand` loads the gadget `UtaodoNames` for signed-in people on these pages only.

## 2. Prize songs

A line under the winners of a producer category: "Prize song" and the song, linked to its video. The official site lists
14, kept in `prizes.csv`. If an original song page has that video, the line links to the page instead (my call: found by
the video in `Bucket:Original songs`, so nobody has to add the link).

## 3. Singers without an article

`{{Utaodo Collection wanted}}` lists singers in five or more seasons whose account no article has: name, seasons, places,
best place, wins. It goes on `Utaite Wiki:Current Projects`, folded. Places without an account can't be counted.

## Approaches for the editor

| | What | Why or why not |
|---|---|---|
| **Chosen** | One page of names by account, a pencil per row | A name is typed once; the import can't lose it |
| | Edit mode of the song list editor | Built for whole lists of songs; every row would need its own name |
| | Edit the JSON by hand | Works today, but nobody would do it |

## Checking

Tests for the module and the saving (nothing else changes, conflicts, hostile text). On the local wiki: as a signed-in
ordinary user, signed out, on a phone, in all themes, by keyboard. The user tries the editor there before it goes live.
