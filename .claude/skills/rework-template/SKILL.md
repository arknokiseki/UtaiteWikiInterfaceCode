---
name: rework-template
description: Replaces or rebuilds a template of utaite.wiki, usually as a Lua module, without breaking the pages that use it. Covers old parameter names, error categories, documentation, preloads, and a comparison of every use before and after. Use it whenever the user wants to rewrite, merge, modernize or move a template to a module, says a template looks cursed, or changes a template or module that many articles use, even if the change looks small.
---

# Rework a template

Hundreds of articles can use one template, and nobody opens all of them after a change. So compare every use before publishing, and make mistakes visible to editors.

This skill starts when the design is settled. If the user still has to choose how it should look or work, use `brainstorming` first. A new parameter or a bug fix needs no design. Start at step 1.

## 1. Find out who uses it

- Count the pages that use the template, and find all its redirects. Also look for templates, modules and preloads that call it.
- Read real calls from articles, not just the documentation. Editors use parameters in ways that nobody wrote down.
- If the template saves to Bucket or adds categories, find out who reads them.

## 2. Build it

- **Old calls keep working.** Accept every parameter name that is in use, and keep old template names as redirects. Don't rename them in the articles.
- **New names are short.** The user likes short parameter names, such as `t1t` for a track title, with the long name still accepted. Check that no short name can mean two things.
- **Mistakes stay visible to editors.** When the module skips bad input so that readers see no error, put the page into a hidden tracking category, such as "Galleries to check". Create the category page too (`wiki/categories/`), and explain on it how to fix the page.
- **Follow the existing modules.** `Module:Gallery` is a small example, `Module:Album` a large one. Styles go into `Template:<Name>/styles.css`. Theme rules are in `CLAUDE.md`.
- **Titles and names** are shown the way editors wrote them. Don't romanize a title yourself, neither in the module nor in the examples.
- Write tests in `dev-utils/lua-test/` with real calls from step 1, including the odd ones.

If the user approved a mockup, compare the finished template with it, part by part. Name everything that is missing or different before you call it done.

## 3. Compare every use

Do this before publishing. The comparison needs the old version on the live wiki and the new one on the local wiki.

```
node dev-sync/publish.ts --pages="Module:Gallery|Template:Gallery" --write --summary="Test"
node dev-utils/template-compare/cli.ts --template="Gallery"
```

- `--as="ServiceLink"` compares with a template of another name, for when several templates are merged into one. Run it once for each old template.
- `--limit=100` is for a first look. The last run before publishing has no limit.
- The result is in `.scratch/compare/<Template>.txt`. It lists lost files, links, addresses and categories, new errors, and changed text.

Explain every kind of difference: either you wanted it, or it is a bug. Fix the bugs and run it again. What a template reads from Bucket differs on the local wiki, because only sample articles are there. The Utaite infobox has its own comparison, `dev-utils/utaite-parity/cli.ts`, which also covers Bucket.

The script compares content, not appearance. Look at pages in the browser too: a typical one, the longest one and an odd one, at desktop and phone width, in the Light theme and one dark theme.

## 4. Update everything that explains it

- `Template:<Name>/doc`: the parameters, an example that can be copied, and the TemplateData.
- Preloads (`Template:<Name>/preload`), and the lists `MediaWiki:PreloadTemplates/primary` and `/secondary`. Preloads use the shortest parameter names.
- The tutorial (`wiki/project/Tutorial/`) and the guidelines, if they mention the template.

Write documentation in short, plain sentences. An editor should understand it on the first reading.

## 5. Publish and clean up

1. Publish by following the `publish-live` skill. The order is styles, data, module, category page, documentation, template.
2. Look into the tracking category once the pages have been refreshed, and tell the user which pages need a fix.
3. If old templates or modules are now unused, offer to retire them with the `retire-pages` skill.
