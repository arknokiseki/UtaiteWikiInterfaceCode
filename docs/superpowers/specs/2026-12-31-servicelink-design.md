# One template for icon and logo links

Date: 2026-12-31. Status: live since 2026-12-31.

## Why

`{{L}}`, `{{Sl}}`, `{{LType2}}` and `{{LL}}` all draw a link to an item on another site, each with its own list of sites and its own look. They become one template and one module. In album cards the link is always a logo.

`{{Ll}}` (small second l) is something else: a link to a mediawiki.org help page. It stays as it is.

## Where things stand (live, 2026-12-31)

| Template | Look | Reader pages | Links |
|---|---|---|---|
| `L` | 12px icon | 27 | 160, all in album cards |
| `Sl` | 12px icon | 283 | 2,451; about 135 on 9 pages are outside album cards |
| `LType2` | 120px logo, `Module:ServiceLink` | 194 | 2,996, nearly all in album cards |
| `LL` | icon and name, through `Template:External` | 2 | 2 |

## Decisions

Decided by the user:

- Links in album cards are always logos.
- The old template names stay as redirects.
- `LL` is merged too, and the different kinds of site must be easy to tell apart.
- The module covers any icon or logo link, not only shops.
- **Names:** `Module:ServiceLink` stays where it is, with the sites in `Module:ServiceLink/sites` (like `Module:SNS/sites`). The template is `Template:ServiceLink`.

Proposed, and approved with the design:

- **Default look:** logo.
- **Parameter for the look:** `style`.

## Parameters

| Parameter | Meaning |
|---|---|
| `1` | Site code. Capitals don't matter. |
| `2` | Item id, or a full address, which is used as it is |
| `3` | Note. For `booth`: the store. For `00`: the name to show. |
| `4` | Note for `booth` and `00`; a second note for the others |
| `style` | `logo` (default), `icon` or `text` |

| Style | Shows | Note |
|---|---|---|
| `logo` | 120px logo | In the tooltip |
| `icon` | 12px icon | In the tooltip |
| `text` | Icon and name, the old `LL` look | Small, after the name |

## Telling the sites apart

- Every site in `Module:ServiceLink/sites` has a `kind`: `shop`, `music` or `video`. The documentation draws one table per kind from that list, so the two can't drift apart.
- One code means one site. `yt` is the same address in all the old templates. `sp` (from `LL`) is another name for `spotify-track`, and `youtube` for `yt`.
- From `LL` come `nn`, `bb`, `pp`, `sc`, `tm` and `00` (any address). `external`, `other`, `other shop` and `other shops`, which editors already use, mean the same as `00`. Without a name it shows the domain.
- The kind doesn't change the look. `style` alone does, so the same call looks the same everywhere.
- `Module:SNS` is for a person's accounts, `Module:ServiceLink` for one item: a product, an album, a video. The documentation of each says so.

## When something is missing

| Case | Today | After |
|---|---|---|
| Unknown site with an address | `L`/`Sl`: globe. `LType2`: nothing | Globe and name, linked |
| Address with `=` in it (20 links) | The address is lost | Put together again |
| Other text with `=` in it (8 links) | The id or note is lost | Shown without it, and the tracking category |
| `booth` without a store | A made-up store address | The general Booth address of the item |
| `booth` with a store but no id (Yuuki Aoi) | A broken link | The front page of the store |
| Unknown site with only an id | A broken link, or nothing | Globe and name, no link, and a tracking category |
| Known site in other capitals (`Spotify`) | Globe, or nothing | Works like the known site |
| No id (`{{LType2\|itunes\|}}`) | A link to nowhere | Nothing |
| No logo file | A red file link or a wrong image | Icon and name |
| No icon file | A red file link | Globe |

Where addresses differ (Spotify, Sixfonia, THREE!), the one `LType2` uses today wins.

`Sl` pushes some shops to the right through unclosed tags. That goes away.

## Approaches

1. **Old names as redirects (chosen).** At most 11 pages need an edit. Page source keeps old and new names side by side.
2. **Rewrite every call.** 489 pages edited, with nothing to see for readers. Can still be done later.
3. **Detect the album card by itself.** Dropped: a link can't see which template it sits in.

For telling videos from shops, a default look per kind was dropped: `yt` is both an album link and a video link, so one default would always be wrong for one of them.

## Edits to pages

- `|style=icon` on the links outside album cards: 9 pages.
- `|style=text` on the `LL` links: `Category:Hexenring`, `Amatsuki/Songs/Original/Heartful Edge`, and the examples in `SongBox/doc` and `Archive/SongPage/Preload`.
- Preloads and `Album/doc` show the new name.

The old templates ignore `style`, so these edits go out first and change nothing.

## Order

1. Build and test on the local wiki.
2. Publish `Module:ServiceLink/sites`, then `Module:ServiceLink`, `Template:ServiceLink` and the documentation. `LType2` already runs on this module, so its links get the new code at this step.
3. Add `style` to the pages above.
4. Turn the four old templates into redirects. About 300 pages of album cards change from icons to logos here.
5. Check. `Template:External` was deleted later the same day, with `Module:Views` and `{{SongBox}}`, the last pages that needed it.

## Checks

- Unit tests for every row of the tables above, next to `dev-utils/lua-test/sns.test.ts`.
- Every link on the live pages goes through the old and the new code. The address must be the same, apart from the cases listed above.
- By eye, on desktop and phone, in light and dark: an album card that had icons, one that had logos, one page of each that mixes them, `Hanatan/Songs`, and the two `LL` pages.

## Not included

- `{{yt}}`, `{{nnd}}` and `{{bb}}`, the icons in song lists (about 1,900 pages). They could use the module later.
- New logo or icon files.
- Repairing dead shop links.

## Result

- 4,952 different links were compared before publishing. No working address was lost; about 100 broken or hidden ones work again.
- Pages edited: the 11 above, and `Dasoku/Discography`, where missing braces would have sent two links to the wrong shop.
- The older `toranoana2`, `7net2`, `gamers2` and `awa-track` use the pictures of the same shop.
- Also accepted: `www.` addresses, addresses in square brackets, and ids with `?name=value`.
- `lagoa.jp` (THREE!) answers "410 Gone". Its links are kept, as `LType2` had them.
