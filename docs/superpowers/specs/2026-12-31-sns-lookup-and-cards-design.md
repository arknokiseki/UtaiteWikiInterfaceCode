# Account lookup and icons outside the infobox: design

**Date:** 2026-12-31
**Status:** approved 2026-12-31, with the 8 sites below. Round 2, part 2 of `2026-12-31-utaite-infobox-module-design.md`

"My call" marks a choice the user hasn't seen or decided yet.

## Why

`Bucket:Social accounts` has 4,537 accounts of all 608 utaite, and only the lists of `{{SNS users}}` use them. Two things are missing: finding an utaite by an account, and showing someone's accounts outside their article. Group member cards (41 pages, 283 members) show no accounts at all today.

**It has failed if** somebody has to type an account a second time, or a group page breaks or gets slow.

## 1. Finding an utaite by account

A page `Utaite Wiki:Find an account` with one search box.

- Type a name, an `@name` or paste an address. `Module:SNS` cleans it like the infobox does, so the same links work.
- An address searches its own site. A plain name searches all sites.
- The result shows each utaite with a link, the site, the account and its note. Deleted accounts are found too, and marked.
- Two utaite with the same account: both show.
- Nothing found: it says so. A link to a video or a post: it says that this isn't an account.
- Below the box: **accounts that two articles share** (18 today). Some are real collab accounts, some are mistakes.
- The box is a small gadget that loads only on a page that has it. Without JavaScript, `{{SNS find|noristry2525}}` gives the same result.

## 2. `{{SNS}}`

```
{{SNS|Ado}}          all open accounts
{{SNS|Ado|x|yth}}    only these sites (any YouTube name means all of YouTube)
```

- It leaves out deleted accounts, closed sites, mylists and Niconico channels.
- Icons, order and hover texts are the same as in the infobox.
- A redirect works (`aoru` finds `Aoru`). An unknown name shows nothing, with a warning in the preview.
- Pages with it rebuild at most an hour after a change. Otherwise Bucket would not tell them that something changed.

## 3. Icons on group member cards

The user's decision: automatically, on every group page.

```
┌──────────────────┐
│     picture      │
│  Name            │
│  Oshi mark: 🍓   │
│  ACTIVE          │
│  ▶ 𝕏 ◎ ♪ ▣       │   new
└──────────────────┘
```

- `Module:UtaiteUnitMember` adds the icons under the status, in all three kinds of card.
- The user's decision: **at most 8 icons, one per site**: YouTube, Niconico, Bilibili, Twitter, Instagram, TikTok, LINE and Twitcast. Only the first account counts, also where a site has several kinds of account (YouTube channel, user and handle; the three LINE links). The order is the one of the infobox.
- 187 of the 283 names have an article under exactly that name. Redirects add some more. Everybody else gets no icons and no empty space.
- My call: members with the status "terminated" get no icons. Their name isn't linked either.
- `|sns=no` turns it off for one group.

## Approaches

| | What | Why or why not |
|---|---|---|
| **Chosen** | All in `Module:SNS`: `find`, `shared` and `show`. The cards call `show` | One place for sites, cleaning and icons |
| | The gadget asks Bucket directly | The cleaning of links would have to exist twice, in Lua and in JavaScript |
| | Copy the icons into the group pages with a bot | They would go out of date |

## Checking

- Unit tests for the search and for choosing the icons.
- All 41 group pages rendered with the old and the new module: apart from the new icons, nothing changes. The time to build the biggest one (33 members) is measured.
- The cards on desktop and phone, in all five themes. **The user sees some group pages before anything goes live.**

## Publishing

1. `Module:SNS`, which needs "autoconfirmed" for a moment.
2. `{{SNS}}`, `{{SNS find}}`, the page and the gadget.
3. `Module:UtaiteUnitMember` and its styles. To undo the cards: revert these two.

## Not in it

Youtaite accounts, group accounts, and searching by anything other than an account.
