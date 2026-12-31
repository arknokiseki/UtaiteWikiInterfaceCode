# One box for licenses, notices and notes

Date: 2026-12-31. Status: approved with the mockup (local wiki, `User:Admin/Box pitch`).

## Why

The wiki has nine kinds of boxes, each with its own look, and some ignore the dark themes. MediaWiki's own (Ambox, Ombox, Cmbox, Imbox, Tmbox, `Module:Message box`) bring many dependencies for seven users. One system of our own replaces them all, professional and modern.

## Decisions

Decided by the user:

- Three looks: card (default), `style=header` and `style=note`, with a guide on when to use which.
- It includes the licenses, WIP, Note and Notice with all its subpages. WIP keeps its characters and quotes.
- `{{Uptodate}}` and the Freshness module keep their design and stay as they are. `{{Notice/uptodate}}` is something else, a fixed notice, and moves.
- The MediaWiki boxes can go afterwards. The new navbox comes next, in the same style.
- Icons: Font Awesome Free, and the wiki's own icon pack (`uw:nicovideo`).

Proposed, and approved with the mockup:

- `Template:Box`, `Module:Box` and `Template:Box/styles.css`; `Module:License` with `Module:License/data` for the licenses and media types.
- The old template names stay, so no article or file is edited. Every category stays the same.
- The fair use text stays word for word. The other texts are shorter.
- The names of CC BY-SA 4.0 and CC BY-NC 4.0 are corrected.

## Box

`type`: info (default), success, tip, warning, danger, neutral, ai. The old names (red, notice, content, reminder...) still work.
`title`, `text` (or `1`), `tag`, `icon`, `image`, `quote`, `yes1` / `no1` / `must1`..., `button` with `link`, `foot`, `style`, `inline`, `class`.

Colors come from Citizen's own tokens, so every theme works without extra rules.

## Checks

- Unit tests for the modules.
- Every different call on the 2,500 pages that use a box: same categories, no errors, no lost links except where a text was shortened on purpose.
- By eye in all four themes and on a phone, then a fresh review.
