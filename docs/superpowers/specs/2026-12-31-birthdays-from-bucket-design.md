# Birthdays from Bucket: short design

**Date:** 2026-12-31
**Status:** approved 2026-12-31. Round 2, part 1 of `2026-12-31-utaite-infobox-module-design.md`

**Why:** `{{ProcessSingerPage/Birthday}}` searches the text of an article four times for the picture and the birthday. The infobox already knows them.

**What changes**
- `Bucket:Utaite` and `Bucket:Youtaite` get `birthyear`, `birthmonth` and `birthday` (INTEGER).
- `{{Utaite}}` saves them through its module. `{{Youtaite}}` saves its whole row with `{{#invoke:Utaite|saveYoutaite}}`, which also cleans references out of `gender`. The rest of `{{Youtaite}}` stays as it is.
- `{{ProcessSingerPage/Birthday}}` calls `{{#invoke:Utaite|birthday|PAGE}}`, which reads one row.
- The `Birthday/MM/DD` categories still pick the day's utaite and leave out `Deceased Utaite`.

**After it:** `Module:UtaiteParameter` is used only by the group cards (part 3) and `{{ProcessSingerPage}}`, which no page uses. The user wants the module gone once those are sorted out.

**Approaches:** Bucket could also pick the day's utaite. Not chosen: the calendar and the category pages need the categories anyway.

**Freshness:** the main page rebuilds every 30 minutes, so a changed birthday shows within that time.

**Publishing:** 1. both Bucket pages (an administrator has to save them), 2. `Module:Utaite` and `{{Youtaite}}`, 3. wait until all pages have refreshed and compare the rows with the article text, 4. the birthday template. To undo: revert the birthday template.

**Checking:** unit tests; old and new output of the template for every utaite and youtaite with a birthday.
