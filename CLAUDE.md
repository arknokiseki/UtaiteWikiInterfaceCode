# Utaite Wiki interface code

Gadgets, site CSS/JS and templates for utaite.wiki (MediaWiki, Citizen skin). See `README.md` for setup, build and sync.

## Skills for this repository

They are in `.claude/skills/`. Use them whenever the task fits, also when nobody names them.

| Skill | For |
|---|---|
| `publish-live` | everything that is saved on the live wiki, from the local test to the commit |
| `rework-template` | rebuilding a template, or changing one that many articles use |
| `merge-discography` | merging an artist's discography pages into one |
| `retire-pages` | finding unused pages, and cleaning up after the user deleted them |

Pages under `wiki/` are published with `dev-sync/publish.ts`. Don't write a new `deploy-*.ts` for a release.

## Working with the user

- **End every piece of work with its state.** Write "Finished, nothing is left to do", or list what is left and who has to do it: published or not, committed or not, pushed or not. The user should never have to ask whether something is left.
- **Write sentences that can only be read one way.** Say who does what. This goes for replies, documentation, skills and edit summaries.
- **Don't romanize the title yourself**, neither of a song nor of an album. Copy it from the official source, and leave a romanization that an editor wrote unchanged.
- **Other sessions work in the same folder.** Commit only the files of your own task, each by name.

## Themes

Citizen puts the reader's theme on `<html>` as `skin-theme-clientpref-<value>`:

| Theme | Value | Palette in `citizen-vars.less` |
|---|---|---|
| Automatic | `os` | day or night, by `prefers-color-scheme` |
| Light | `day` | `.uw-palette-day()` |
| Dark | `night` | `.uw-palette-night()` |
| Black (built into Citizen 4) | `black` | `.uw-palette-black()`, based on night |
| Ocean (ours) | `ocean` | `.uw-palette-ocean()`, based on night |

### Where theme styles live

- **Palettes:** `src/gadgets/styling/citizen/citizen-vars.less`. Edit the `.uw-palette-*()` mixins, not the selectors at the end of the file.
- **Dark and light rules:** always write them through the file-local `.uw-dark({ … })` / `.uw-light({ … })` helpers, never as a bare `.skin-theme-clientpref-night` rule. The helper is copied into each file on purpose: a cross-gadget `@import` breaks the build.
- **Splash screen:** `src/mediawiki/Citizen.less`.
- **Template styles:** Box under `wiki/` lists the theme classes by hand. So does `Template:Utaite Wiki/Styles.css`, which exists only on the wiki.
- **Theme picker:** `MediaWiki:Citizen-preferences.json`, which also exists only on the wiki. Its `options` array replaces the built-in list, so list every theme. `MediaWiki:Theme-definitions` has no effect on Citizen.

### Adding a theme

1. Add a `.uw-palette-<name>()` mixin that calls the day or night palette first and lists only what differs. Then add its `.skin-theme-clientpref-<name>` selector. The value may only use letters and numbers.
2. For a dark theme, set `color-scheme: dark`, `--opacity-glass: 0.8`, `--shadow-opacity: 0.44` and `--filter-invert: invert(1) hue-rotate(180deg)`. Citizen only sets these for its own themes.
3. Override the `--color-neutral-600` to `--color-neutral-1000` stops. Menus, boxes and buttons are built from them; changing only `--color-neutral-oklch__h` leaves them almost black.
4. Keep the `--rgb` variables in step with their hex versions.
5. Add the class to every `.uw-dark` helper (or `.uw-light` for a light theme), the splash screen and the template styles above.
6. While the wiki is on Citizen 3, add a `:root:not(.citizen-v4).skin-theme-clientpref-<name>` block like Ocean's. Without it the theme is unreadable on pages served without the Citizen 4 preview.
7. Publish the styles first, and the picker entry only once they are being served.

### Citizen 4 preview

- `$wgCitizenPreview = 4` turns it on for a wiki, and `?citizenpreview=4` or `?citizenpreview=0` for one browser for 24 hours. Pages in preview have the `citizen-v4` class on `<html>`.
- Cached pages can lack the preview for a day or more after it is turned on, so styles must work both ways.
- Don't build colors from channel variables such as `--color-surface-1-oklch__l`: the preview removes them and the whole declaration becomes invalid. For a see-through surface use `color-mix(in oklch, var(--color-surface-1) calc(var(--opacity-glass) * 100%), transparent)`.

### Checking

- `src/gadgets/styling/citizen/theme-parity.test.ts` checks that Automatic matches Light and Dark. It does not cover Black or Ocean, so check those by eye.
- Look at an article, the main page, a song list, a page with notices, the open site menu and the preferences panel, on desktop and phone, with the preview on and off.
- The live wiki serves gadget CSS from a cache that lasts five minutes.

## Backstage (staff tools)

`Special:Backstage` holds the tools for many pages or files at once. Design: `docs/superpowers/specs/2026-12-30-backstage-design.md`. Publishing and checklist: `docs/superpowers/deploy/2026-12-30-backstage/README.md`.

- **Core** (`src/gadgets/backstage/BackstageCore/`): `titles.ts`, `api.ts`, `queue.ts`, `history.ts` and the page in `app.ts`. All writes and uploads go through `api.ts`; all runs go through `queue.ts`.
- **A tool** is its own gadget with `rights: delete` (Upload files has `rights: upload`: it is for everybody, at `Special:BatchUpload`) that calls `window.Backstage.register(tool)`. The `Tool` interface is in `types.ts`; `BackstageCategories` is the example. Import only types from the core: a shared import breaks the build.
- **Loading, no access, failed:** the markup is in `Module:SpeciallyCursed/Backstage` and `/BatchUpload` (sysops edit those by hand), the look in the `BackstageStates` gadget (special pages only), and `OnDemand` picks the state.
- **No HTML from strings** in this folder (`safety.test.ts` checks). Never test bulk actions on the live wiki, except as a dry run.
- **`Module:SpeciallyCursed/*` prints raw HTML.** Keep those modules protected and never put input in their output.
- The old `mass*` gadgets and `ToolsMenu` are in `archive/unused-gadgets`. Don't bring them back: they can delete the wrong pages.
