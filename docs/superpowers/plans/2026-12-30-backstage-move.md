# Backstage: Move pages

**Spec:** `docs/superpowers/specs/2026-12-30-backstage-design.md` ("Move pages"). The Global Constraints of `2026-12-30-backstage-core-and-categories.md` apply.

**Goal:** the third tool, `BackstageMove`, on the existing core.

## Checked on the local wiki first (1.47.1, as cm)

- `noredirect` is ignored without a word when the user lacks `suppressredirect`; the answer says `redirectcreated: true`.
- Older redirects keep pointing at the old title. JSON pages leave no redirect.
- A move onto a page fails with `articleexists`, except when that page is a redirect to the source with one version. That is also why moving back works.
- Subpages (12 tried) don't count towards the limit of 8 moves a minute.
- A move in the same instant as other writes can fail with a database error. The row becomes "unknown", which is honest: check again.

## Decisions

| Question | Decision |
|---|---|
| Input | "Change part of the title" on a page list, or a list of `Old \| New` |
| Changing part of the title | Plain text, exact case, never the namespace |
| Blocked | Target exists, invalid, on another wiki, wanted twice, or the title of another row; categories (Edit categories renames them); files to a non-file or another file type |
| Target is the page's own redirect with one version | Allowed, and said |
| Warnings (start ticked) | No redirect left behind while pages link there; pages that can't leave one; subpages that stay, or more than 100 of them |
| Links in articles | Counted, never edited |
| Redirects to the old title and to moved subpages | Pointed at the new one after the move; each failure is named in the row |
| Between check and run | The same page, by page id, must still be at the old title. Ordinary edits in between don't matter |
| Pace | 8 a minute for people without `noratelimit`, otherwise one a second |
| Rows that depend on each other | A page that would travel with another row, or go where another row leaves from, is left out or blocked |
| Undo | By page id, one page at a time: the page, its talk page, exactly the subpages this run moved, then the redirects. A page that somebody moved or replaced since is left alone and named. What could not be undone can be tried again from the history |
| Extra steps inside a row | Wait when the wiki asks for it; a lost answer is checked before anything is repeated or reported |

## Tasks

- [x] `BackstageMove/titles-of.ts` (pairs, replacing, redirect text) and `tool.ts`, with tests for the table
- [x] `fields.ts`, entry, definition
- [x] Local trial as cm (as sysop: tests only so far)
- [x] Publishing guide and checklist
