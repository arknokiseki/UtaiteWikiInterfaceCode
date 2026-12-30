# Backstage: Delete pages

**Spec:** `docs/superpowers/specs/2026-12-30-backstage-design.md` ("Delete pages"). The rules of `2026-12-30-backstage-core-and-categories.md` (Global Constraints) apply here too.

**Goal:** the second tool, `BackstageDelete`, on the existing core.

## Checked on the local wiki first (1.47.1)

- `deletetalk` and `undeletetalk` only warn when there is no talk page; the deletion or restoration still goes through.
- A page can be restored while re-creation is protected.
- `prop=deletedrevisions` tells which pages already have deleted versions.

## Decisions

| Question | Decision |
|---|---|
| What needs a hand-set tick | Everything with a warning (`warningsSelected: false`) |
| Warnings | Pages outside the list link to it, use it, or show it; a category still has members; interface message; earlier deleted versions |
| Links from pages in the same list | Counted, and named as such. They may be unticked, fail, or come after Stop |
| Blocked | The main page, besides what the core blocks |
| Too many links to count | A warning that says so, never "no links" |
| Typing the number | Above 10 pages |
| Between check and run | The latest revision is compared; a page that is already gone is skipped |
| Protection against re-creation | Part of the row. If it fails, the row says so and stays done |
| Undo | Restores the page and, if this run deleted it, its talk page. Refused when somebody has made a new page there, also when that one was deleted again |

## Tasks

- [x] `BackstageDelete/tool.ts` with `check`, `run`, `undo`; tests for every line of the table
- [x] `BackstageDelete/fields.ts` and the entry; `rights: delete`; tools listed in a fixed order on the page
- [x] Local trial as cm: each warning, 11 pages with the number, Stop, protection, undo, a page changed or re-created in between
- [x] Publishing guide and checklist
