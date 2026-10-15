# Citizen Width Preference and Automatic Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Citizen's width preference (standard / wide / full) work on every page, with "full" going flush to the window. Make the Automatic theme (`skin-theme-clientpref-os`) render exactly like Light or Dark, according to the reader's OS, across all site styling.

**Architecture:**
- The page-panel gutter in `citizen-layout.less` is sized from `max(--width-layout, --width-page)`, and full width zeroes it.
- `citizen-vars.less` turns its day and night palettes into LESS mixins, applied once for the explicit theme and once for Automatic.
- Every other themed rule goes through a file-local `.uw-dark()` / `.uw-light()` helper, which emits the explicit-theme rule plus its Automatic twin. Most rewrites are done by a one-off codemod, and the rest by hand.
- A Jest test compiles every themed LESS file and fails on any rule without an Automatic twin, or on any OS-scheme rule not scoped to Automatic.

**Tech Stack:** LESS 4.4 (vite build, `node_modules/less/bin/lessc`), Jest 29 + ts-jest, Node 24, Git Bash on Windows, the in-app browser for live checks.

**Spec:** `docs/superpowers/specs/2026-10-15-citizen-width-and-auto-theme-design.md`

---

## Ground rules for the executor

- Work on the branch created in Task 0. **Do not push and do not run `npm run sync`.** Deploying to the wiki is the user's decision.
- `git status` shows ` M` on dozens of files whose `git diff` is empty. That is line-ending stat noise from the Windows migration. **Stage only the files each task names.** Never use `git add -A` or `git add .`.
- Four LESS files use CRLF: `userblog.less`, `UptodateEditor.less`, `Skeleton.less` and `citizen-templates.less`. The Edit tool and the codemod both preserve line endings. Do not convert them.
- Scratch files live in `"$TEMP/uw-theme"`, outside the repo. In Git Bash, pass Windows-style paths to `node`/`python` with `cygpath -w`.
- Every commit message ends with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  ```

## File structure

| File | Change | Responsibility |
|---|---|---|
| `src/gadgets/styling/citizen/theme-parity.test.ts` | create | Fails on any Light/Dark rule without an Automatic twin, and on any unscoped OS-scheme rule |
| `src/gadgets/styling/citizen/citizen-vars.less` | modify | Day/night palettes become mixins and are emitted for day, night and both Automatic cases |
| `src/gadgets/styling/citizen/citizen-layout.less` | rewrite | Gutter follows the width preference, full = flush, dark glass via `.uw-dark` |
| `src/gadgets/styling/citizen/citizen-{base,navigation,widgets,pages,templates,forums}.less`, `citizen.less`, `src/gadgets/styling/mainpage/Mp.less` | modify | Themed rules routed through the helpers |
| `src/gadgets/styling/ProfileChips/ProfileChips.less`, `src/gadgets/utility/docsbrowser/DocsBrowser.less`, `src/gadgets/utility/LinkSuggest/LinkSuggest.less`, `src/gadgets/blog/userblog/userblog.less`, `src/gadgets/external/tabs/Tabs.less`, `src/gadgets/core/AddCategory/add-category.less`, `src/gadgets/core/ModalBuilder/ModalBuilder.less`, `src/gadgets/contents/UptodateEditor/UptodateEditor.less` | modify | Same, for the non-citizen gadgets |
| `src/gadgets/styling/movablesitenotice/movablenotice.less`, `src/gadgets/core/bottom toolbar/bottom toolbar.less` | modify | One comment line: night-only, revisit if revived |
| `"$TEMP/uw-theme"/theme-wrap.mjs`, `same.mjs`, `orig/` | scratch | Codemod, a Light/Dark-unchanged checker, and a pristine copy of the sources |

`src/mediawiki/Citizen.less` already has parity and is not touched.

---

### Task 0: Branch and scratch setup

**Files:** none in the repo.

- [ ] **Step 1: Create the branch**

```bash
git switch -c feat/citizen-width-auto-theme
```

Expected: `Switched to a new branch 'feat/citizen-width-auto-theme'`.

- [ ] **Step 2: Snapshot the current sources for the regression check in Task 6**

```bash
rm -rf "$TEMP/uw-theme" && mkdir -p "$TEMP/uw-theme/orig" && git archive HEAD src/gadgets src/mediawiki | tar -x -C "$TEMP/uw-theme/orig" && ls "$TEMP/uw-theme/orig/src"
```

Expected: `gadgets  mediawiki`.

---

### Task 1: Parity test (red)

**Files:**
- Create: `src/gadgets/styling/citizen/theme-parity.test.ts`

- [ ] **Step 1: Write the test**

```ts
/**
 * Every rule written for Citizen's explicit Light/Dark theme must have an
 * identical twin for the Automatic theme (`skin-theme-clientpref-os`) under the
 * matching `prefers-color-scheme` query, and no rule may react to the OS scheme
 * without being scoped to Automatic. See
 * docs/superpowers/specs/2026-10-15-citizen-width-and-auto-theme-design.md.
 *
 * Compiles the LESS sources with the project's own lessc, so it runs without a
 * prior build.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';

const LESSC = path.resolve('node_modules/less/bin/lessc');
const ROOTS = [path.resolve('src/gadgets'), path.resolve('src/mediawiki')];

// Gadgets commented out in Gadgets-definition; they never load, so they are
// exempt until revived.
const SKIP = new Set([
  'src/gadgets/styling/movablesitenotice/movablenotice.less',
  'src/gadgets/core/bottom toolbar/bottom toolbar.less',
]);

interface Rule { ctx: string[]; selectors: string[]; decls: string[] }

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

function parse(css: string): Rule[] {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  const stack: { header: string; decls: string[] }[] = [];
  let buf = '';
  let quote = '';
  let paren = 0;
  for (const ch of css) {
    if (quote) { buf += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === '(') paren++;
    if (ch === ')') paren--;
    if (paren > 0) { buf += ch; continue; }
    if (ch === '{') {
      stack.push({ header: squash(buf), decls: [] });
      buf = '';
    } else if (ch === ';') {
      if (stack.length && squash(buf)) stack[stack.length - 1].decls.push(squash(buf));
      buf = '';
    } else if (ch === '}') {
      const top = stack.pop();
      if (top && squash(buf)) top.decls.push(squash(buf));
      buf = '';
      if (top && !top.header.startsWith('@') && top.decls.length) {
        rules.push({
          ctx: stack.map(s => s.header),
          selectors: top.header.split(',').map(squash),
          decls: [...top.decls].sort(),
        });
      }
    } else {
      buf += ch;
    }
  }
  return rules;
}

const SCHEME = /\(prefers-color-scheme:\s*(dark|light)\)/;

function scheme(ctx: string[]): string | null {
  for (const h of ctx) {
    const m = SCHEME.exec(h);
    if (m) return m[1];
  }
  return null;
}

// The context with the prefers-color-scheme clause removed, so a night rule
// inside `@media (max-width: 767px)` matches its twin inside
// `@media (max-width: 767px) and (prefers-color-scheme: dark)`.
function ctxKey(ctx: string[]): string {
  return ctx
    .map(h => h
      .replace(/\s*and\s*\(prefers-color-scheme:\s*(dark|light)\)/, '')
      .replace(/\(prefers-color-scheme:\s*(dark|light)\)\s*and\s*/, '')
      .replace(/^@media\s*\(prefers-color-scheme:\s*(dark|light)\)$/, ''))
    .filter(Boolean)
    .join(' | ');
}

function lessFiles(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.less'))
    .map(f => path.join(dir, f));
}

const files = ROOTS.flatMap(lessFiles)
  .map(f => path.relative(process.cwd(), f).split(path.sep).join('/'))
  .filter(f => !SKIP.has(f))
  .filter(f => /clientpref-(day|night|os)|prefers-color-scheme/.test(fs.readFileSync(f, 'utf8')));

describe('Automatic theme parity', () => {
  test.each(files)('%s', file => {
    const css = execFileSync(process.execPath, [LESSC, file], { encoding: 'utf8' });
    const rules = parse(css);
    const twins = new Set<string>();
    const problems: string[] = [];

    for (const r of rules) {
      const s = scheme(r.ctx);
      if (!s) continue;
      for (const sel of r.selectors) {
        if (sel.includes('.skin-theme-clientpref-os')) {
          twins.add(`${s}|${ctxKey(r.ctx)}|${sel}|${r.decls.join(';')}`);
        } else {
          problems.push(`OS-scheme rule not scoped to Automatic: ${sel}`);
        }
      }
    }

    for (const r of rules) {
      if (scheme(r.ctx)) continue;
      for (const sel of r.selectors) {
        for (const [cls, s] of [['night', 'dark'], ['day', 'light']] as const) {
          if (!sel.includes(`.skin-theme-clientpref-${cls}`)) continue;
          const want = sel.replace(`.skin-theme-clientpref-${cls}`, '.skin-theme-clientpref-os');
          if (!twins.has(`${s}|${ctxKey(r.ctx)}|${want}|${r.decls.join(';')}`)) {
            problems.push(`no Automatic (${s}) twin for: ${sel}`);
          }
        }
      }
    }

    expect(problems).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it and confirm it fails for the right reasons**

Run: `npx jest src/gadgets/styling/citizen/theme-parity.test.ts 2>&1 | grep -E "Tests:"`

Expected: `Tests:       16 failed, 3 passed, 19 total`. The 3 passing files are `citizen-forums.less`, `Mp.less` and `src/mediawiki/Citizen.less`, which already have hand-written twins.

- [ ] **Step 3: Commit**

```bash
git add src/gadgets/styling/citizen/theme-parity.test.ts
git commit -m "test(citizen): Automatic theme parity check for every themed LESS file

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Palettes written once (`citizen-vars.less`)

**Files:**
- Modify: `src/gadgets/styling/citizen/citizen-vars.less`

- [ ] **Step 1: Turn the day block into a mixin**

Edit `src/gadgets/styling/citizen/citizen-vars.less`. Replace the line (it appears exactly once)

```less
.skin-theme-clientpref-day {
```

with

```less
.uw-palette-day() {
```

- [ ] **Step 2: Turn the night block into a mixin**

Replace the line (exactly once)

```less
.skin-theme-clientpref-night {
```

with

```less
.uw-palette-night() {
```

- [ ] **Step 3: Delete the hand-written Automatic blocks**

Everything from the `AUTO THEME` banner to the end of the file is the stale ~32-variable copy. Truncate the file at that banner:

```bash
node -e "const fs=require('fs');const f='src/gadgets/styling/citizen/citizen-vars.less';const s=fs.readFileSync(f,'utf8');const i=s.indexOf('/* ==========================================================================\n   AUTO THEME');if(i<0)throw new Error('AUTO THEME banner not found');fs.writeFileSync(f,s.slice(0,i));"
```

Expected: no output. `tail -3 src/gadgets/styling/citizen/citizen-vars.less` ends with the night palette's last variable and its closing `}`.

- [ ] **Step 4: Append the theme selectors**

```bash
cat >> src/gadgets/styling/citizen/citizen-vars.less <<'EOF'
/* ==========================================================================
   THEME SELECTORS
   Light and Automatic-on-a-light-OS share one palette; Dark and
   Automatic-on-a-dark-OS share the other. Edit the palettes above, not here.
   ========================================================================== */
.skin-theme-clientpref-day {
  .uw-palette-day();
}
.skin-theme-clientpref-night {
  .uw-palette-night();
}
@media (prefers-color-scheme: light) {
  .skin-theme-clientpref-os {
    .uw-palette-day();
  }
}
@media (prefers-color-scheme: dark) {
  .skin-theme-clientpref-os {
    .uw-palette-night();
  }
}
EOF
```

- [ ] **Step 5: Run the parity test for this file**

Run: `npx jest src/gadgets/styling/citizen/theme-parity.test.ts -t "citizen-vars" 2>&1 | grep -E "✓|✕|Tests:"`

Expected: `✓ src/gadgets/styling/citizen/citizen-vars.less` and `1 passed`.

- [ ] **Step 6: Confirm the six stale values are gone**

```bash
node node_modules/less/bin/lessc src/gadgets/styling/citizen/citizen-vars.less | grep -cE "#28272b|#1a1a1a|2px solid #144694"
```

Expected: `0`. These were the old Automatic-only values listed in spec §4.2.

- [ ] **Step 7: Commit**

```bash
git add src/gadgets/styling/citizen/citizen-vars.less
git commit -m "feat(citizen-vars): one palette per mode, shared by Light/Dark and Automatic

Automatic had ~32 of ~120 variables and six stale values, so it fell back to
Citizen's stock palette (147 computed variables differed from Night).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Width preference and dark glass (`citizen-layout.less`)

**Files:**
- Modify (full rewrite): `src/gadgets/styling/citizen/citizen-layout.less`

- [ ] **Step 1: Replace the file's entire contents with**

```less
// Light/Dark rules go through these helpers so they also apply to Citizen's
// Automatic theme (skin-theme-clientpref-os) when the OS scheme matches.
// Copied per file: a cross-gadget @import breaks the build (commit e05de9f).
// Pass `html` as the second argument to keep an html.-qualified selector.
.uw-dark(@rules; @el: ~'') {
  @{el}.skin-theme-clientpref-night & { @rules(); }
  @media (prefers-color-scheme: dark) {
    @{el}.skin-theme-clientpref-os & { @rules(); }
  }
}

/* [[MediaWiki:Gadget-citizen-layout.css]] */
/*========================================================================================
Section 4: layout
==========================================================================================*/
body {
  background-color: var(--theme-page-background-color);
  /*background-image: var(--background-image);*/
  background-size: cover;
  background-position: center top;
  background-repeat: no-repeat;
  background-attachment: scroll;
}
/* Enable Fixed Background only on Desktop */
@media (min-width: 768px) {
  body {
    background-attachment: fixed;
    background-image: var(--background-image);
    background-size: cover;
    background-position: center top;
    background-repeat: no-repeat;
  }
  /* Side margin of the page panel: at least 5vh, but on wide screens grow so the panel hugs
     the content column (+ the aside when there is one) instead of stretching to the window
     edge with empty tinted gutters. Citizen only widens --width-page on pages with a TOC or
     aside; everywhere else it stays at 1080px, so take the larger of it and --width-layout
     to follow the custom-width preference on every page.
     (-4px = the 1px borders plus a little rounding slack, so the content never shrinks.) */
  .citizen-page-container {
    box-shadow: 0 5px 20px rgba(0, 0, 0, 0.15);
    min-height: 85vh;
    height: auto;
    margin-top: 40px;
    margin-bottom: 40px;
    margin-left: ~"max(5vh, (100% - max(var(--width-layout), var(--width-page)) - 2 * var(--padding-page) - var(--header-size-inline-start, 0px) - var(--header-size-inline-end, 0px) - 4px) / 2)";
    margin-right: ~"max(5vh, (100% - max(var(--width-layout), var(--width-page)) - 2 * var(--padding-page) - var(--header-size-inline-start, 0px) - var(--header-size-inline-end, 0px) - 4px) / 2)";
    background-color: rgba(var(--theme-page-background-color--rgb), 0.6);
    border: 1px solid var(--theme-border-color);
  }
  /* "Full" width: the panel goes flush to the window on every side. Citizen already pads
     .citizen-page-container by the header size, so content never slides under the header. */
  .citizen-feature-custom-width-clientpref-full .citizen-page-container {
    min-height: 100vh;
    margin: 0;
    border: 0;
    box-shadow: none;
  }
}
.citizen-page-header {
  background: none;
}
/* 1. Base State */
.citizen-header,
.mw-body {
  background-color: rgba(var(--glass-background-rgb), var(--opacity-mobile));
  border-right: 1px solid var(--theme-border-color);
  backdrop-filter: none;
  color: var(--glass-text-color);
}
/* 2. Desktop State */
@media (min-width: 768px) {
  .citizen-header,
  .mw-body {
    background-color: rgba(var(--glass-background-rgb), var(--opacity-desktop));
    backdrop-filter: blur(var(--backdrop-blur-strength));
    .uw-dark({
      background-color: rgba(var(--glass-background-rgb), var(--opacity-desktop-dark));
    });
  }
}
/* 3. Link Colors inside Headers */
.citizen-header a,
.citizen-header .citizen-menu__heading {
  color: var(--glass-text-color) !important;
}
/* 4. Menu Cards */
.citizen-menu__card {
  background-color: var(--menu-card-bg);
  border: var(--menu-card-border);
  border-radius: 1em;
  backdrop-filter: none;
}
/* Phones: keep the end of every page clear of the bottom bar + floating page actions,
     and hide the page actions on the Main Page (readers don't need share/edit there). */
@media (max-width: 767px) {
  .citizen-page-container {
    padding-bottom: 7rem;
  }
  .page-Utaite_Wiki .citizen-page-actions {
    display: none;
  }
}
```

What changed: the gutter formula uses `max(var(--width-layout), var(--width-page))`; a new full-width rule is added; and the dark glass opacity goes through `.uw-dark`. The old version applied it to `.skin-theme-clientpref-os` even on a light OS.

- [ ] **Step 2: Run the parity test for this file**

Run: `npx jest src/gadgets/styling/citizen/theme-parity.test.ts -t "citizen-layout" 2>&1 | grep -E "✓|✕|Tests:"`

Expected: `✓ src/gadgets/styling/citizen/citizen-layout.less` and `1 passed`.

- [ ] **Step 3: Check the compiled output**

```bash
node node_modules/less/bin/lessc src/gadgets/styling/citizen/citizen-layout.less | grep -nE "max\(var\(--width-layout\)|clientpref-full|clientpref-os"
```

Expected: two `max(var(--width-layout), var(--width-page))` lines, one `.citizen-feature-custom-width-clientpref-full .citizen-page-container` line, and two `.skin-theme-clientpref-os` selectors (`.citizen-header`, `.mw-body`). Those two must sit inside `@media (min-width: 768px) and (prefers-color-scheme: dark)`.

- [ ] **Step 4: Commit**

```bash
git add src/gadgets/styling/citizen/citizen-layout.less
git commit -m "feat(citizen-layout): width preference on every page, full width goes flush

The gutter was sized from --width-page, which Citizen pins at 1080px on pages
without a TOC (the Main Page among them), so wide/full did nothing there. Full
now drops the gutter, frame and shadow. Dark glass opacity no longer applies to
Automatic on a light OS.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Save the codemod (scratch, not committed)

**Files:**
- Create: `"$TEMP/uw-theme/theme-wrap.mjs"`

- [ ] **Step 1: Write the codemod**

Write this to `"$TEMP/uw-theme/theme-wrap.mjs"`:

```js
// One-off codemod: route Light/Dark theme rules through .uw-light()/.uw-dark()
// so each rule also covers Citizen's Automatic theme. Usage:
//   node theme-wrap.mjs <file.less> [<file.less> ...]
// Converts, per file:
//   1. top-level rules whose every selector line starts with
//      `.skin-theme-clientpref-night|day` or `html.skin-theme-clientpref-night|day`
//      (including the bare `.skin-theme-clientpref-night { ... }` block);
//   2. nested `@{<name>-dark-mode} & { ... }` blocks, removing the
//      `@<name>-dark-mode: ~'.skin-theme-clientpref-night';` definition;
// then prepends the helper mixins the file now uses. Throws on any selector
// group that mixes theme and non-theme selectors so it can be converted by hand.
import fs from 'node:fs';

const DARK = `.uw-dark(@rules; @el: ~'') {
  @{el}.skin-theme-clientpref-night & { @rules(); }
  @media (prefers-color-scheme: dark) {
    @{el}.skin-theme-clientpref-os & { @rules(); }
  }
}
`;
const LIGHT = `.uw-light(@rules; @el: ~'') {
  @{el}.skin-theme-clientpref-day & { @rules(); }
  @media (prefers-color-scheme: light) {
    @{el}.skin-theme-clientpref-os & { @rules(); }
  }
}
`;
const HEADER = `// Light/Dark rules go through these helpers so they also apply to Citizen's
// Automatic theme (skin-theme-clientpref-os) when the OS scheme matches.
// Copied per file: a cross-gadget @import breaks the build (commit e05de9f).
// Pass \`html\` as the second argument to keep an html.-qualified selector.
`;

const THEME_LINE = /^(html)?\.skin-theme-clientpref-(night|day)(?=[\s,{])/;

function wrapTopLevel(src, file) {
  const lines = src.split('\n');
  const out = [];
  let count = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = THEME_LINE.exec(lines[i]);
    if (!m) { out.push(lines[i]); continue; }
    const html = m[1] === 'html';
    const theme = m[2];
    // Selector group: up to and including the line holding '{'.
    let j = i;
    while (!lines[j].includes('{')) j++;
    const group = lines.slice(i, j + 1);
    const prefix = `${html ? 'html' : ''}.skin-theme-clientpref-${theme}`;
    for (const [k, l] of group.entries()) {
      for (const part of l.split('{')[0].split(',')) {
        if (part.trim() && !part.trim().startsWith(prefix)) {
          throw new Error(`${file}:${i + k + 1}: mixed selector group, convert by hand: ${l}`);
        }
      }
    }
    const strip = s => s.split(',').map(p => p.trim().startsWith(prefix) ? p.trim().slice(prefix.length).trim() : p.trim()).join(', ');
    const call = theme === 'night' ? '.uw-dark' : '.uw-light';
    const close = html ? '}; html);' : '});';
    const lastLine = group[group.length - 1];
    const braceAt = lastLine.indexOf('{');
    const selectorTexts = group
      .map((l, k) => strip((k === group.length - 1 ? l.slice(0, braceAt) : l).replace(/,\s*$/, '')))
      .filter(Boolean);
    const isBare = selectorTexts.length === 0 || (selectorTexts.length === 1 && selectorTexts[0] === '');
    const afterBrace = lastLine.slice(braceAt + 1);

    // Body: until the first column-0 '}' (or the same line for one-liners).
    let body;
    let end;
    if (afterBrace.trim().endsWith('}')) {
      body = [afterBrace.trim().replace(/\}$/, '').trim()].filter(Boolean);
      end = j;
    } else {
      end = j + 1;
      while (end < lines.length && lines[end].replace(/\r$/, '') !== '}') end++;
      if (end === lines.length) throw new Error(`${file}:${i + 1}: no closing '}' at column 0`);
      body = lines.slice(j + 1, end);
    }
    const unit = (body.find(l => /^\s+\S/.test(l)) || '  ').match(/^\s+/)[0];

    out.push(`${call}({`);
    if (isBare) {
      out.push(...body);
    } else {
      selectorTexts.forEach((s, k) => out.push(`${unit}${s}${k === selectorTexts.length - 1 ? ' {' : ','}`));
      out.push(...body.map(l => (l.trim() ? unit + (/^\s/.test(l) ? l : unit + l) : l)));
      out.push(`${unit}}`);
    }
    out.push(close);
    count++;
    i = end;
  }
  return { src: out.join('\n'), count };
}

function matchClose(s, from) {
  let depth = 1;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    const n = s[i + 1];
    if (c === '/' && n === '/') { i = s.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = s.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'") { i = s.indexOf(c, i + 1); continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  throw new Error('unbalanced braces');
}

function wrapNested(src, file) {
  const def = /^@([\w-]+-dark-mode): ~'\.skin-theme-clientpref-night';\r?\n/m.exec(src);
  if (!def) return { src, count: 0 };
  const name = def[1];
  src = src.slice(0, def.index) + src.slice(def.index + def[0].length);
  const open = `@{${name}} & {`;
  let count = 0;
  for (let at = src.lastIndexOf(open); at >= 0; at = at > 0 ? src.lastIndexOf(open, at - 1) : -1) {
    const close = matchClose(src, at + open.length);
    src = src.slice(0, at) + '.uw-dark({' + src.slice(at + open.length, close) + '});' + src.slice(close + 1);
    count++;
  }
  if (src.includes(`@{${name}}`)) throw new Error(`${file}: unconverted @{${name}} left`);
  return { src, count };
}

for (const file of process.argv.slice(2)) {
  const raw = fs.readFileSync(file, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  let src = raw.replace(/\r\n/g, '\n');
  const a = wrapTopLevel(src, file);
  const b = wrapNested(a.src, file);
  src = b.src;
  const needDark = src.includes('.uw-dark({') && !src.includes('.uw-dark(@rules');
  const needLight = src.includes('.uw-light({') && !src.includes('.uw-light(@rules');
  if (needDark || needLight) {
    src = HEADER + (needDark ? DARK : '') + (needLight ? LIGHT : '') + '\n' + src;
  }
  fs.writeFileSync(file, eol === '\n' ? src : src.replace(/\n/g, eol));
  console.log(`${file}: ${a.count} top-level, ${b.count} nested`);
}
```

- [ ] **Step 2: Write the Light/Dark-unchanged checker**

Write this to `"$TEMP/uw-theme/same.mjs"`. It compiles each file twice (pristine copy vs working tree), ignores everything inside `prefers-color-scheme` queries, and reports any rule that differs. In other words, it proves Light and Dark output did not change.

```js
import { execFileSync } from 'node:child_process';
const [lessc, orig, conv, ...files] = process.argv.slice(2);
const squash = s => s.replace(/\s+/g, ' ').trim();
function parse(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = []; const st = []; let b = '', q = '', p = 0;
  for (const ch of css) {
    if (q) { b += ch; if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; b += ch; continue; }
    if (ch === '(') p++; if (ch === ')') p--;
    if (p > 0) { b += ch; continue; }
    if (ch === '{') { st.push({ h: squash(b), d: [] }); b = ''; }
    else if (ch === ';') { if (st.length && squash(b)) st[st.length - 1].d.push(squash(b)); b = ''; }
    else if (ch === '}') {
      const t = st.pop(); if (t && squash(b)) t.d.push(squash(b)); b = '';
      if (t && !t.h.startsWith('@') && t.d.length) {
        const ctx = st.map(s => s.h).join(' | ');
        if (/prefers-color-scheme/.test(ctx)) continue;
        for (const sel of t.h.split(',')) out.push(ctx + ' || ' + squash(sel) + ' || ' + [...t.d].sort().join(';'));
      }
    } else b += ch;
  }
  return out.sort();
}
for (const f of files) {
  const a = parse(execFileSync(process.execPath, [lessc, orig + '/' + f], { encoding: 'utf8' }));
  const b = parse(execFileSync(process.execPath, [lessc, conv + '/' + f], { encoding: 'utf8' }));
  const A = new Set(a), B = new Set(b);
  const gone = a.filter(x => !B.has(x)), added = b.filter(x => !A.has(x));
  console.log((gone.length || added.length ? 'DIFF ' : 'same ') + f);
  gone.forEach(x => console.log('   - ' + x.slice(0, 200)));
  added.forEach(x => console.log('   + ' + x.slice(0, 200)));
}
```

- [ ] **Step 3: Smoke-test the codemod on a scratch copy**

```bash
cp src/gadgets/blog/userblog/userblog.less "$TEMP/uw-theme/smoke.less" && node "$(cygpath -w "$TEMP/uw-theme/theme-wrap.mjs")" "$(cygpath -w "$TEMP/uw-theme/smoke.less")" && node node_modules/less/bin/lessc "$(cygpath -w "$TEMP/uw-theme/smoke.less")" | grep -A2 "clientpref-os"
```

Expected: `...smoke.less: 1 top-level, 0 nested`, then a `.skin-theme-clientpref-os .blog-card:hover` rule inside `@media (prefers-color-scheme: dark)`.

---

### Task 5: Citizen styling sweep

**Files:**
- Modify: `src/gadgets/styling/citizen/citizen-base.less`, `citizen.less`, `citizen-navigation.less`, `citizen-widgets.less`, `citizen-pages.less`, `citizen-templates.less`, `citizen-forums.less`
- Modify: `src/gadgets/styling/mainpage/Mp.less`

Hand edits come first, for the patterns the codemod refuses or must not see. Then the codemod runs.

- [ ] **Step 1: `citizen-pages.less`: delete the hand-written Automatic twin**

Delete exactly this block (the codemod regenerates it from the night rule above it):

```less
/* optional: covers the "match OS" theme setting. delete if unused. */
@media (prefers-color-scheme: dark) {
  .skin-theme-clientpref-os .np {
    --np-ink: #f2f2f7;
    --np-ink-hover: #d5d5de;
    --np-on-ink: #16161a;
  }
}
```

- [ ] **Step 2: `Mp.less`: delete the hand-written Automatic twins**

Delete exactly this block at the end of the file:

```less
@media (prefers-color-scheme: dark) {
  .skin-theme-clientpref-os .mp-scroll-box,
  .skin-theme-clientpref-os .mp-related-wikis {
    background: rgba(255, 255, 255, 0.03);
    border-color: rgba(255, 255, 255, 0.12);
  }
  .skin-theme-clientpref-os .mp-related-group-label,
  .skin-theme-clientpref-os .mp-section-head,
  .skin-theme-clientpref-os .mp-side-head {
    border-bottom-color: rgba(255, 255, 255, 0.12);
  }
}
```

- [ ] **Step 3: `citizen-forums.less`: route the dark variables through a mixin**

The selector group `.skin-theme-clientpref-night, [data-theme="dark"]` mixes a theme class with another selector, so the codemod refuses it.

(a) Replace

```less
.skin-theme-clientpref-night,
[data-theme="dark"] {
```

with

```less
.forum-dark-vars() {
```

(b) Delete the comment line `/* Citizen "Automatic" theme following a dark OS setting */`, and the whole `@media (prefers-color-scheme: dark) { .skin-theme-clientpref-os { … } }` block right after it. That block repeats the same 20 `--forum-*` variables and ends at the `}` / `}` pair just before `/* -----… Forum Header / Breadcrumb`. In their place, put:

```less
.uw-dark({
  .forum-dark-vars();
});
[data-theme="dark"] {
  .forum-dark-vars();
}
```

(c) Delete exactly this block (the codemod regenerates it from the night rule above it):

```less
@media (prefers-color-scheme: dark) {
  .skin-theme-clientpref-os .forum-error {
    background: rgba(239, 68, 68, 0.1);
    border-color: rgba(239, 68, 68, 0.3);
  }
}
```

- [ ] **Step 4: `citizen-templates.less`: scope the two bare OS-scheme blocks**

These follow the OS even for readers who explicitly picked Light or Dark. Replace

```less
@media (prefers-color-scheme: dark) {
    .n-notice::before { opacity: 0.15; }
}
```

with

```less
.uw-dark({
    .n-notice::before { opacity: 0.15; }
});
```

and replace

```less
@media (prefers-color-scheme: dark) {
    .portable-infobox.pi-theme-utaite-infobox {
        border-color: #4a4a4a;
    }
    
    // .portable-infobox.pi-theme-utaite-infobox .pi-secondary-background {

    // }
    
    .portable-infobox.pi-theme-utaite-infobox .pi-border-color {
        border-color: #4a4a4a !important;
    }
}
```

with

```less
.uw-dark({
    .portable-infobox.pi-theme-utaite-infobox {
        border-color: #4a4a4a;
    }

    .portable-infobox.pi-theme-utaite-infobox .pi-border-color {
        border-color: #4a4a4a !important;
    }
});
```

(This file is CRLF. The Edit tool keeps that.)

- [ ] **Step 5: Run the codemod on the eight files**

```bash
node "$(cygpath -w "$TEMP/uw-theme/theme-wrap.mjs")" src/gadgets/styling/citizen/citizen-base.less src/gadgets/styling/citizen/citizen.less src/gadgets/styling/citizen/citizen-navigation.less src/gadgets/styling/citizen/citizen-widgets.less src/gadgets/styling/citizen/citizen-pages.less src/gadgets/styling/citizen/citizen-templates.less src/gadgets/styling/citizen/citizen-forums.less src/gadgets/styling/mainpage/Mp.less
```

Expected, exactly:

```
src/gadgets/styling/citizen/citizen-base.less: 1 top-level, 0 nested
src/gadgets/styling/citizen/citizen.less: 2 top-level, 0 nested
src/gadgets/styling/citizen/citizen-navigation.less: 3 top-level, 0 nested
src/gadgets/styling/citizen/citizen-widgets.less: 4 top-level, 0 nested
src/gadgets/styling/citizen/citizen-pages.less: 2 top-level, 0 nested
src/gadgets/styling/citizen/citizen-templates.less: 2 top-level, 0 nested
src/gadgets/styling/citizen/citizen-forums.less: 1 top-level, 0 nested
src/gadgets/styling/mainpage/Mp.less: 3 top-level, 0 nested
```

If it throws `mixed selector group`, a hand edit above was missed. Fix it with `git checkout -- <file>`, redo that file's hand edit, and rerun.

- [ ] **Step 6: Run the parity test for these files**

Run: `npx jest src/gadgets/styling/citizen/theme-parity.test.ts -t "citizen-(base|navigation|widgets|pages|templates|forums)|citizen\.less|Mp\.less" 2>&1 | grep -E "✓|✕|Tests:"`

Expected: 8 `✓` lines and `8 passed`.

- [ ] **Step 7: Prove Light/Dark output is unchanged except where intended**

```bash
node "$(cygpath -w "$TEMP/uw-theme/same.mjs")" "$(cygpath -w node_modules/less/bin/lessc)" "$(cygpath -w "$TEMP/uw-theme/orig")" "$(cygpath -w .)" src/gadgets/styling/citizen/citizen-base.less src/gadgets/styling/citizen/citizen.less src/gadgets/styling/citizen/citizen-navigation.less src/gadgets/styling/citizen/citizen-widgets.less src/gadgets/styling/citizen/citizen-pages.less src/gadgets/styling/citizen/citizen-templates.less src/gadgets/styling/citizen/citizen-forums.less src/gadgets/styling/mainpage/Mp.less
```

Expected: `same` for every file except `citizen-templates.less`. That file shows exactly three `+` lines and no `-` lines. They are the intended fix: Dark-theme readers now get the notice opacity and the infobox borders.

```
   +  || .skin-theme-clientpref-night .n-notice::before || opacity: 0.15
   +  || .skin-theme-clientpref-night .portable-infobox.pi-theme-utaite-infobox .pi-border-color || border-color: #4a4a4a !important
   +  || .skin-theme-clientpref-night .portable-infobox.pi-theme-utaite-infobox || border-color: #4a4a4a
```

- [ ] **Step 8: Read the diff once**

Run: `git diff --stat -- src/gadgets/styling/citizen src/gadgets/styling/mainpage`, then skim `git diff -- src/gadgets/styling/citizen/citizen.less src/gadgets/styling/citizen/citizen-templates.less`.

Expected: in `citizen.less` and the templates signature rules, `html.`-prefixed rules became `.uw-light({ … }; html);` and `.uw-dark({ … }; html);`. Each file starts with the helper header.

- [ ] **Step 9: Commit**

```bash
git add src/gadgets/styling/citizen/citizen-base.less src/gadgets/styling/citizen/citizen.less src/gadgets/styling/citizen/citizen-navigation.less src/gadgets/styling/citizen/citizen-widgets.less src/gadgets/styling/citizen/citizen-pages.less src/gadgets/styling/citizen/citizen-templates.less src/gadgets/styling/citizen/citizen-forums.less src/gadgets/styling/mainpage/Mp.less
git commit -m "feat(citizen): Automatic theme matches Light/Dark across the citizen styles

Themed rules go through file-local .uw-dark()/.uw-light() helpers that also
emit the Automatic twin. citizen-templates had two bare prefers-color-scheme
blocks that followed the OS even for readers who picked Light or Dark; they
are now scoped to the Dark theme and Automatic-on-dark.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Gadget sweep

**Files:**
- Modify: `src/gadgets/styling/ProfileChips/ProfileChips.less`, `src/gadgets/utility/docsbrowser/DocsBrowser.less`, `src/gadgets/utility/LinkSuggest/LinkSuggest.less`, `src/gadgets/blog/userblog/userblog.less`, `src/gadgets/external/tabs/Tabs.less`, `src/gadgets/core/AddCategory/add-category.less`, `src/gadgets/core/ModalBuilder/ModalBuilder.less`, `src/gadgets/contents/UptodateEditor/UptodateEditor.less`

- [ ] **Step 1: `LinkSuggest.less`: drop the unconditional Automatic selector**

The chip rule applies to Automatic even on a light OS. Replace

```less
.skin-theme-clientpref-night .linksuggest-chip,
.skin-theme-clientpref-os .linksuggest-chip {
```

with

```less
.skin-theme-clientpref-night .linksuggest-chip {
```

- [ ] **Step 2: `Tabs.less`: route both palettes through mixins**

The groups also carry `.theme-fandommobile-*` selectors, so the codemod refuses them.

(a) Replace

```less
/* Define Colors for Dark Theme */
.skin-theme-clientpref-night .custom-tabs, .theme-fandommobile-dark .custom-tabs {
```

with

```less
/* Define Colors for Dark Theme */
.tabs-dark-vars() {
```

(b) Replace (the dark block's last line and closing brace; the text is unique)

```less
	--tertiary-tabs-inactive-hover-color: #48549a;
}
```

with

```less
	--tertiary-tabs-inactive-hover-color: #48549a;
}
.uw-dark({
	.custom-tabs { .tabs-dark-vars(); }
});
.theme-fandommobile-dark .custom-tabs { .tabs-dark-vars(); }
```

(c) Replace

```less
/* Define Colors for Light Theme */
.skin-theme-clientpref-day .custom-tabs, .theme-fandommobile-light .custom-tabs {
```

with

```less
/* Define Colors for Light Theme */
.tabs-light-vars() {
```

(d) Replace

```less
	--tertiary-tabs-inactive-hover-color: #afacba;
}
```

with

```less
	--tertiary-tabs-inactive-hover-color: #afacba;
}
.uw-light({
	.custom-tabs { .tabs-light-vars(); }
});
.theme-fandommobile-light .custom-tabs { .tabs-light-vars(); }
```

- [ ] **Step 3: Run the codemod on the eight files**

```bash
node "$(cygpath -w "$TEMP/uw-theme/theme-wrap.mjs")" src/gadgets/styling/ProfileChips/ProfileChips.less src/gadgets/utility/docsbrowser/DocsBrowser.less src/gadgets/utility/LinkSuggest/LinkSuggest.less src/gadgets/blog/userblog/userblog.less src/gadgets/external/tabs/Tabs.less src/gadgets/core/AddCategory/add-category.less src/gadgets/core/ModalBuilder/ModalBuilder.less src/gadgets/contents/UptodateEditor/UptodateEditor.less
```

Expected, exactly:

```
src/gadgets/styling/ProfileChips/ProfileChips.less: 3 top-level, 0 nested
src/gadgets/utility/docsbrowser/DocsBrowser.less: 7 top-level, 0 nested
src/gadgets/utility/LinkSuggest/LinkSuggest.less: 20 top-level, 0 nested
src/gadgets/blog/userblog/userblog.less: 1 top-level, 0 nested
src/gadgets/external/tabs/Tabs.less: 0 top-level, 0 nested
src/gadgets/core/AddCategory/add-category.less: 2 top-level, 0 nested
src/gadgets/core/ModalBuilder/ModalBuilder.less: 0 top-level, 22 nested
src/gadgets/contents/UptodateEditor/UptodateEditor.less: 0 top-level, 11 nested
```

(Tabs converts nothing itself; the run only prepends the helpers its hand edits use.)

- [ ] **Step 4: Run the whole parity test**

Run: `npx jest src/gadgets/styling/citizen/theme-parity.test.ts 2>&1 | grep -E "✕|Tests:"`

Expected: no `✕` lines and `Tests:       19 passed, 19 total`.

- [ ] **Step 5: Prove Light/Dark output is unchanged except where intended**

```bash
node "$(cygpath -w "$TEMP/uw-theme/same.mjs")" "$(cygpath -w node_modules/less/bin/lessc)" "$(cygpath -w "$TEMP/uw-theme/orig")" "$(cygpath -w .)" src/gadgets/styling/ProfileChips/ProfileChips.less src/gadgets/utility/docsbrowser/DocsBrowser.less src/gadgets/utility/LinkSuggest/LinkSuggest.less src/gadgets/blog/userblog/userblog.less src/gadgets/external/tabs/Tabs.less src/gadgets/core/AddCategory/add-category.less src/gadgets/core/ModalBuilder/ModalBuilder.less src/gadgets/contents/UptodateEditor/UptodateEditor.less
```

Expected: `same` for every file except `LinkSuggest.less`, which shows exactly one line:

```
   -  || .skin-theme-clientpref-os .linksuggest-chip || filter: none
```

That is the unconditional Automatic rule removed in Step 1; it now lives inside the dark-OS query.

- [ ] **Step 6: Commit**

```bash
git add src/gadgets/styling/ProfileChips/ProfileChips.less src/gadgets/utility/docsbrowser/DocsBrowser.less src/gadgets/utility/LinkSuggest/LinkSuggest.less src/gadgets/blog/userblog/userblog.less src/gadgets/external/tabs/Tabs.less src/gadgets/core/AddCategory/add-category.less src/gadgets/core/ModalBuilder/ModalBuilder.less src/gadgets/contents/UptodateEditor/UptodateEditor.less
git commit -m "feat(gadgets): Automatic theme matches Light/Dark in every themed gadget

ModalBuilder, UptodateEditor, AddCategory, DocsBrowser, LinkSuggest,
ProfileChips, Tabs and userblog only styled the explicit themes, so Automatic
readers got light dialogs and chips on a dark OS.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Mark the inactive night-only gadgets

**Files:**
- Modify: `src/gadgets/styling/movablesitenotice/movablenotice.less`, `src/gadgets/core/bottom toolbar/bottom toolbar.less`

- [ ] **Step 1: Add one comment line at the top of each file**

Prepend to both files:

```less
// Inactive (commented out in Gadgets-definition). Its theme rules cover Light/Dark only; route them through .uw-dark()/.uw-light() if it is revived (see theme-parity.test.ts).
```

- [ ] **Step 2: Confirm both still compile**

```bash
node node_modules/less/bin/lessc src/gadgets/styling/movablesitenotice/movablenotice.less > /dev/null && node node_modules/less/bin/lessc "src/gadgets/core/bottom toolbar/bottom toolbar.less" > /dev/null && echo ok
```

Expected: `ok`.

- [ ] **Step 3: Commit**

```bash
git add src/gadgets/styling/movablesitenotice/movablenotice.less "src/gadgets/core/bottom toolbar/bottom toolbar.less"
git commit -m "chore: note the inactive gadgets that are still Light/Dark-only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Build, full tests, typecheck

**Files:** none.

- [ ] **Step 1: Build**

Run: `npm run build 2>&1 | tail -5`

Expected: vite finishes without errors. Then confirm the Automatic twins reached the build:

```bash
for f in dist/gadgets/styling/citizen/citizen-vars.css dist/gadgets/styling/citizen/citizen-layout.css dist/gadgets/core/ModalBuilder/ModalBuilder.css; do echo "$f $(grep -o 'skin-theme-clientpref-os' "$f" | wc -l)"; done
```

Expected: `citizen-vars.css 2`, `citizen-layout.css 2`, and `ModalBuilder.css` at least `22`. This counts occurrences rather than lines, so minified output doesn't skew it.

- [ ] **Step 2: Full test suite**

Run: `npm run tests 2>&1 | grep -E "Tests:|Test Suites:"`

Expected: every suite passes, including `theme-parity.test.ts` with 19 tests.

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`

Expected: exits 0 with no errors.

---

### Task 9: Live verification in the browser (nothing deployed)

**Files:** none. This uses the in-app browser against `https://utaite.wiki`, injecting the **built** CSS over the live gadget CSS. Later rules win at equal specificity, and the new vars file sets every variable for all four theme cases.

- [ ] **Step 1: Generate the injection snippet**

```bash
node -e "const fs=require('fs');const css=['citizen-vars','citizen-layout'].map(n=>fs.readFileSync('dist/gadgets/styling/citizen/'+n+'.css','utf8')).join('\n');fs.writeFileSync(process.argv[1],'(()=>{document.querySelectorAll(\"style[data-uw-test]\").forEach(e=>e.remove());const s=document.createElement(\"style\");s.dataset.uwTest=\"\";s.textContent='+JSON.stringify(css)+';document.head.append(s);return s.textContent.length})()');" "$(cygpath -w "$TEMP/uw-theme/inject.js")" && wc -c "$TEMP/uw-theme/inject.js"
```

Expected: a byte count (roughly 20–40 KB). Read the file. Its contents are the `text` for the `javascript_tool` calls below.

- [ ] **Step 2: Automatic = Night on a dark OS**

1. `resize_window` with width 1920, height 1080, colorScheme `dark`.
2. `navigate` to `https://utaite.wiki/wiki/Amatsuki`.
3. `javascript_tool` with the contents of `inject.js`. Expected: a positive number.
4. `javascript_tool` with:

```js
const h=document.documentElement;
const names=new Set(); for(const s of document.styleSheets){try{for(const r of s.cssRules){const t=r.cssText; if(/clientpref-night/.test(t)){(t.match(/--[\w-]+(?=:)/g)||[]).forEach(n=>names.add(n));}}}catch(e){}}
const read=()=>{const cs=getComputedStyle(h);return Object.fromEntries([...names].map(n=>[n,cs.getPropertyValue(n).trim()]))};
const set=t=>{h.className=h.className.replace(/skin-theme-clientpref-(night|day|os)/,'skin-theme-clientpref-'+t)};
const before=h.className.match(/skin-theme-clientpref-(night|day|os)/)[1];
set('night'); const N=read(); set('os'); const O=read(); set(before);
const diff=Object.keys(N).filter(k=>N[k]!==O[k]);
({checked:names.size, differing:diff.length, sample:diff.slice(0,20).map(k=>k+': night='+N[k]+' | auto='+O[k])})
```

Expected: `differing: 0` (it was 147 before this work). Any remaining entry must be a Citizen-core token rather than one defined in `citizen-vars.less`. Report each one.

- [ ] **Step 3: Automatic = Day on a light OS**

`resize_window` with colorScheme `light`, reload the page, run `inject.js` again, then run:

```js
const h=document.documentElement;
const names=new Set(); for(const s of document.styleSheets){try{for(const r of s.cssRules){const t=r.cssText; if(/clientpref-day/.test(t)){(t.match(/--[\w-]+(?=:)/g)||[]).forEach(n=>names.add(n));}}}catch(e){}}
const read=()=>{const cs=getComputedStyle(h);return Object.fromEntries([...names].map(n=>[n,cs.getPropertyValue(n).trim()]))};
const set=t=>{h.className=h.className.replace(/skin-theme-clientpref-(night|day|os)/,'skin-theme-clientpref-'+t)};
const before=h.className.match(/skin-theme-clientpref-(night|day|os)/)[1];
set('day'); const D=read(); set('os'); const O=read(); set(before);
const diff=Object.keys(D).filter(k=>D[k]!==O[k]);
({checked:names.size, differing:diff.length, sample:diff.slice(0,20).map(k=>k+': day='+D[k]+' | auto='+O[k])})
```

Expected: `differing: 0`, with the same rule about Citizen-core tokens as Step 2.

- [ ] **Step 4: Width measurements**

For each URL `https://utaite.wiki/wiki/Amatsuki` and `https://utaite.wiki/wiki/Utaite_Wiki`, at widths 1440, 1920 and 2560 (height 1080, colorScheme `dark`), navigate, run `inject.js`, then run:

```js
const h=document.documentElement; const pc=document.querySelector('.citizen-page-container');
const q=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return Math.round(r.x)+'+'+Math.round(r.width)};
const before=h.className.match(/citizen-feature-custom-width-clientpref-\w+/)[0];
const out={vw:innerWidth};
for (const w of ['standard','wide','full']) { h.className=h.className.replace(/citizen-feature-custom-width-clientpref-\w+/,'citizen-feature-custom-width-clientpref-'+w); const cs=getComputedStyle(pc); out[w]={container:q('.citizen-page-container'), content:q('.citizen-body'), border:cs.borderLeftWidth, shadow:cs.boxShadow!=='none'}; }
h.className=h.className.replace(/citizen-feature-custom-width-clientpref-\w+/,before);
out
```

Expected at 1920:
- **Standard:** content width 1080 on both pages, the same as before this work.
- **Wide:** content 1600 on `Utaite_Wiki` (it was 1081). On `Amatsuki` the content stays 1470, the most that fits beside the TOC within the 5vh gutter.
- **Full:** container `0+<viewport minus scrollbar>`, border `0px`, shadow `false`, and content wider than wide on both pages.

At 2560 the three widths are distinct on both pages. Record all numbers in the task report.

- [ ] **Step 5: Header positions with full width**

On `Amatsuki` at 1920 with `inject.js` applied, run `scrollTo(0,0)`. Then switch to full width and cycle the header position. The snippet only edits classes on `<html>` and restores the top header at the end.

```js
const h=document.documentElement; h.className=h.className.replace(/citizen-feature-custom-width-clientpref-\w+/,'citizen-feature-custom-width-clientpref-full');
const res={}; for (const p of ['top','left','right']) { h.className=h.className.replace(/citizen-header-position-(top|left|right)\b/,'citizen-header-position-'+p); const hd=document.querySelector('.citizen-header').getBoundingClientRect(); const c=document.querySelector('.citizen-body').getBoundingClientRect(); res[p]={header:[Math.round(hd.left),Math.round(hd.right),Math.round(hd.bottom)], content:[Math.round(c.left),Math.round(c.right),Math.round(c.top)]}; }
h.className=h.className.replace(/citizen-header-position-(left|right)\b/,'citizen-header-position-top'); res
```

Expected: with `left`, content.left ≥ header.right; with `right`, content.right ≤ header.left; with `top`, content.top ≥ header.bottom. Take one screenshot at full width with the header on top for the report.

- [ ] **Step 6: Reset the browser**

`resize_window` with preset `desktop`, then reload the page so the injected styles are gone.

---

### Task 10: Clean up and hand back

- [ ] **Step 1: Remove the scratch directory**

```bash
rm -rf "$TEMP/uw-theme"
```

- [ ] **Step 2: Summarize for the user**

Report:
- the commits on `feat/citizen-width-auto-theme`;
- the before/after numbers from Task 9 (the variable diff, 147 → 0, and the width table);
- the two intended behaviour changes (citizen-templates now scoped; the LinkSuggest chip rule);
- that nothing was pushed or synced.

Then offer the next steps: merging to `main`, and deploying with `npm run sync` (which needs the bot's JS/CSS grant on the wiki). Both are the user's call.
