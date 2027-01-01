---
name: retire-pages
description: Finds templates, modules and other code pages on utaite.wiki that nothing needs any more, gives the user a checked list to delete, and removes the copies from this repository afterwards. Use it whenever the user asks what can be deleted, wants a "list of pages to delete", wants fewer imported templates, or says "deleted all", "done deleting" or "deleted, clean up the mentions", and after a rework that leaves old templates behind.
---

# Retire unused pages

The user deletes the pages. You find them, prove that nothing needs them, and clean up afterwards. The bot has no right to delete, and you must not look for a way around that.

If the user has just said that they deleted the pages, go to step 4.

## 1. Collect candidates

Write one page per line, with its namespace, into `.scratch/retire/<topic>.txt`. Include the subpages that belong to a page, such as `/doc`, `/styles.css`, `/preload`, `/sandbox` and `/config`, and its redirects. Only list pages that exist.

A module and the template that calls it go into the same list. Uses by other pages in the list don't count, so a group of pages that only use each other can go together.

## 2. Check them

```
node dev-utils/retire/cli.ts check --list=.scratch/retire/<topic>.txt
```

It asks the live wiki where each page is used, and searches all templates, modules, interface pages and gadgets for its name. It sorts the pages into three groups:

- **USED:** a page or some code needs it. Take it off the list, or change those pages first.
- **LOOK AT THESE:** the name is linked or written somewhere, or it is too short to search for. Open each place. A mention in a talk page is harmless. A name in Lua code can be a real use that only runs sometimes, for example when the module puts `'Template:' .. name` together.
- **NOTHING FOUND:** these are safe to list.

An empty use count alone never proves that a page is unused. `MediaWiki:` pages can also be read by the software itself, so check what a page is for before you list it. If you are not sure about a page, leave it out and say why.

## 3. Give the user the list

- Put the pages in one code block, one page per row, so that it can be pasted into Special:Backstage/delete.
- Suggest a deletion reason in one neutral sentence, such as "Unused: replaced by Template:Box". Other editors can read it.
- For a long list, add this tip: in Backstage, "Show the … with a warning" and then "Select all shown" saves ticking every box.
- Below the block, name the pages you left out and the reason for each.

Then wait. Don't remove anything from the repository yet.

## 4. Clean up after the deletion

```
node dev-utils/retire/cli.ts clean --list=.scratch/retire/<topic>.txt
```

This is a dry run. It asks the live wiki which pages are really gone, and shows the files and list entries it would remove. If the list is right, run it again with `--write`.

- Pages that still exist on the wiki keep their copies. Tell the user which ones they are.
- Files with uncommitted changes are kept, because another session may be working on them.
- Update every mention under "Still named in the repository" that tells somebody to use the page: documentation, the tutorial, guidelines, scripts. Leave the design documents in `docs/superpowers/` alone, because they describe the past.
- Pages of the wiki that mention a deleted page are changed by following the `publish-live` skill.

Then run the tests, and check that `Special:WantedTemplates` has no new entries that come from this deletion. Commit when the user asks for it.
