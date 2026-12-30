# Group gallery from Bucket

Approved 2026-12-31 (mockup with both looks; the user asked for both, with a switch).

## Why

The gallery on `Utaite Wiki:Utaite Groups` and `Category:Utaite Groups` read the text of 41 articles.
It couldn't be searched or filtered, didn't show whether a group is active, broke for groups on a
category page (Kihenzu), and would have stopped at 99 groups (limit of expensive functions).

## What it does

- `{{UtaiteUnit}}` saves a row in `Bucket:Utaite groups`; its box stays the same.
- `{{UtaiteUnitMember}}` saves a row per member in `Bucket:Group members`.
- `{{UtaiteGroupGallery}}` shows the groups in `Category:Utaite Groups` with one query per bucket.
  The category still decides who is in it. `{{UtaiteGroupCard|page}}` shows one card of the same kind.
- A card: whole picture on a blurred copy of itself, status, name, Japanese name, years, agency, and
  up to 8 members, then "+25" with a link to the group. Terminated members are left out, graduated and
  inactive ones are paler.
- Members show as faces with a ring in their color, or as names with a dot in it. Both are the same
  markup; a class on the gallery switches.
- The gadget `GroupGallery` (loaded by `OnDemand`) adds the search (group, Japanese name, member,
  agency), the filters by status and the faces/names switch, remembered per browser. Without
  JavaScript the gallery is complete, with faces.
- The pages rebuild after an hour at most, as `Module:SNS` does it.

## Approaches

1. **Chosen:** one query per bucket, all cards in Lua. No limit, and room for search and filters.
2. Keep DynamicPageList and one template per card, only with other data: less work, the limit stays.
3. Repair the reading of article text, no Bucket: smallest, breaks again with the next odd page.

## Not part of it

- The look of `{{UtaiteUnit}}`.
- `Description` and `Image2`: no group used them.
- Removing `Module:UtaiteUnit` and `{{ProcessSingerPage}}`: ask first. `Module:UtaiteParameter` goes
  when nothing uses it.

## Duets and collaborations

Added at the user's request on the same day: `{{UtaiteGroupGallery|Duet Units}}` and
`{{UtaiteGroupGallery|Collaborative Groups}}` on their two pages and categories. DynamicPageList hands the
module the pages of the category, so that pages without `{{UtaiteUnit}}` get a card too, with the picture,
years and status found in their text. Only a few have member cards, so most cards have no members.

## My calls

- Order: A to Z whatever the namespace. Kihenzu is at K.
- "No members found" isn't shown any more; the line is left out.
- Bucket ignores upper and lower case, so rows are matched by exact page name (LAN and LaN).

## Order of publishing

Buckets (an admin saves them), modules and templates that save rows, wait until all group pages have
refreshed, then the gallery and the gadget.
