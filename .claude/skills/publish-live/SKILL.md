---
name: publish-live
description: Publishes finished work from this repository to utaite.wiki, covering modules, templates, styles, gadgets and article edits, from the test on the local wiki to the check on the live wiki and the commit. Use it whenever the user says "publish it", "sync it", "put it live", "publish the fix" or "commit and publish", and also when another task reaches the point where pages have to be saved on the live wiki, even if nobody names this skill.
---

# Publish to the live wiki

Readers see a published page at once, and other editors work on the same pages. So test on the local wiki first, and never overwrite an edit that somebody made on the wiki.

## When you may publish

- "Publish it" or "sync it" from the user covers the work you just showed them. It does not cover changes you make afterwards, or other changes that lie uncommitted in the folder.
- If the user has not asked for publishing yet, do steps 1 to 3, show the result, and ask.

## 1. Know what goes out

Run `git status --short`. Other sessions often work in the same folder, so list only the pages that belong to this task. Leave all other changed files out, and mention them only if they touch the same pages.

| What changed | How it is published |
|---|---|
| Files under `wiki/` | `dev-sync/publish.ts --pages=…` |
| Articles, redirects, and text made by a script | `dev-sync/publish.ts --plan=…` |
| Gadgets and site CSS/JS under `src/` | `dev-sync/sync.ts`, see "Gadgets" below |
| Utaodo Collection, the tutorial | their own scripts, `deploy-utaodo.ts` and `deploy-tutorial.ts`, because these also build pages or fix links |

The other `dev-sync/deploy-*.ts` scripts were written for one release each. Use `publish.ts` instead of them, and don't write a new one.

## 2. Test on the local wiki

The local wiki is http://utaite.localhost. If it refuses the connection, start it with `wsl -d Ubuntu-26.04 -- echo started`.

```
node dev-sync/publish.ts --pages="Template:Box/styles.css|Module:Box|Template:Box" --write --summary="Test"
```

- `--wiki=local` is the default, so this never reaches the live wiki.
- Put styles, data and modules before the templates that use them. Otherwise readers see a broken page between two saves.
- Look at real pages in the browser at desktop and phone width, in the Light theme and one dark theme.
- Run the tests that cover the change, for example `pnpm exec jest dev-utils/lua-test/box.test.ts`.

## 3. Dry run on the live wiki

Run the same command with `--wiki=live` and without `--write`. It saves nothing and shows the state of each page:

| State | Meaning |
|---|---|
| `same` | The wiki already has this text. |
| `new` | The page will be created. |
| `changes` | The wiki has an older version from this repository. It is safe to replace. |
| `EDITED` | The wiki has a text that was never committed here. Somebody edited the page. |
| `GONE` | The plan expected a page that no longer exists. |

If one page is `EDITED`, `GONE` or locked, `--write` saves nothing at all:

- **`EDITED`:** read the edit and bring it into the file. Then name that page in `--overwrite="Title"`. Never use `--overwrite` on an edit you have not read, because it is somebody's work.
- **Locked:** the bot can't save pages that only administrators may edit, and it can't save `Bucket:` pages. Tell the user the page and the file, and ask them to save it themselves or to lower the protection. Don't change a protection unless the user asks for it.

## 4. Save

```
node dev-sync/publish.ts --wiki=live --pages="…" --write --summary="What changes for editors"
```

Other editors read the summary. Say what changed and nothing else: no private opinions, and nothing about this conversation. The script marks its edits as bot edits. If you ever save another way, set `bot: true` yourself, because it can't be added afterwards.

## 5. Check the live wiki

The script already confirms that the text arrived. Also check what readers get:

- Ask the API for two or three pages that use the change (`action=parse&page=…&prop=text|categories`), and look for `scribunto-error` and `class="error"`. The live wiki blocks Claude's browser, so don't count on opening it there.
- If the change can put pages into a tracking category, such as "Service links to check", look whether new pages turned up in it.
- Pages that use a changed template can stay cached for hours. Purge the pages you check.

## Gadgets

1. Build with `pnpm run build`. Read the live pages `MediaWiki:Gadget-…` through the API and compare them with the built files in `dist/gadgets/`. Every difference has to come from your change. If there is another one, the user edited the gadget on the wiki. Bring that edit into `src/` first, because `sync.ts` overwrites the page without asking.
2. Sync to the local wiki and test there. In Bash: `NODE_PROJECT_PROFILE=local node dev-sync/sync.ts --gadget "Name"`.
3. Sync to the live wiki: `node dev-sync/sync.ts --gadget "Name" --summary "…"`.
4. For a new gadget or a changed entry in `gadgets-definition.yaml`, run `node dev-sync/save-gadgets-definition.ts`. It shows the lines that would change. Add `--write` when only your own lines are listed.
5. Wait until `load.php?modules=startup` lists a new version of the gadget. The old one is cached for five minutes, and a new gadget took about 15 minutes to reach readers. A check before that tests the old code.

## 6. Commit

Commit when the user asked for it. If they only said "publish it", ask at the end whether to commit. If published pages are not committed, `publish.ts` reports them as `EDITED` when you change them the next time.

- Add the files of this task by name. Never use `git add -A`, because it takes the files of other sessions too.
- Check `gh auth status` before pushing. This repository belongs to `arknokiseki`, and the user sometimes switches to another account.
- Push only when the user asked for it.

## 7. Report

Say which pages are live and link them. Say what is not done: pages the user has to save, checks you could not make, files not committed. If nothing is left, say that the work is finished.
