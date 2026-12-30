# Backstage: publishing and checking

What goes live: `Special:Backstage`, `BackstageCore`, `BackstageCategories`,
`BackstageDelete`, `BackstageMove` and `BackstageUpload`.
The old `mass*` gadgets were taken out of the gadget list on 2026-12-30.

## Publish, in this order

1. **Protect the special page modules first.** Protect `Module:SpeciallyCursed/Backstage`
   (also against creation) and `Module:SpeciallyCursed/CustomIcon` for sysops. The cm
   can still edit those, so add this line to `MediaWiki:Titleblacklist`:

   ```
   Module:SpeciallyCursed/.* <noedit>
   ```

   These modules print raw HTML: whoever edits one can run scripts for every visitor.
2. **Create `Module:SpeciallyCursed/Backstage`** from `wiki/modules/SpeciallyCursed/Backstage.lua`.
3. **Add the page** to `MediaWiki:Speciallycursed-config.json`, keeping what is there:

   ```json
   "Backstage": { "module": "SpeciallyCursed/Backstage", "group": "pagetools" }
   ```

   Save `Backstage` to `MediaWiki:Backstage` so that it is listed on Special:SpecialPages.
4. **Create the tag** `backstage` at Special:Tags (optional; everything works without it).
5. **Publish the gadgets**, then their definition. Targeted syncs skip the definition page.

   ```powershell
   pnpm run sync --gadget "BackstageStates, OnDemand, BackstageCore, BackstageCategories, BackstageDelete, BackstageMove, BackstageUpload"
   ```

   ```powershell
   node dev-sync/save-gadgets-definition.ts
   ```

   The second command only shows the lines that would change. Expect the `== backstage ==`
   section and nothing else, then run it again with `--write`.
6. **Check that MediaWiki can read the code:** open
   `https://utaite.wiki/w/load.php?modules=ext.gadget.BackstageCore&only=scripts`.
   It must show code, not `Parse error`.

## Open Upload files to everybody

Done on 2026-12-30. It started for staff only, at `Special:Backstage/upload`, which still works.

1. A sysop creates `Module:SpeciallyCursed/BatchUpload` from `wiki/modules/SpeciallyCursed/BatchUpload.lua`,
   and protects it like the other modules there.
2. Save `Upload files` to `MediaWiki:Batchupload`: it is the page's title.
3. Add to `MediaWiki:Speciallycursed-config.json`:

   ```json
   "BatchUpload": { "module": "SpeciallyCursed/BatchUpload", "group": "media" }
   ```

   The SimpleBatchUpload extension must be off: it has a page of the same name.
4. Set `rights: upload` on `BackstageUpload` in `gadgets-definition.yaml`, and its link in
   `BackstageUpload.ts` to `Special:BatchUpload`. Build, sync, save the definition.

## Roll back

Set `commentedOut: true` on the tool in `gadgets-definition.yaml`, build, and save the
definition again. The link and the tool are gone within about five minutes. What was done
with it can be found by the tag, or by "Backstage" in the summary.

## Checklist

Use a dry run on live first, then one or two pages in your own user space.

**As cm, sysop, ordinary user and logged out**

- [ ] cm and sysop: "Delete pages", "Edit categories" and "Move pages" are in the page's More menu. The others don't have them. Everybody signed in has "Upload files".
- [ ] Logged out: `Special:Backstage` and `Special:BatchUpload` show a pass and "Log in". An ordinary user gets Upload files only.
- [ ] While loading there is a moving sound meter; with animations turned off in the system it stands still.
- [ ] Sysop only: a rename offers "Leave a redirect at the old name".

**In Automatic, Light, Dark, Black and Ocean, on a computer and a phone**

- [ ] Choose: fields, menus and the main button are readable.
- [ ] Check: green and red lines can be told apart, labels are readable.
- [ ] Run: progress bar, Stop and the current page are visible without scrolling.
- [ ] Results: message, buttons and table are readable.

**Edit categories**

- [ ] Dry run: ends with "nothing was changed", and the page histories agree.
- [ ] Add, remove and replace on two pages; the diffs match what was saved.
- [ ] Stop after the first page, then "Check … unfinished pages again".
- [ ] Undo, then look at the page histories.
- [ ] Rename a throwaway category with two members, then undo.
- [ ] Reload during a run: the browser warns, and the run is under Recent runs afterwards.

**Delete pages** (dry run first, then only pages you made for this)

- [ ] A page that something links to has a warning and is not ticked.
- [ ] "Select all without a warning" leaves the warnings alone.
- [ ] The button stays off without a reason, and above 10 pages until the number is typed.
- [ ] Delete two pages, one with its talk page, and undo. Both are back, with their history.
- [ ] Prevent re-creation: an ordinary user can't make the page again; undo still works.
- [ ] Make a page again after deleting it: undo leaves the new page alone and says so.

**Move pages** (dry run first, then only pages you made for this)

- [ ] "Change part of the title" on two pages shows the right new titles; a taken title is blocked.
- [ ] A list of `Old title | New title` works.
- [ ] Move a page with a talk page, a subpage and an older redirect: all come along, and the redirect points to the new title.
- [ ] Undo: everything is back. As cm, redirects stay at the new titles, and the results say so.
- [ ] Sysop only: "Leave a redirect at the old title" is offered. Without it, a linked page gets a warning.
- [ ] Moving a page with a JSON subpage, such as a song list, gives a warning.

**Upload files** (dry run first; there is no undo, so use a file the wiki can keep)

- [ ] Drop two pictures and a folder. A JPG becomes WebP, and its card says how big it is now.
- [ ] One file has its own source and license, the other takes those for all files.
- [ ] A file without a license is blocked; one without a source has a warning and is ticked.
- [ ] A taken name is not ticked, and shows the old and the new picture.
- [ ] Upload one file: page text, license box and the `backstage` tag are right.
- [ ] In Safari: the card says that a JPG became PNG.
