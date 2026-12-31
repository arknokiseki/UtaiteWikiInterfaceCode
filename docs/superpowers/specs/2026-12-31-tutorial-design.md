# Tutorial renewal: design

Date: 2026-12-31. The user handed over the design ("you do the best you recommend").

## Why

`Utaite Wiki:Tutorial` loads about 3,100 words and 11 images at once, in tabs inside tabs, and tells phone readers to find a desktop. It never says that editing needs an account or where the edit button is. It should work for everybody: somebody who has never edited, on a phone or an old device, and an editor who looks up a detail.

## Approaches

| Approach | For | Against |
|---|---|---|
| Two full versions, easy and advanced | Everybody stays in one version | Every rule exists twice and one copy goes out of date |
| An easy path and a separate handbook | No copies | People have to pick a level first |
| **One tutorial in layers (chosen)** | No copies and nothing to pick: the short version is on top, the details are folded below | Pages must stay disciplined, so a script checks them |

## Structure

- **`Utaite Wiki:Tutorial`**: the first edit in a few steps, then cards that ask "What do you want to do?".
- **One page per job** below it: Song lists, Pictures, Sources, Albums, Utaite pages, Group pages, Original Songs, Cover songs, Wikitext, Events.
- **Every page**: one sentence, up to five steps, an example to copy, folded details, then the way back and on to the next page.
- **All fields of a template** stay in that template's documentation. The tutorial links there and does not repeat them.

## Rules

- **No screenshots.** They go out of date and are heavy. `{{Tutorial/Button}}` draws a button, and its text comes from the wiki's own message where there is one. All buttons are in that one template.
- **Ordinary wikitext.** The folds are MediaWiki's own `mw-collapsible`; without scripts they are simply open.
- **Easiest way first.** For example Edit mode for song lists, and `Special:BatchUpload`, which turns JPG into WebP by itself.

## Limits (`node dev-sync/check-tutorial.ts`)

1. The first edit takes at most 4 steps and 120 words, and stands on the first page.
2. No page is longer than 3 phone screens (375 × 812) with the details folded.
3. The part above the details has at most 5 steps and 150 words.
4. At most 40 KB of HTML and 1 picture per page.
5. Nothing scrolls sideways at 320 px, and cards and buttons are at least 44 px high.
6. No link leads to a missing page.
7. Every button exists on the live wiki under that name.
8. Every example renders without an error or an unknown field.
9. Every old address leads to a page that exists.

Limits 2 and 5 need a browser: paste `dev-sync/check-tutorial-browser.js` into its console. **One limit no script can check:** somebody who has never edited fixes a typo within 2 minutes with only the first page. That needs a real person.

## Old addresses

Old subpages become redirects. `Tutorial/Reprinting`, `Tutorial/Reprinting & Shortcut Links`, `Tutorial/Utaite Spotlights` and `.../YouTube Battle Pages` were already hidden from the tutorial and stay as they are.

## Publishing

`node dev-sync/deploy-tutorial.ts --env=.env` shows what would change, `--write` saves it. It saves nothing when the account may not edit one of the changed pages: the old first page showed its subpages inside itself, so half a tutorial would mix old and new. The first page is for administrators only, so an administrator saves it by hand, before the rest.
