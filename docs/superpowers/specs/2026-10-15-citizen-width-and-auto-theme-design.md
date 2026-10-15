# Citizen width preference and Automatic theme — design

**Date:** 2026-10-15
**Status:** Approved for planning
**Scope:** `src/gadgets/styling/citizen/citizen-layout.less`, `src/gadgets/styling/citizen/citizen-vars.less`, every active `.less` file with `skin-theme-clientpref-night` rules, a new built-CSS test

## 1. Problem

Citizen gives readers two appearance preferences the site styling only half-honours.

### Width (standard / wide / full)

Citizen sets `--width-layout` to `1080px` / `1600px` / `100vw`. When a page has a TOC or aside (≥1120px), it also sets `--width-page = --width-layout + --width-page-aside + --space-lg`. On any other page, `--width-page` stays at its `1080px` default.

`citizen-layout.less` draws the framed panel with a side gutter of `max(5vh, (100% − --width-page − 2·--padding-page − header sizes − 4px) / 2)`. That causes two faults:

1. **Pages without a TOC ignore the preference.** The gutter is sized from `--width-page`, which is pinned at 1080px there. On the Main Page at 1920px, the content column measures 1080/1081/1081px for standard/wide/full.
2. **Wide and full look identical on common screens.** Wide on a TOC page needs 1600 + 240 + 20 + 64 ≈ 1924px. A 1920px window minus two 5vh gutters leaves about 1812px, so wide is clamped to the same width as full. Measured on `Amatsuki`:

| viewport | standard | wide | full |
|---|---|---|---|
| 1920 | 1080 | 1470 | 1470 |
| 2560 | 1080 | 1600 | 2088 |

(content column width, px)

### Automatic theme (`skin-theme-clientpref-os`)

Citizen and MediaWiki core offer three themes: Light, Dark and Automatic. Automatic follows the reader's OS `prefers-color-scheme`. It exists because many readers set dark mode once, at the OS level, rather than per site. MediaWiki's night-mode guidance says site styles must cover both `html.skin-theme-clientpref-night` and `html.skin-theme-clientpref-os` under `@media (prefers-color-scheme: dark)`. It also warns against styling only the night class.

Our styling mostly styles only the night class:

- `citizen-vars.less` defines ~118 variables for day and ~136 for night, but only 32–33 for each Automatic block. With a dark OS, Automatic differs from Night in **147 computed custom properties** on the live site. The missing ones fall back to Citizen's stock oklch palette, so Automatic renders as a half-themed site.
- The Automatic blocks that do exist are stale copies. Six values differ from the current palette (see §4.2).
- `citizen-layout.less` applies the dark glass opacity to `.skin-theme-clientpref-os` unconditionally, so Automatic with a light OS gets the dark opacity.
- 15 active `.less` files style `-night` with no Automatic counterpart. Examples: ModalBuilder, UptodateEditor, DocsBrowser, ProfileChips, citizen-widgets.

## 2. Goals

- All three width settings look different at 1920px, and every page follows the setting, including pages without a TOC.
- **Full means flush.** Under full, the panel has no gutter, no side borders, no top/bottom margin and no shadow. Standard and wide keep the framed panel on the background art.
- Automatic is pixel-identical to Light or Dark, according to the OS setting, everywhere the site styles either.
- The parity cannot silently regress. A test fails if a night rule ships without its Automatic twin.

**Non-goals:** changing the default theme (`$wgCitizenThemeDefault` is site config, not a gadget); Citizen v4's separate `black` theme; moving the theme variables to their own gadget (see §6).

## 3. Width design (`citizen-layout.less`)

1. **Size the gutter from the width the panel needs.** In the margin formula, replace `var(--width-page)` with `max(var(--width-layout), var(--width-page))`:
   - No TOC: `--width-page` is a stale 1080, so the `max` picks `--width-layout` (1080 / 1600 / 100vw).
   - TOC or aside: `--width-page` = layout + aside, which is always ≥ layout, so behaviour is unchanged.
   - Special/File/Category at ≥1680px: Citizen sets both tokens to the extended width, so behaviour is unchanged.
2. **Full = flush.** Add `.citizen-feature-custom-width-clientpref-full .citizen-page-container { margin: 0; border: 0; box-shadow: none; }` inside the existing `@media (min-width: 768px)` block. Keep `min-height` so short pages still fill the window.
3. **Header position.** The formula subtracts `--header-size-inline-start/end`. Verify flush-full with Citizen's header on top, left and right. If the side header overlaps the panel when the margin is 0, use `margin-inline-start: var(--header-size-inline-start, 0px)` (and the end equivalent) for full instead of 0. The same applies to the top header: if it overlaps the panel when `margin-top` is 0, use `margin-top: var(--header-size-block-start, 0px)` (or whichever block-size token Citizen exposes) instead.

The Main Page needs no rule of its own: `Mp.less` columns are percentage-based and stretch with the panel.

## 4. Automatic-theme design

### 4.1 Palette written once (`citizen-vars.less`)

Move the body of `.skin-theme-clientpref-day` into a mixin `.uw-palette-day()`, and the body of `.skin-theme-clientpref-night` into `.uw-palette-night()`. Then emit:

```less
.skin-theme-clientpref-day   { .uw-palette-day(); }
.skin-theme-clientpref-night { .uw-palette-night(); }
@media (prefers-color-scheme: light) { .skin-theme-clientpref-os { .uw-palette-day(); } }
@media (prefers-color-scheme: dark)  { .skin-theme-clientpref-os { .uw-palette-night(); } }
```

The hand-written Automatic blocks are deleted. The compiled CSS repeats each palette, but the source has one copy, so Automatic cannot drift again. The night palette's overrides of the `:root` navbox and template variables come along with the mixin.

### 4.2 Value conflicts

Where the old Automatic blocks disagree with day/night, **day/night wins**. The old values are older copies of the palette:

| variable | old Automatic | current (wins) |
|---|---|---|
| `--menu-card-border` (light) | `2px solid #144694` | `1px solid var(--theme-border-color)` |
| `--theme-page-background-color` (dark) | `#28272b` | `#2b3233` |
| `--background-color` (dark) | `#1a1a1a` | `transparent` |
| `--container-bg` (dark) | `var(--theme-page-background-color)` | `rgba(var(--theme-page-background-color--rgb), var(--theme-page-background-color-opacity))` |
| `--surface-bg` (dark) | `var(--theme-page-background-color--secondary)` | `rgba(var(--theme-page-background-color-secondary--rgb), var(--theme-page-background-color-opacity))` |
| `--menu-card-border` (dark) | `2px solid #144694` | `1px solid var(--theme-border-color)` |

### 4.3 Gadget sweep

Each `.less` file that has `-night` rules gets a file-local helper. It is copied into each file, not shared, because a cross-gadget `@import` breaks the build (commit `e05de9f`; see the note at the top of `UptodateEditor.less`):

```less
.uw-dark(@rules) {
  .skin-theme-clientpref-night & { @rules(); }
  @media (prefers-color-scheme: dark) {
    .skin-theme-clientpref-os & { @rules(); }
  }
}
```

Each `.skin-theme-clientpref-night .x { … }` becomes `.x { .uw-dark({ … }); }`. Each nested `.skin-theme-clientpref-night & { … }` becomes `.uw-dark({ … });`. Each rule is written once.

| file | night | Automatic today | action |
|---|---|---|---|
| `utility/LinkSuggest/LinkSuggest.less` | 21 | 1 | sweep; the one existing `-os` rule (unconditional) moves into the helper |
| `utility/docsbrowser/DocsBrowser.less` | 7 | 0 | sweep |
| `styling/citizen/citizen-widgets.less` | 7 | 0 | sweep |
| `styling/citizen/citizen-navigation.less` | 3 | 0 | sweep |
| `styling/ProfileChips/ProfileChips.less` | 3 | 0 | sweep |
| `styling/citizen/citizen.less` | 2 | 0 | sweep |
| `styling/citizen/citizen-templates.less` | 2 | 2 media blocks | audit each pair; sweep any gap |
| `styling/citizen/citizen-base.less` | 1 | 0 | sweep |
| `external/tabs/Tabs.less` | 1 | 0 | sweep |
| `core/ModalBuilder/ModalBuilder.less` | 1 (nested) | 0 | sweep |
| `core/AddCategory/add-category.less` | 1 | 0 | sweep |
| `contents/UptodateEditor/UptodateEditor.less` | 1 (nested) | 0 | sweep |
| `blog/userblog/userblog.less` | 1 | 0 | sweep |
| `styling/citizen/citizen-layout.less` | 2 | 2 (unconditional) | sweep; this fixes the light-OS opacity bug |
| `styling/citizen/citizen-pages.less` | 2 | 1 | sweep; drop the "delete if unused" comment |
| `styling/citizen/citizen-forums.less` | 2 | 2 | audit; convert to the helper for consistency |
| `styling/mainpage/Mp.less` | 5 | 5 | audit pairs, convert to the helper |
| `mediawiki/Citizen.less` (`MediaWiki:Citizen.css`) | 2 | 2 | audit only (site CSS page, not a gadget) |

**Skipped:** `styling/movablesitenotice/movablenotice.less` and `core/bottom toolbar/bottom toolbar.less`. Both gadgets are commented out in Gadgets-definition. A one-line note in each file records that they are night-only if revived.

No JavaScript in `src/` reads the theme class (checked with grep for `clientpref-night`, `skin-theme` and `prefers-color-scheme`), so the sweep is CSS-only.

## 5. Verification

1. **Built-CSS parity test** (Jest, next to the existing `built-bundle.test.ts` pattern). After `npm run build`, scan every `dist/**/*.css` for active gadgets. For each rule whose selector contains `.skin-theme-clientpref-night`, require a rule with the same declarations whose selector swaps in `.skin-theme-clientpref-os`, inside `@media (prefers-color-scheme: dark)`. Do the same for day ↔ os-light in `citizen-vars.css`. Fail with the file and selector of each missing twin.
2. **Live parity check, nothing deployed.** In the browser pane, inject the built CSS over `utaite.wiki/wiki/Amatsuki` with the OS emulated dark. Toggle the html class between `-night` and `-os` and diff the computed site-owned custom properties: expect 0 differences (today: 147). Repeat with the OS emulated light against `-day`. Spot-check a ModalBuilder dialog and DocsBrowser under Automatic.
3. **Width re-measure** on `Amatsuki` and `Utaite_Wiki` at 1440, 1920 and 2560px for all three settings. Expected:
   - three distinct content widths at 1920 on both pages;
   - full is flush (container x = 0, no border);
   - standard is unchanged from today.
   - Also check header position left and right (§3.3).
4. `npm run build`, `npm run tests` and `npm run typecheck` all pass.

Deploying with `npm run sync` is not part of this work. The user decides when to push.

## 6. Decision: theme variables stay in the `citizen` gadget

`citizen-vars.css` is already its own page (`MediaWiki:Gadget-citizen-vars.css`) inside the `citizen` styles gadget. A separate gadget would gain nothing:

- Custom properties resolve at computed-value time, and each variable is set once per theme selector, so module load order does not matter.
- Every gadget that consumes the palette runs on Citizen, where `citizen` is a default gadget.

Splitting it out only becomes worthwhile if a second skin, or a gadget meant to run without Citizen, needs the palette. Moving it now would cost a Gadgets-definition edit for no visible change.
