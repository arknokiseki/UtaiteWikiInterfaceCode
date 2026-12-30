# Backstage — design

Date: 2026-12-30
Status: decisions agreed in conversation; this document awaits approval
Replaces: `massdelete`, `massrename`, `masscategorization`, `massupload`, `ToolsMenu`

## Goal

One staff page, `Special:Backstage`, with four tools: **Delete pages**, **Move pages**, **Edit categories** and **Upload files**. A content moderator (cm) should be able to use it safely the first time, and a sysop should be able to use it quickly.

The old gadgets don't run on live: they need `ToolsMenu`, which is commented out. They must not be switched back on as they are. They can delete the wrong pages (see "Bugs that must not come back").

**Not goals:** rewriting links in articles after a move (redirects keep them working), scheduled or background runs, tools for readers.

**This has failed if** someone can lose a page they didn't mean to touch, or if a run says it finished when it didn't.

## Approaches considered

| Approach | Why, or why not |
|---|---|
| **Core plus four thin gadgets (chosen)** | One tested queue. Each tool has its own rights, release and rollback. If the core breaks, everything stops, which is the safe way to fail |
| Four separate gadgets | The queue would be written four times; that is how the old bugs got copied around |
| One merged gadget | Least code, but one broken tool takes down all four |

## Decisions

| Question | Decision |
|---|---|
| Where | A full page, `Special:Backstage`, made with the SpeciallyCursed extension. No pop-ups |
| UI | Codex with Vue, about 129 KB compressed, loaded only on that page |
| Who | `rights=delete` on all four tools: exactly cm and sysops. The API still enforces every action |
| Links | `mw.util.addPortletLink('p-tb', …)` |
| Move over an existing page | Not offered. The row is blocked |
| Extras | Everything proposed, except rewriting links to old titles: Move shows their number and repoints redirects instead |
| Group name | Backstage, section `backstage` |
| Tooling | pnpm |

## The page

`MediaWiki:Speciallycursed-config.json` gets a `Backstage` entry pointing to `Module:SpeciallyCursed/Backstage`. The module returns fixed HTML: an empty container and the sentence "These tools are for content moderators and sysops", which stays visible for everyone else.

SpeciallyCursed prints a module's output as **raw HTML**, so whoever can edit the module can run scripts for every visitor.

- The module reads no input and prints nothing variable.
- Every `Module:SpeciallyCursed/*` page is protected at `sysop` level. The cm has `editprotected` and can still edit those, so `MediaWiki:Titleblacklist` also gets a `noedit` line for that prefix, which only sysops can override.

`Special:Backstage/delete` opens a tool directly. The tool name is the only thing read from the address, and it is matched against the registered tools. A link can never fill in a list of pages.

## Gadgets

| Gadget | Flags | Holds |
|---|---|---|
| `BackstageCore` | `hidden`, not default | Queue, titles, API, history, page |
| `BackstageDelete`, `BackstageMove`, `BackstageCategories`, `BackstageUpload` | `default`, `hidden`, `rights=delete` | The menu link and that tool's rules |

Folders are `src/gadgets/backstage/<Gadget>/`. On ordinary pages a tool only adds its link. On `Special:Backstage` it loads the core, Vue and Codex, then calls `window.Backstage.register(tool)`. Tools share code through `window`, because the build forbids shared chunks. If one tool throws, the core shows that tool as unavailable and the rest keep working.

A tool supplies: its name, its form fields, `check(rows)`, `run(row)`, and `undo(row)` if it has one.

## The flow

1. **Choose.** Paste titles, or load them from a category, a prefix or "what links here". Loading continues past 500 and shows the total.
2. **Check.** Nothing is changed. Titles are resolved by the wiki. Each row becomes Ready, Warning or Blocked, with the reason in words.
3. **Confirm.** Reason, options, a **Dry run** switch, and a button that names the action and count: "Delete 37 pages".
4. **Run.** One row at a time, with a progress bar, the current title and **Stop**.
5. **Results.** Done, failed, skipped, not started and unknown, with Retry failed, Undo and Copy report.

### The list is locked during a run

The text box is only used in step 1. Check turns it into a read-only table, and the run works from that table, never from the box. The reason and options lock too. To change something: Stop, Edit list, Check again. The text can still be selected and copied.

### Rows

- **Blocked always:** invalid title, `Page#section`, another wiki's prefix, a missing page, a duplicate, or a page this user can't edit, move or delete. The wiki is asked for this per page, so other people's user pages and `Bucket:` are covered.
- **Unknown:** the tab closed while that row's request was in flight. It is checked again and never repeated automatically.

### Stopping and errors

| What happens | Response |
|---|---|
| Stop pressed | The current row finishes; the rest are "not started" |
| One row fails | Marked with the wiki's message as plain text; the run continues |
| Rate limited | Countdown, then the same row again, at most five times |
| Logged out, other account, blocked, read-only | The whole run stops |
| The same error three times in a row | The run pauses and asks |
| Leaving the page | The browser warns. Progress is saved before each request |
| A second tab | Told that a run is already in progress (Web Locks) |

Requests carry `assertuser`. People without `noratelimit` get moves paced to MediaWiki's limit of 8 a minute, and the page shows the time that will take.

## The tools

### Edit categories (first)

- Add, remove, replace, and rename a whole category.
- A small parser replaces the old pattern. It accepts `[[category: x]]` and underscores, compares titles as MediaWiki does (only the first letter ignores case), **keeps sort keys**, and skips `<nowiki>`, `<pre>`, comments and code.
- Only wikitext pages; JSON, CSS and Lua are blocked. In `Template:`, additions go inside `<noinclude>`.
- A category that comes from a template can't be removed from the page, so the row says so.
- Check shows a before/after diff. Saves send `baserevid` and `nocreate`, so somebody else's edit is never overwritten.
- Rename moves the category page, then its members. It needs `move-categorypages`, which the cm now has.
- Blog pages get a warning: an abuse filter covers editing other people's blogs.
- **Undo** reverts the edit if it is still the latest one.

### Delete pages

- Check shows the namespace, size, incoming links and whether it is a redirect. Incoming links make a Warning.
- Options: delete talk pages (off by default), prevent re-creation. Prevention is a step of the row, not a separate request.
- The page's latest revision is checked again just before deleting. The API has no guard of its own, so a tiny gap remains.
- **Undo** undeletes. If the page already had deleted revisions, Check warns that undo brings those back too.

### Move pages

- Input is `Old|New` lines, or **find and replace** over a loaded list, which writes the pairs.
- Blocked: the target exists, two rows share a target, or a row's target is another row's source.
- "Leave no redirect" appears only for people with `suppressredirect`. MediaWiki ignores it silently for everyone else, the cm included.
- Talk page and subpage results are read from the response and reported separately, because the API reports success when only those fail.
- Check shows how many pages link to the old title. Those links keep working through the redirect and are not edited.
- **Redirects that point to the old title are repointed** to the new one (on by default, listed at Check). This wiki has `$wgFixDoubleRedirects` off and MediaWiki doesn't follow a redirect to a redirect, so a second move would otherwise strand readers.
- Warnings: moving without a redirect while pages still link there; and JSON pages such as `<Artist>/Songs/songs.json`, which cannot leave a redirect, so anything naming the old address stops finding them. Category pages are sent to the rename in Edit categories, because moving one leaves its members behind.
- **Undo** moves the page back.

### Upload files (last)

- Allowed types come from the wiki. **JPG is not among them**, so those files are blocked at Check with a clear reason.
- Licenses are read from `MediaWiki:Licenses` instead of a copy in the code.
- Name clashes and exact duplicates are found before starting. Each file can have its own name, license and description.
- Stop, and retry per file. No undo.

## Shared extras

- **Dry run** goes through the whole flow with every write replaced by a pretend success, and says "Dry run" throughout.
- **Tag:** actions carry the change tag `backstage` when it is active and the user has `applychangetags`; otherwise they run without it. Cm and sysops have the right since 2026-12-30. A sysop creates the tag at Special:Tags. It is there to filter Backstage actions in Recent changes, histories and logs, to find a whole run when one has to be undone, and to tell bulk work from manual work.
- **History:** the last 10 runs per user, kept in this browser. Titles, results and revision ids only.

## Look

- Codex components and Citizen tokens only, no hardcoded colors. Every variable Codex uses is defined by Citizen or our palettes.
- A red button in Dark, Black and Ocean would get black text at 3.76:1 (calculated). Inside `.backstage` it gets white, 5.58:1.
- On phones, table rows become cards and Stop stays in reach. Long runs suggest a computer, because a locked phone can pause the tab.
- Each step moves focus to its heading. Progress is announced at 10% steps, not per row. State is shown in words, never by color alone.

## Security rules

- Text reaches the page only through Vue's `{{ }}` or `textContent`. A test fails if `innerHTML`, `v-html`, `.html(` or `insertAdjacentHTML` appears in `src/gadgets/backstage/`.
- Writes go through one function that uses `postWithToken`.
- Rights checks in the page are for clarity. The API decides.

## Bugs that must not come back

Each becomes a test. The first eight were reproduced on 2026-12-30 with the old gadgets and a fake API.

1. A stray line made a pair run twice; with overwrite, that deleted the moved page.
2. Overwrite deleted the target before checking that the source existed.
3. A page removed from the box during a run was deleted anyway.
4. Closing the window left the run going.
5. Pause and Resume started two loops.
6. Failed rows disappeared and the log said "complete".
7. Pasted HTML ran as script.
8. Category replace dropped sort keys, edited inside `<nowiki>`, and could overwrite another person's edit.
9. `Utaite Wiki#History` meant the main page.
10. Categories over 500 pages were cut off silently.
11. Talk page and subpage failures were not reported.
12. Protection ran outside the queue.

## Testing

- **Jest with a fake API** for the queue, titles, parser and each tool.
- **Local wiki** for the real API. It has the live cm group and a `TestCM` account since 2026-12-30. SpeciallyCursed still has to be installed there.
- **Never on live**, except a dry run.
- Every tool ships with a checklist: five themes, desktop and phone, preview on and off, as cm, sysop, ordinary user and logged out.

## Release and rollback

1. Build, sync and test on the local wiki.
2. The user syncs live: `pnpm run sync --gadget "BackstageCore, BackstageCategories"`, then `node dev-sync/save-gadgets-definition.ts --write`. Targeted syncs skip the definition page.
3. The user creates and protects the special page's module, then adds the config entry.
4. **Rollback:** set `commentedOut: true` on the tool, build, and save the definition again.

Order: core with Edit categories, then Delete, Move, Upload. Each is shown and approved before the next.

At the end, the four old gadgets and `ToolsMenu` move to `archive/`, their lines leave the definition, and their `MediaWiki:Gadget-mass*` pages can be deleted. `ModalBuilder` stays for the docs browser.

## Open questions, with the default I'll use

1. **Typing the number to confirm:** only for Delete, above **10** pages. Of 166 deletion sessions since April 2025, 5 were bigger than 10 and 1 was bigger than 25 (643 pages), so it stays rare enough to be noticed.
2. **Warning rows:** in Delete they start unticked and must be ticked by hand. In the other tools they start ticked.
3. **Reason:** required for Delete and Move. Categories and Upload write their own summary, which can be extended.

## Left to the builder

Component layout, wording of messages, file split inside each gadget, and storage keys.
