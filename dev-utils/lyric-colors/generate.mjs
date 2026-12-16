#!/usr/bin/env node
/**
 * Generate everything color-coded lyrics need, for every group config in this folder.
 *
 * Usage: node dev-utils/lyric-colors/generate.mjs
 *
 * One JSON file per group (see sixfonia.json). For each group it writes:
 *  - wiki/templates/UtaiteUnit/group/<GROUP>/styles.css.css
 *      → Template:UtaiteUnit/group/<GROUP>/styles.css, the TemplateStyles sheet
 *  - wiki/modules/ColorCodedLyrics/data/<GROUP>.lua
 *      → Module:ColorCodedLyrics/data/<GROUP>, member names, icons and classes
 * and, from all groups together:
 *  - src/gadgets/styling/citizen/citizen-lyrics.less
 *      → MediaWiki:Gadget-citizen-lyrics.css, the gradient-text rule for every
 *        group's part class (TemplateStyles can't do background-clip: text)
 * Then save the wiki pages and sync the gadget.
 *
 * Song pages mark each sung part with the group's part class plus one class per
 * singer, e.g. <div class="sxfn lan suchi">…</div>. The sheet gives:
 *  - a solo part: that member's color
 *  - a part with no member class, or with every member: the skin's main text
 *    color (near-black in Light, near-white in Dark)
 *  - any other combination: --lyric-gradient, running through the singers in the
 *    config's member order whatever order the classes are written in. `color`
 *    stays the first singer's, which is what shows if the gadget is missing.
 *
 * Every combination gets its own rule and none needs :not(): a part with more
 * singers matches a selector with more classes, which outranks the smaller
 * combinations it also matches. An alias goes through :is(), which counts as
 * one class, so aliases don't change that.
 *
 * A config with "solo": true (solo.json) lists solo utaite instead of a group's
 * members: every utaite is one "member" of it, so they all share one data
 * module and one sheet. Its sheet has one color per utaite and no combinations,
 * which would grow too fast with many utaite; a solo song is sung by one.
 *
 * Dark-theme colors are the member color mixed toward white in OKLab, just far
 * enough to reach 4.5:1 against the Dark page background; light-dark() picks
 * between the two, following the color-scheme Citizen sets for its theme. A
 * member can set its own instead with "dark" (e.g. a white singer: "color":
 * "#000000", "dark": "#ffffff").
 * The member color variables are also defined on .ccl-<part>, the class
 * Module:ColorCodedLyrics puts on its legend and data block.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const HERE = 'dev-utils/lyric-colors';
const GADGET_RULE = 'src/gadgets/styling/citizen/citizen-lyrics.less';

// ---- color math (sRGB <-> OKLab, WCAG contrast) ----
const hexToRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const rgbToHex = c => '#' + c.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const toLin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLin = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
function rgbToOklab(rgb) {
  const [r, g, b] = rgb.map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function oklabToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(fromLin);
}
const luminance = rgb => {
  const [r, g, b] = rgb.map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (x, y) => {
  const [a, b] = [luminance(hexToRgb(x)), luminance(hexToRgb(y))].sort((p, q) => q - p);
  return (a + 0.05) / (b + 0.05);
};
function towardWhite(hex, t) {
  const c = rgbToOklab(hexToRgb(hex));
  const w = rgbToOklab([1, 1, 1]);
  return rgbToHex(oklabToRgb(c.map((v, i) => v + (w[i] - v) * t)));
}
function darkVariant(hex, background) {
  for (let t = 0; t <= 1; t += 0.01) {
    const out = towardWhite(hex, t);
    if (contrast(out, background) >= 4.5) return out;
  }
  return '#ffffff';
}

// ---- TemplateStyles sheet ----
function sheet(config, configPath) {
  const { partClass: part, members } = config;
  const v = m => `--${part}-${m.key}`;
  const sel = m => (m.aliases?.length ? `:is(.${[m.key, ...m.aliases].join(', .')})` : `.${m.key}`);
  const combo = ms => `.${part}` + ms.map(sel).join('');

  const classes = members.map(m => [m.key, ...(m.aliases || [])].join('/') + ` (${m.name})`).join(', ');
  const lines = config.solo ? [
    `/* Lyric colors for solo utaite. Generated by ${HERE}/generate.mjs`,
    `   from ${configPath}; edit the config and regenerate, not this page.`,
    `   Usage: |- class="${part} ${members[0]?.key ?? 'utaite'}" on a page with {{ColorCodedLyrics|solo=yes}}.` +
      (members.length ? ` Classes: ${classes}.` : ' No utaite listed yet.'),
    `   Loaded by {{ColorCodedLyrics|solo=yes}}; gradient text needs MediaWiki:Gadget-citizen-lyrics.css. */`,
    '',
  ] : [
    `/* Lyric part colors for ${config.group}. Generated by ${HERE}/generate.mjs`,
    `   from ${configPath}; edit the config and regenerate, not this page.`,
    `   Usage: <div class="${part} ${members[0].key} ${members[1].key}">…</div>. Classes: ` +
      classes + '.',
    `   Loaded by {{ColorCodedLyrics}}; gradient text needs MediaWiki:Gadget-citizen-lyrics.css. */`,
    '',
  ];
  const report = [];
  const decl = [];
  for (const m of members) {
    const dark = m.dark ?? darkVariant(m.color, config.background.dark);
    decl.push(`\t${v(m)}: light-dark(${m.color}, ${dark});`);
    report.push({
      group: config.group,
      member: m.name,
      light: m.color,
      'light contrast': contrast(m.color, config.background.light).toFixed(2),
      dark,
      'dark contrast': contrast(dark, config.background.dark).toFixed(2),
    });
  }
  if (decl.length) lines.push(`.${part}, .ccl-${part} {`, ...decl, '}');
  lines.push(
    `.${part} {`,
    '\twidth: fit-content;',
    // Ruby on the first line sits above the line box. The lyric colour is a
    // background clipped to the text, so anything outside the box would get
    // none and vanish: the padding puts it inside, and comes off the gap below.
    '\tpadding-top: 0.5em;',
    '\tmargin: 0 auto 0.1em;',
    '\ttext-align: center;',
    '\twhite-space: pre-line;',
    '\tline-height: 1.6;',
    // Lyrics read a little larger than the page text, growing with the window
    // (1× on a phone, 1.125× from about 1000px) so three table columns still
    // fit. --ccl-scale is the reader's own size from the lyrics gadget's slider.
    // On a table row it sizes the cells and leaves the header alone.
    '\tfont-size: calc(clamp(1em, 0.9em + 0.35vw, 1.125em) * var(--ccl-scale, 1));',
    '\tcolor: var(--color-emphasized, currentColor);',
    '}',
    // A part of three or more lines comes out of the parser as
    // `line 1\n<p>middle lines\n</p>\nlast line`: the middle lines become a
    // paragraph and the newline after </p> starts an empty line under pre-line.
    // The negative margin, one line-height, takes that empty line back.
    // The paragraph keeps the lyric size: on phones the skin's text size setting
    // fixes every <p> at 1rem (.mf-font-size-clientpref-* .mw-body p), which would
    // leave those lines at the page size and deaf to the reader's size slider.
    `div.${part} > p {`,
    '\tdisplay: block;',
    '\tmargin: 0 0 -1.6em;',
    '\tfont-size: inherit;',
    '}',
    '',
  );

  for (const m of members) lines.push(`${combo([m])} { color: var(${v(m)}); }`);
  lines.push('');
  if (config.solo) return { text: lines.join('\n') + '\n', report };

  const n = members.length;
  for (let size = 2; size <= n; size++) {
    for (let mask = 0; mask < 1 << n; mask++) {
      const ms = members.filter((_, i) => mask & (1 << i));
      if (ms.length !== size) continue;
      if (size === n) {
        lines.push('', `/* Everyone: the skin's main text color, no gradient */`,
          `${combo(ms)} {`, '\tcolor: var(--color-emphasized, currentColor);', '\t--lyric-gradient: initial;', '}');
        continue;
      }
      lines.push(`${combo(ms)} {`,
        `\tcolor: var(${v(ms[0])});`,
        `\t--lyric-gradient: linear-gradient(90deg, ${ms.map(m => `var(${v(m)})`).join(', ')});`,
        '}');
    }
  }
  return { text: lines.join('\n') + '\n', report };
}

// ---- Lua data module ----
const lua = value => {
  if (Array.isArray(value)) return value.length ? `{ ${value.map(lua).join(', ')} }` : '{}';
  if (value && typeof value === 'object') {
    return `{ ${Object.entries(value).map(([k, x]) => `${/^[A-Za-z_]\w*$/.test(k) ? k : `[${JSON.stringify(k)}]`} = ${lua(x)}`).join(', ')} }`;
  }
  return JSON.stringify(value); // strings and numbers read the same in Lua
};
function dataModule(config, configPath) {
  const members = config.members.map(m => ({
    key: m.key,
    name: m.name,
    link: m.link ?? m.name,
    icon: m.icon ?? '',
    aliases: m.aliases ?? [],
    ...(m.iconCrop ? { iconCrop: m.iconCrop } : {}),
  }));
  return [
    `-- Member data for {{ColorCodedLyrics}}: ${config.group}. Generated by ${HERE}/generate.mjs`,
    `-- from ${configPath}; edit the config and regenerate, not this page.`,
    '-- link = false would leave a name unlinked; iconCrop on a member overrides the group icon crop.',
    'return {',
    `\tgroup = ${lua(config.group)},`,
    `\tpart = ${lua(config.partClass)},`,
    `\tsheet = ${lua(`Template:UtaiteUnit/group/${config.group}/styles.css`)},`,
    `\ticonCrop = ${lua(config.icon ?? {})},`,
    '\tmembers = {',
    ...members.map(m => `\t\t${lua(m)},`),
    '\t},',
    '}',
    '',
  ].join('\n');
}

// ---- gadget rule for every part class ----
function gadgetRule(parts) {
  return [
    '// Generated by dev-utils/lyric-colors/generate.mjs from every group config there;',
    '// edit the configs and regenerate, not this file.',
    '//',
    '// Color-coded lyrics: clip each part\'s --lyric-gradient to its text. The group',
    '// TemplateStyles sheets (Template:UtaiteUnit/group/<GROUP>/styles.css) set the member',
    '// colors, the text color and --lyric-gradient for every member combination; only the',
    '// clipping lives here, because TemplateStyles rejects background-clip: text. Without',
    '// --lyric-gradient the background is the text color itself, so a solo part, or a part',
    '// whose group sheet didn\'t load, still shows in its plain color. If this gadget',
    '// doesn\'t load, parts fall back to that plain color.',
    '// A part is a <div> (single language) or a table row (one column per language); a',
    '// row clips each cell, so every column gets the whole gradient.',
    parts.map(p => `.mw-parser-output .${p}:not(tr),\n.mw-parser-output tr.${p} > :is(td, th)`).join(',\n') + ' {',
    '  background-image: var(--lyric-gradient, linear-gradient(currentColor, currentColor));',
    '  -webkit-background-clip: text;',
    '  background-clip: text;',
    '  -webkit-text-fill-color: transparent;',
    '}',
    '',
    PAGE_SECTION,
  ].join('\n');
}

// ---- page-specific extras, written by hand (not generated from the configs) ----
// Gadget CSS, unlike TemplateStyles, reaches the page heading, so these live here.
const PAGE_SECTION = String.raw`
// ==========================================================================
// Page-specific: SIXFONIA/Songs/廻 (Meguri)
// Hand-written section, kept in dev-utils/lyric-colors/generate.mjs.
// ==========================================================================
// The 回 inside 廻 spins, in the song header (.os-title) and the page heading
// (span.os-dt-main, from Module:OriginalSong's DISPLAYTITLE). The real text stays,
// unpainted, so it can still be selected and read by screen readers; two copies of
// 廻 are painted over it, one clipped to the 廴 part and one to the 回 part, which
// rotates around the 回's center. The clip boxes were measured in Noto Sans CJK,
// Yu Gothic, Meiryo and MS Gothic: 回 sits in x 0.38-0.95em, y 0-0.84em of a 1.2em
// line box. \5EFB is 廻.
.page-SIXFONIA_Songs_\5EFB_Meguri {
  .os .os-title,
  .firstHeading .os-dt-main {
    position: relative;
    display: inline-block;
    line-height: 1.2;
    -webkit-text-fill-color: transparent;

    &::before,
    &::after {
      content: '\5EFB';
      position: absolute;
      top: 0;
      left: 0;
      width: 1.1em;
      line-height: 1.2;
      -webkit-text-fill-color: currentColor;
      pointer-events: none;
    }

    // 廴: everything left of the 回, plus the sweep under it
    &::before {
      clip-path: polygon(0 0, 0.38em 0, 0.38em 0.84em, 1.1em 0.84em, 1.1em 1.2em, 0 1.2em);
    }

    // 回
    &::after {
      clip-path: polygon(0.38em 0, 1.1em 0, 1.1em 0.84em, 0.38em 0.84em);
      transform-origin: 0.655em 0.475em;
      animation: uw-meguri-spin 4s linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
      &::after {
        animation: none;
      }
    }
  }
}

@keyframes uw-meguri-spin {
  to {
    transform: rotate(360deg);
  }
}
`;

// ---- run ----
const configs = readdirSync(HERE).filter(f => f.endsWith('.json')).sort()
  .map(f => ({ path: `${HERE}/${f}`, config: JSON.parse(readFileSync(join(HERE, f), 'utf8')) }));
// The data page's documentation: what it is, where it comes from, and its members
const dataDoc = (config, path) => [
  config.solo
    ? `Data for solo utaite's color-coded lyrics, read by [[Module:ColorCodedLyrics]] and [[Module:OriginalSong]] on pages with <code><nowiki>{{ColorCodedLyrics|solo=yes}}</nowiki></code>. Each utaite is one entry; lyric parts use the class <code>${config.partClass}</code> plus the utaite's class below; see [[Template:ColorCodedLyrics/doc]].`
    : `Member data for [[${config.group}]]'s color-coded lyrics, read by [[Module:ColorCodedLyrics]] and [[Module:OriginalSong]]. Lyric parts use the class <code>${config.partClass}</code> plus the member classes below; see [[Template:ColorCodedLyrics/doc]].`,
  '',
  `This page and [[Template:UtaiteUnit/group/${config.group}/styles.css]] are generated from <code>dev-utils/lyric-colors/${basename(path)}</code> in the interface code repository. Change that file and regenerate rather than editing here, or the next generation overwrites the change.`,
  '',
  '{| class="wikitable"',
  '! Class !! Aliases !! Member !! Color',
  ...config.members.flatMap(m => [
    '|-',
    `| <code>${m.key}</code> || ${(m.aliases || []).map(a => `<code>${a}</code>`).join(', ')} || [[${m.link || m.name}|${m.name}]] || <code>${m.color}</code>${m.dark ? ` (Dark theme: <code>${m.dark}</code>)` : ''}`,
  ]),
  '|}',
  '',
].join('\n');

const seen = new Map();
const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  console.log(`wrote ${path}`);
};
const report = [];
for (const { path, config } of configs) {
  if (seen.has(config.partClass)) throw new Error(`${path}: part class "${config.partClass}" is already used by ${seen.get(config.partClass)}`);
  seen.set(config.partClass, path);
  const s = sheet(config, path);
  report.push(...s.report);
  write(`wiki/templates/UtaiteUnit/group/${config.group}/styles.css.css`, s.text);
  write(`wiki/modules/ColorCodedLyrics/data/${config.group}.lua`, dataModule(config, path));
  write(`wiki/modules/ColorCodedLyrics/data/${config.group}/doc.wikitext`, dataDoc(config, path));
}
write(GADGET_RULE, gadgetRule([...seen.keys()]));
console.table(report);
