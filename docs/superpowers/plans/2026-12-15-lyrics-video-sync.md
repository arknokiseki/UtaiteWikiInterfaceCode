# Lyrics–Video Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On song pages with a YouTube PV (EmbedVideo) and color-coded lyrics, light up the line being sung while the video plays, and seek the video when a line is clicked; editors time lines with a `data-t` attribute.

**Architecture:** New small modules inside the existing `Gadget-ColorCodedLyrics` (loads on every page in Category:Pages with color-coded lyrics): pure timing math, a DOM line splitter, a playback clock, a postMessage adapter for the YouTube player, the consent popup, follow-scroll, the floating bar, and one orchestrator (`LyricsSync`) that the gadget's `wikipage.content` hook starts. No new gadget, no external script. Spec: `docs/superpowers/specs/2026-12-15-lyrics-video-sync-design.md`.

**Tech Stack:** TypeScript (bundled by Vite into `Gadget-ColorCodedLyrics.js`), LESS (`Gadget-ColorCodedLyrics.css`), Jest + jsdom, EmbedVideo 4.3.0 (`embedVideo.iframeChanged` hook), YouTube embed postMessage protocol, mwn for saving the doc page.

---

## Background the implementer needs

- **Gadget source:** `src/gadgets/contents/ColorCodedLyrics/`. `ColorCodedLyrics.ts` is the entry (an IIFE over `mediaWiki`, run from `mw.hook('wikipage.content')`); sibling modules are imported with `.js` suffixes (`import { x } from './timing.js'`), which Jest maps back to `.ts`. Tests sit next to the code as `*.test.ts` and run under jsdom.
- **Commands (Git Bash, repo root):**
  - One test file: `npx jest src/gadgets/contents/ColorCodedLyrics/timing.test.ts`
  - The folder: `npx jest src/gadgets/contents/ColorCodedLyrics`
  - Type-check: `npx tsc -p tsconfig.jest.json` (judge only errors in `src/gadgets/contents/ColorCodedLyrics/`; anything elsewhere is pre-existing).
  - Build: `node node_modules/vite/bin/vite.js build` → `dist/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.{js,css}`.
  - Deploy gadgets: commit first, then `node dev-sync/sync.ts --summary "<summary>"` (syncs changed gadget folders since the last sync marker).
- **TS settings:** `strictNullChecks`, `noImplicitAny`, `noUnusedLocals`, `noUnusedParameters` (prefix an unused parameter with `_`). Target ES2022, so `?.`/`??` are fine.
- **Line endings:** `core.autocrlf=true`, ~100 phantom "modified" files. **Stage by path only; never `git add -A`.**
- **Comments:** the build strips comments; the wiki copy is compact. Keep the explanatory comments in the source.
- **EmbedVideo facts (v4.3.0, commit 34d1e95):**
  - Markup: `figure.embedvideo[data-service="youtube"][data-mw-iframeconfig='{"src":"https://www.youtube-nocookie.com/embed/ID?autoplay=1"}']` > `.embedvideo-wrapper` > `.embedvideo-consent[data-show-privacy-notice="1"][data-remember-consent=""]` with `.embedvideo-loader__fakeButton` ("Load video"), `.embedvideo-privacyNotice__content` (text + Privacy Policy link), `.embedvideo-privacyNotice__continue`, `.embedvideo-privacyNotice__dismiss`.
  - A click on `.embedvideo-consent` toggles the notice, or loads straight away when `ev-youtube-consent-given` is `'1'` in `sessionStorage` (in `localStorage` when `data-remember-consent="1"`). A click on Continue stores that key and loads.
  - Loading = `JSON.parse(figure.dataset.mwIframeconfig)` read **at click time**, merged over `mw.config.get('ev-youtube-config')`, set as attributes on a new `<iframe>` appended to `.embedvideo-wrapper`, then `mw.hook('embedVideo.iframeChanged').fire({ iframe, container: figure, service })`.
- **YouTube postMessage protocol** (what YouTube's own iframe API library does): the page posts JSON strings `{"event":"listening","id":1,"channel":"widget"}` to the iframe until the player answers; the player then posts `initialDelivery` / `onReady` / `infoDelivery` messages whose `info` holds `currentTime`, `playerState`, `playbackRate`, `duration`. Commands: `{"event":"command","func":"seekTo","args":[t,true]}`, `playVideo`, `pauseVideo`, `addEventListener` (`["onStateChange"]`). The player answers only if its src has `enablejsapi=1` (and `origin=<page origin>`). States: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. Task 1 confirms this on the live site before any code depends on it.
- **Site CSP** allows `frame-src *.youtube-nocookie.com`; nothing new is loaded.
- **Lyric DOM:** a table row `tr.sxfn.lan[data-t]` has one cell per language; a cell's lines are separated by newlines in text nodes (`white-space: pre-line`) and by MediaWiki's `<p>` (lines 2… of a part sit in a `<p>`). Each cell has the part's color gradient clipped to its text (`background-clip: text; -webkit-text-fill-color: transparent`, from `MediaWiki:Gadget-citizen-lyrics.css`). A plain background on a child would paint over those letters, so the lit-line band is drawn as a second background layer under the gradient on the line itself (Task 10).
- **Citizen** puts its header at the bottom on phones; `var(--header-size-block-end)` is its height there (0px elsewhere).
- **Browser rules:** clicking EmbedVideo's **Continue** accepts a privacy notice: ask the user in chat before doing it in the browser pane (or let them click it). Screenshots go to the user before anything is published (user rule). Never reproduce song lyrics in chat or commits.
- **Push:** only when the user says so, with the user-approved helper (Task 13).

## File map

| File | Responsibility |
|---|---|
| `src/gadgets/contents/ColorCodedLyrics/timing.ts` (create) | Pure: parse `data-t`, per-line times, cue list, lit lines at time t, `m:ss` formatting |
| `src/gadgets/contents/ColorCodedLyrics/lines.ts` (create) | Wrap each line of a cell / div part in `span.ccl-line[data-line]` |
| `src/gadgets/contents/ColorCodedLyrics/clock.ts` (create) | Video time between player reports (rate, pause, jitter) |
| `src/gadgets/contents/ColorCodedLyrics/player.ts` (create) | `Player` interface, YouTube postMessage adapter, iframe config patching, iframe watcher |
| `src/gadgets/contents/ColorCodedLyrics/consent.ts` (create) | EmbedVideo consent: whether a notice is needed, loading the video, the popup by the line |
| `src/gadgets/contents/ColorCodedLyrics/follow.ts` (create) | Keeping the lit line on screen; reader-scroll rules |
| `src/gadgets/contents/ColorCodedLyrics/bar.ts` (create) | Floating play/pause + time + "Follow lyrics" bar |
| `src/gadgets/contents/ColorCodedLyrics/sync.ts` (create) | `LyricsSync`: wires everything |
| `src/gadgets/contents/ColorCodedLyrics/*.test.ts` (create, one per module) | Jest tests |
| `src/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.ts` (modify) | Start `LyricsSync` from the `wikipage.content` hook |
| `src/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.less` (modify) | Line band, consent popup, bar |
| `wiki/templates/ColorCodedLyrics/doc.wikitext` (modify) | "Timing with the video" section |

(The spec's table folded consent, clock and follow into `player.ts`/`sync.ts`; they are separate files here so each stays small and testable on its own.)

---

### Task 0: Branch

- [ ] **Step 1: Create the feature branch from main**

```bash
git switch -c feat/lyrics-video-sync
git log --oneline -1
```

Expected: the spec commit `docs(spec): lyrics–video sync …` at HEAD.

---

### Task 1: Confirm the YouTube protocol on the live page (spike, no code kept)

**Files:** none.

- [ ] **Step 1: Open the Meguri page in the built-in browser and arm the config**

Navigate to `https://utaite.wiki/wiki/SIXFONIA/Songs/%E5%BB%BB_(Meguri)` and run:

```js
const fig = document.querySelector('figure.embedvideo[data-service="youtube"]');
const cfg = JSON.parse(fig.dataset.mwIframeconfig);
const u = new URL(cfg.src, location.href);
u.searchParams.set('enablejsapi', '1');
u.searchParams.set('origin', location.origin);
cfg.src = u.toString();
fig.dataset.mwIframeconfig = JSON.stringify(cfg);
window.__yt = [];
window.addEventListener('message', e => {
  if (/youtube/.test(e.origin)) window.__yt.push({ at: Math.round(performance.now()), origin: e.origin, data: e.data });
});
cfg.src
```

Expected: a src containing `autoplay=1&enablejsapi=1&origin=https%3A%2F%2Futaite.wiki`.

- [ ] **Step 2: Load the video (user gate)**

Ask the user in chat: "May I click Load video → Continue on the Meguri page's privacy notice in the browser pane?" Only with a yes, click `.embedvideo-loader__fakeButton`, then `.embedvideo-privacyNotice__continue`.

- [ ] **Step 3: Say hello and subscribe**

```js
const ifr = document.querySelector('figure.embedvideo iframe');
const o = new URL(ifr.src).origin;
window.__say = m => ifr.contentWindow.postMessage(JSON.stringify({ ...m, id: 1, channel: 'widget' }), o);
__say({ event: 'listening' });
__say({ event: 'command', func: 'addEventListener', args: ['onStateChange'] });
setTimeout(() => console.log(JSON.stringify(__yt.slice(0, 6).map(m => ({ at: m.at, origin: m.origin, d: String(m.data).slice(0, 300) })))), 3000);
```

Expected: messages from `https://www.youtube-nocookie.com` with events `initialDelivery`, `onReady`, then `infoDelivery` carrying `currentTime` while it plays.

- [ ] **Step 4: Measure reports and try commands**

```js
const times = __yt.map(m => { try { const d = JSON.parse(m.data); return d.event === 'infoDelivery' && d.info && 'currentTime' in d.info ? m.at : null; } catch { return null; } }).filter(Boolean);
console.log('reports', times.length, 'gaps', times.slice(1).map((t, i) => t - times[i]).slice(-10));
__say({ event: 'command', func: 'seekTo', args: [60, true] });
setTimeout(() => __say({ event: 'command', func: 'pauseVideo', args: [] }), 1500);
setTimeout(() => console.log(__yt.slice(-4).map(m => String(m.data).slice(0, 200))), 2500);
```

Expected: `currentTime` reports a few times a second while playing; after seekTo, `currentTime` ≈ 60; after pause, `playerState` 2.

- [ ] **Step 5: Record findings**

If an event name or `info` field differs from the Background section, change `readMessage` and its tests in Task 5 to match what was observed, and note it in the Task 5 commit message. If `currentTime` is **not** pushed while playing, add to `YouTubePlayer` a `setInterval` (every 500 ms while connected) posting `{"event":"listening"}`, which makes the player send a fresh `infoDelivery`, and add a test for it in Task 5. Reload the page afterwards (Step 1's changes aren't kept).

---

### Task 2: Timing math

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/timing.ts`
- Test: `src/gadgets/contents/ColorCodedLyrics/timing.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { parseTime, parseTimes, lineTimes, buildCues, activeAt, cueKey, formatTime } from './timing.js';

describe('parseTime', () => {
  test.each([
    ['62', 62], ['62.5', 62.5], ['1:02', 62], ['01:02', 62], ['1:2', 62], ['1:02.5', 62.5], ['1:02:03', 3723], ['0:00', 0],
  ])('%s is %d seconds', (token, seconds) => {
    expect(parseTime(token)).toBe(seconds);
  });

  test.each(['', 'abc', '1:', ':30', '1:60', '1:2:3:4', '1.5:00', '-1', '1:02.', '１:02'])('%s is not a time', token => {
    expect(parseTime(token)).toBeNull();
  });
});

describe('parseTimes', () => {
  test('one time per line, - for none, any spacing', () => {
    expect(parseTimes(' 1:02  1:06 - 1:14 ')).toEqual({ times: [62, 66, null, 74], bad: [] });
  });
  test('a malformed time counts as - and is reported', () => {
    expect(parseTimes('1:02 1:6O 1:10')).toEqual({ times: [62, null, 70], bad: ['1:6O'] });
  });
  test('empty', () => {
    expect(parseTimes('')).toEqual({ times: [], bad: [] });
  });
});

describe('lineTimes', () => {
  test('a line without its own time takes the nearest earlier one', () => {
    expect(lineTimes([62, null, 70], 4)).toEqual([62, 62, 70, 70]);
  });
  test('one time covers the whole part', () => {
    expect(lineTimes([62], 3)).toEqual([62, 62, 62]);
  });
  test('lines before the first time have none', () => {
    expect(lineTimes([null, 66], 2)).toEqual([null, 66]);
  });
  test('extra times are dropped', () => {
    expect(lineTimes([62, 66, 70], 2)).toEqual([62, 66]);
  });
  test('no times', () => {
    expect(lineTimes([], 2)).toEqual([null, null]);
  });
});

describe('buildCues / activeAt', () => {
  // part 0: lines at 10 and 14; part 1: one line at 14 (sung with part 0's second line);
  // part 2: written later on the page but sung first, at 5
  const cues = buildCues([[10, 14], [14], [5]]);
  const at = (t: number) => activeAt(cues, t).map(c => cueKey(c.part, c.line));

  test('sorted by time, page order kept for equal times', () => {
    expect(cues.map(c => [c.time, c.part, c.line])).toEqual([[5, 2, 0], [10, 0, 0], [14, 0, 1], [14, 1, 0]]);
  });
  test('nothing before the first time', () => {
    expect(at(4.9)).toEqual([]);
  });
  test('a line is lit from its time until the next later time', () => {
    expect(at(5)).toEqual(['2:0']);
    expect(at(9.99)).toEqual(['2:0']);
    expect(at(10)).toEqual(['0:0']);
  });
  test('equal times are lit together', () => {
    expect(at(14)).toEqual(['0:1', '1:0']);
  });
  test('the last time stays lit', () => {
    expect(at(999)).toEqual(['0:1', '1:0']);
  });
  test('lines that inherit a time are lit with their source', () => {
    expect(activeAt(buildCues([lineTimes([20], 3)]), 21).map(c => c.line)).toEqual([0, 1, 2]);
  });
  test('lines without a time are not cues', () => {
    expect(buildCues([[null, 3]]).map(c => c.line)).toEqual([1]);
  });
  test('no cues', () => {
    expect(activeAt([], 3)).toEqual([]);
  });
});

describe('formatTime', () => {
  test.each([[0, '0:00'], [5.9, '0:05'], [62, '1:02'], [600, '10:00'], [3723, '1:02:03'], [-3, '0:00']])('%d → %s', (s, text) => {
    expect(formatTime(s)).toBe(text);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/timing.test.ts`
Expected: FAIL, `Cannot find module './timing.js'`.

- [ ] **Step 3: Implement**

```ts
/**
 * Lyric timing: the times editors write in data-t on a lyric part (a table row or a
 * <div> part), one per line, and which lines are lit at a given video time.
 *
 *   |- class="sxfn suchi" data-t="1:02 1:06 - 1:14"
 *
 * Time i belongs to line i of the part, in every column. "-" (or a missing time)
 * means the line has no time of its own and is lit with the nearest earlier line.
 * A line is lit from its time until the next later time on the page; lines with the
 * same time are lit together, whichever parts they are in.
 */

/** "62", "62.5", "1:02", "1:02.5", "1:02:03" → seconds; anything else → null */
export function parseTime(token: string): number | null {
  const fields = token.trim().split(':');
  if (fields.length > 3) return null;
  const last = fields.length - 1;
  const ok = fields.every((field, i) => (i === last ? /^\d+(\.\d+)?$/ : /^\d+$/).test(field));
  if (!ok) return null;
  const numbers = fields.map(Number);
  // minutes after hours, and seconds after minutes, stay under 60
  for (let i = 1; i < numbers.length; i++) {
    if (numbers[i] >= 60) return null;
  }
  return numbers.reduce((total, n) => total * 60 + n, 0);
}

export interface PartTimes {
  /** One entry per written time: seconds, or null for "-" and unreadable ones */
  times: (number | null)[];
  /** The tokens that weren't times, for a console warning */
  bad: string[];
}

export function parseTimes(attr: string): PartTimes {
  const times: (number | null)[] = [];
  const bad: string[] = [];
  attr.trim().split(/\s+/).filter(Boolean).forEach(token => {
    if (token === '-') {
      times.push(null);
      return;
    }
    const time = parseTime(token);
    if (time === null) bad.push(token);
    times.push(time);
  });
  return { times, bad };
}

/** Each line's time: its own, else the nearest earlier line's; null before any */
export function lineTimes(times: (number | null)[], lineCount: number): (number | null)[] {
  const out: (number | null)[] = [];
  let last: number | null = null;
  for (let i = 0; i < lineCount; i++) {
    const own = i < times.length ? times[i] : null;
    if (own !== null) last = own;
    out.push(last);
  }
  return out;
}

export interface Cue {
  time: number;
  part: number;
  line: number;
}

export const cueKey = (part: number, line: number): string => `${part}:${line}`;

/** Every timed line of every part (parts[p] = lineTimes of part p), sorted by time, then page order */
export function buildCues(parts: (number | null)[][]): Cue[] {
  const cues: Cue[] = [];
  parts.forEach((times, part) => times.forEach((time, line) => {
    if (time !== null) cues.push({ time, part, line });
  }));
  return cues.sort((a, b) => a.time - b.time || a.part - b.part || a.line - b.line);
}

/** The cues lit at time t: all those sharing the latest time not after t */
export function activeAt(cues: Cue[], t: number): Cue[] {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].time <= t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return [];
  const time = cues[lo - 1].time;
  let start = lo - 1;
  while (start > 0 && cues[start - 1].time === time) start--;
  return cues.slice(start, lo);
}

/** 62 → "1:02", 3723 → "1:02:03" */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/timing.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/timing.ts src/gadgets/contents/ColorCodedLyrics/timing.test.ts
git commit -m "feat(lyrics): timing math for data-t (parse, per-line times, lit lines)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Line splitter

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/lines.ts`
- Test: `src/gadgets/contents/ColorCodedLyrics/lines.test.ts`

- [ ] **Step 1: Write the failing test**

The fixtures copy the shapes MediaWiki produces for lyric cells (a second line inside `<p>`, a `<p>` holding two lines, ruby, links), with placeholder text.

```ts
import { wrapLines, LINE_CLASS } from './lines.js';

function cell(html: string): HTMLElement {
  const td = document.createElement('td');
  td.innerHTML = html;
  return td;
}
const texts = (lines: HTMLElement[]) => lines.map(l => l.textContent);

describe('wrapLines', () => {
  test('one line', () => {
    const td = cell('one line\n');
    expect(texts(wrapLines(td))).toEqual(['one line']);
    expect(td.innerHTML).toBe(`<span class="${LINE_CLASS}" data-line="0">one line</span>\n`);
  });

  test("two lines: the second inside MediaWiki's <p>", () => {
    const td = cell('first\n<p>second\n</p>\n');
    const lines = wrapLines(td);
    expect(texts(lines)).toEqual(['first', 'second']);
    expect(lines[1].parentElement!.tagName).toBe('P');
  });

  test('a <p> holding two lines', () => {
    expect(texts(wrapLines(cell('a\n<p>b\nc\n</p>\n')))).toEqual(['a', 'b', 'c']);
  });

  test('ruby and links stay whole inside their line', () => {
    const td = cell('<ruby>漢<rt>かん</rt></ruby>字 <a href="#x">link</a>\n<p><ruby>字<rt>じ</rt></ruby>二\n</p>');
    const lines = wrapLines(td);
    expect(texts(lines)).toEqual(['漢かん字 link', '字じ二']);
    expect(lines[0].querySelector('ruby')).not.toBeNull();
    expect(lines[0].querySelector('a')).not.toBeNull();
  });

  test('<br> ends a line and stays', () => {
    const td = cell('a<br>b');
    expect(texts(wrapLines(td))).toEqual(['a', 'b']);
    expect(td.querySelector('br')).not.toBeNull();
  });

  test('the text reads the same afterwards', () => {
    const td = cell('a\n<p>b\nc\n</p>\n');
    const before = td.textContent;
    wrapLines(td);
    expect(td.textContent).toBe(before);
  });

  test('blank text between lines is not a line', () => {
    expect(texts(wrapLines(cell('\n  \na\n')))).toEqual(['a']);
  });

  test('lines are numbered in order', () => {
    expect(wrapLines(cell('a\nb\nc')).map(l => l.dataset.line)).toEqual(['0', '1', '2']);
  });

  test('running again returns the same spans and wraps nothing new', () => {
    const td = cell('a\nb');
    const first = wrapLines(td);
    expect(wrapLines(td)).toEqual(first);
    expect(td.querySelectorAll(`.${LINE_CLASS}`).length).toBe(2);
  });

  test('an empty cell has no lines', () => {
    const td = cell('');
    expect(wrapLines(td)).toEqual([]);
    expect(td.dataset.cclLines).toBe('0');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/lines.test.ts`
Expected: FAIL, `Cannot find module './lines.js'`.

- [ ] **Step 3: Implement**

```ts
/**
 * Splits a lyric part's cell (or a <div> part) into its lines, each wrapped in
 * <span class="ccl-line" data-line="i">, so one line can be lit at a time.
 *
 * Lines are separated by newlines inside text nodes (lyrics are laid out with
 * white-space: pre-line) and by MediaWiki's <p> wrapping: in a part of two or more
 * lines, the lines after the first sit in a <p>. A <br> ends a line too. Inline
 * elements (ruby, links, spans from templates) are kept whole inside their line.
 * The newlines stay outside the spans, so the text lays out exactly as before.
 * Running it again on the same element returns the spans it already made.
 */
export const LINE_CLASS = 'ccl-line';

export function wrapLines(container: HTMLElement): HTMLElement[] {
  if (container.dataset.cclLines !== undefined) {
    return Array.from(container.querySelectorAll<HTMLElement>(`.${LINE_CLASS}`));
  }
  const doc = container.ownerDocument;
  const lines: HTMLElement[] = [];
  let current: HTMLElement | null = null;

  /** Puts node in the current line, starting one (in place of `before`) if needed */
  const add = (node: Node, parent: Node, before: Node): void => {
    if (!current) {
      current = doc.createElement('span');
      current.className = LINE_CLASS;
      current.dataset.line = String(lines.length);
      parent.insertBefore(current, before);
      lines.push(current);
    }
    current.appendChild(node);
  };

  const walk = (parent: Node): void => {
    Array.from(parent.childNodes).forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) {
        (node as Text).data.split('\n').forEach((piece, i) => {
          if (i > 0) {
            parent.insertBefore(doc.createTextNode('\n'), node);
            current = null;
          }
          if (piece === '') return;
          const text = doc.createTextNode(piece);
          // blank text between lines isn't a line of its own
          if (!current && piece.trim() === '') parent.insertBefore(text, node);
          else add(text, parent, node);
        });
        parent.removeChild(node);
        return;
      }
      if (!(node instanceof HTMLElement)) return; // comments stay where they are
      if (node.tagName === 'P' || node.tagName === 'DIV') {
        current = null;
        walk(node);
        current = null;
        return;
      }
      if (node.tagName === 'BR') {
        current = null;
        return;
      }
      add(node, parent, node);
    });
  };

  walk(container);
  container.dataset.cclLines = String(lines.length);
  return lines;
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/lines.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/lines.ts src/gadgets/contents/ColorCodedLyrics/lines.test.ts
git commit -m "feat(lyrics): split lyric cells into line spans

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Playback clock

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/clock.ts`
- Test: `src/gadgets/contents/ColorCodedLyrics/clock.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { Clock, STATE } from './clock.js';

describe('Clock', () => {
  test('starts unstarted at 0', () => {
    const c = new Clock();
    expect(c.playing).toBe(false);
    expect(c.time(5000)).toBe(0);
  });

  test('a paused video stays at its reported time', () => {
    const c = new Clock();
    c.update({ time: 30, state: STATE.PAUSED }, 0);
    expect(c.time(5000)).toBe(30);
  });

  test('a playing video runs on between reports', () => {
    const c = new Clock();
    c.update({ time: 30, state: STATE.PLAYING }, 1000);
    expect(c.time(3000)).toBeCloseTo(32);
  });

  test('at the playback rate', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING, rate: 1.5 }, 0);
    expect(c.time(2000)).toBeCloseTo(13);
  });

  test('a rate change keeps the time so far', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ rate: 2 }, 1000);
    expect(c.time(2000)).toBeCloseTo(13);
  });

  test('pausing freezes the time where it was', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ state: STATE.PAUSED }, 2000);
    expect(c.time(9000)).toBeCloseTo(12);
  });

  test('buffering freezes too', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ state: STATE.BUFFERING }, 1000);
    expect(c.time(5000)).toBeCloseTo(11);
  });

  test('a report a hair behind the estimate is ignored, so the highlight does not flicker back', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ time: 10.9 }, 1000);
    expect(c.time(1000)).toBeCloseTo(11);
  });

  test('a report ahead of the estimate is taken', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ time: 11.2 }, 1000);
    expect(c.time(1000)).toBeCloseTo(11.2);
  });

  test('scrubbing back in the player is taken at once', () => {
    const c = new Clock();
    c.update({ time: 60, state: STATE.PLAYING }, 0);
    c.update({ time: 20 }, 1000);
    expect(c.time(1000)).toBeCloseTo(20);
  });

  test('set moves the time outright (our own seek)', () => {
    const c = new Clock();
    c.update({ time: 60, state: STATE.PLAYING }, 0);
    c.set(5, 1000);
    expect(c.time(2000)).toBeCloseTo(6);
  });

  test('keeps the duration', () => {
    const c = new Clock();
    c.update({ duration: 225 }, 0);
    c.update({ duration: 0 }, 0);
    expect(c.duration).toBe(225);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/clock.test.ts`
Expected: FAIL, `Cannot find module './clock.js'`.

- [ ] **Step 3: Implement**

```ts
/**
 * The video's time between the player's reports. YouTube reports the time a few
 * times a second; in between, a playing video's time is estimated from the last
 * report, the time since, and the playback rate, so the lit line changes on time.
 * Times are seconds of video; `now` is milliseconds (performance.now()).
 */

/** YouTube player states */
export const STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

/**
 * A report this little behind the estimate while playing is ignored: it's the
 * report's own delay, and taking it would flicker the highlight back across a
 * line boundary. Larger jumps (scrubbing) are taken at once.
 */
export const JITTER = 0.25;

export interface PlayerUpdate {
  time?: number;
  state?: number;
  rate?: number;
  duration?: number;
}

export class Clock {
  private base = 0;
  private baseAt = 0;
  rate = 1;
  state: number = STATE.UNSTARTED;
  duration = 0;

  get playing(): boolean {
    return this.state === STATE.PLAYING;
  }

  time(now: number): number {
    return this.playing ? this.base + ((now - this.baseAt) / 1000) * this.rate : this.base;
  }

  /** Sets the time outright: a seek we made */
  set(time: number, now: number): void {
    this.base = time;
    this.baseAt = now;
  }

  update(update: PlayerUpdate, now: number): void {
    // re-base first, so the time so far keeps the old rate and state
    if (update.rate !== undefined || update.state !== undefined) this.set(this.time(now), now);
    if (update.rate !== undefined && update.rate > 0) this.rate = update.rate;
    if (update.state !== undefined) this.state = update.state;
    if (update.duration !== undefined && update.duration > 0) this.duration = update.duration;
    if (update.time !== undefined) {
      const behind = this.time(now) - update.time;
      if (!this.playing || behind < 0 || behind > JITTER) this.set(update.time, now);
    }
  }
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/clock.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/clock.ts src/gadgets/contents/ColorCodedLyrics/clock.test.ts
git commit -m "feat(lyrics): playback clock between player reports

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: YouTube player adapter

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/player.ts`
- Test: `src/gadgets/contents/ColorCodedLyrics/player.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { withParams, patchIframeConfig, readMessage, YouTubePlayer, watchIframe, reloadAt } from './player.js';

describe('withParams', () => {
  test('adds and replaces query parameters', () => {
    expect(withParams('https://www.youtube-nocookie.com/embed/ID?autoplay=1', { enablejsapi: '1', autoplay: '0' }))
      .toBe('https://www.youtube-nocookie.com/embed/ID?autoplay=0&enablejsapi=1');
  });
  test('takes protocol-relative sources', () => {
    expect(withParams('//www.youtube-nocookie.com/embed/ID', { start: '5' }))
      .toBe('https://www.youtube-nocookie.com/embed/ID?start=5');
  });
});

describe('patchIframeConfig', () => {
  const figure = (config: string) => {
    const fig = document.createElement('figure');
    fig.dataset.mwIframeconfig = config;
    return fig;
  };
  test('rewrites the src EmbedVideo will build the iframe from', () => {
    const fig = figure(JSON.stringify({ src: 'https://www.youtube-nocookie.com/embed/ID?autoplay=1' }));
    patchIframeConfig(fig, { start: '62' });
    expect(JSON.parse(fig.dataset.mwIframeconfig!).src).toBe('https://www.youtube-nocookie.com/embed/ID?autoplay=1&start=62');
  });
  test('leaves a broken config alone', () => {
    const fig = figure('{oops');
    patchIframeConfig(fig, { start: '1' });
    expect(fig.dataset.mwIframeconfig).toBe('{oops');
  });
});

describe('readMessage', () => {
  test('infoDelivery', () => {
    expect(readMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: 12.5, playerState: 1, playbackRate: 1, duration: 200 } })))
      .toEqual({ time: 12.5, state: 1, rate: 1, duration: 200 });
  });
  test('only the fields it has', () => {
    expect(readMessage('{"event":"infoDelivery","info":{"currentTime":3}}')).toEqual({ time: 3 });
  });
  test('initialDelivery and onReady count as answers', () => {
    expect(readMessage('{"event":"initialDelivery","info":{}}')).toEqual({});
    expect(readMessage('{"event":"onReady","info":null}')).toEqual({});
  });
  test('onStateChange and onPlaybackRateChange', () => {
    expect(readMessage('{"event":"onStateChange","info":2}')).toEqual({ state: 2 });
    expect(readMessage('{"event":"onPlaybackRateChange","info":1.5}')).toEqual({ rate: 1.5 });
  });
  test('anything else', () => {
    expect(readMessage('nope')).toBeNull();
    expect(readMessage('{"event":"apiInfoDelivery"}')).toBeNull();
    expect(readMessage(42)).toBeNull();
  });
});

describe('YouTubePlayer', () => {
  const ORIGIN = 'https://www.youtube-nocookie.com';
  let iframe: HTMLIFrameElement;
  let sent: Record<string, unknown>[];

  beforeEach(async () => {
    iframe = document.createElement('iframe');
    iframe.src = `${ORIGIN}/embed/ID?enablejsapi=1`;
    document.body.appendChild(iframe);
    // let jsdom finish loading the (blank) frame before timers are faked
    await new Promise(resolve => setTimeout(resolve, 10));
    jest.useFakeTimers();
    sent = [];
    jest.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(((message: string, origin: string) => {
      sent.push({ ...JSON.parse(message), origin });
    }) as unknown as typeof window.postMessage);
  });
  afterEach(() => {
    iframe.remove();
    jest.useRealTimers();
  });

  const from = (data: object, origin = ORIGIN, source: Window | null = iframe.contentWindow) =>
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data), origin, source }));
  const listening = () => sent.filter(m => m.event === 'listening').length;

  test('says listening until the player answers, then subscribes', () => {
    const player = new YouTubePlayer(iframe);
    jest.advanceTimersByTime(600);
    expect(listening()).toBeGreaterThanOrEqual(3);
    expect(sent[0]).toMatchObject({ event: 'listening', id: 1, channel: 'widget', origin: ORIGIN });
    from({ event: 'initialDelivery', info: {} });
    expect(player.connected).toBe(true);
    expect(sent).toContainEqual(expect.objectContaining({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }));
    const before = listening();
    jest.advanceTimersByTime(1000);
    expect(listening()).toBe(before);
    player.destroy();
  });

  test('passes reports on', () => {
    const player = new YouTubePlayer(iframe);
    const got: unknown[] = [];
    player.onUpdate(update => got.push(update));
    from({ event: 'infoDelivery', info: { currentTime: 5, playerState: 1 } });
    expect(got).toEqual([{ time: 5, state: 1 }]);
    player.destroy();
  });

  test('ignores messages from other origins and other windows', () => {
    const player = new YouTubePlayer(iframe);
    const got: unknown[] = [];
    player.onUpdate(update => got.push(update));
    from({ event: 'infoDelivery', info: { currentTime: 5 } }, 'https://evil.example');
    from({ event: 'infoDelivery', info: { currentTime: 5 } }, ORIGIN, window);
    expect(got).toEqual([]);
    expect(player.connected).toBe(false);
    player.destroy();
  });

  test('commands', () => {
    const player = new YouTubePlayer(iframe);
    player.seek(62.5);
    player.play();
    player.pause();
    expect(sent.filter(m => m.event === 'command').map(m => [m.func, m.args]))
      .toEqual([['seekTo', [62.5, true]], ['playVideo', []], ['pauseVideo', []]]);
    player.destroy();
  });

  test('gives up after 10 s without an answer, and tries again when the frame reloads', () => {
    const player = new YouTubePlayer(iframe);
    jest.advanceTimersByTime(10500);
    expect(player.gaveUp).toBe(true);
    const count = sent.length;
    jest.advanceTimersByTime(1000);
    expect(sent.length).toBe(count);
    iframe.dispatchEvent(new Event('load'));
    expect(player.gaveUp).toBe(false);
    expect(sent.length).toBe(count + 1);
    player.destroy();
  });
});

describe('watchIframe', () => {
  test('finds an iframe already there, and each new one, once', async () => {
    const fig = document.createElement('figure');
    document.body.appendChild(fig);
    const listeners: ((data: { container?: Element } | undefined) => void)[] = [];
    const found: HTMLIFrameElement[] = [];
    const a = document.createElement('iframe');
    fig.appendChild(a);
    watchIframe(fig, iframe => found.push(iframe), listener => listeners.push(listener));
    expect(found).toEqual([a]);
    const b = document.createElement('iframe');
    a.replaceWith(b);
    listeners.forEach(listener => listener({ container: fig }));
    await Promise.resolve(); // MutationObserver callbacks run as microtasks
    expect(found).toEqual([a, b]);
    fig.remove();
  });

  test("ignores another figure's hook", () => {
    const fig = document.createElement('figure');
    const found: HTMLIFrameElement[] = [];
    let listener: ((data: { container?: Element } | undefined) => void) | null = null;
    watchIframe(fig, iframe => found.push(iframe), l => { listener = l; });
    fig.appendChild(document.createElement('iframe'));
    listener!({ container: document.createElement('figure') });
    expect(found).toEqual([]);
  });
});

describe('reloadAt', () => {
  test('reloads the player at a time, playing', () => {
    const iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/ID?enablejsapi=1';
    reloadAt(iframe, 62.7);
    expect(iframe.src).toBe('https://www.youtube-nocookie.com/embed/ID?enablejsapi=1&start=62&autoplay=1');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/player.test.ts`
Expected: FAIL, `Cannot find module './player.js'`.

- [ ] **Step 3: Implement**

```ts
/**
 * The YouTube player inside EmbedVideo's figure, driven over postMessage: the same
 * messages YouTube's own iframe API library exchanges with the player, without
 * loading that library (it comes from www.youtube.com, with its cookies, while the
 * embed itself uses the privacy-friendly youtube-nocookie.com).
 *
 * EmbedVideo builds the iframe only after the reader agrees to load the video, from
 * the figure's data-mw-iframeconfig, which it reads at that moment; so what the
 * player needs (enablejsapi, origin) and a start time can be set on that config
 * beforehand.
 */
import type { PlayerUpdate } from './clock.js';

export const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com$/;
export const HELLO_EVERY = 250;
export const HELLO_FOR = 10000;

export function withParams(src: string, params: Record<string, string>): string {
  let url: URL;
  try {
    url = new URL(src, 'https://www.youtube-nocookie.com');
  } catch {
    return src;
  }
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

/** Adds parameters to the src EmbedVideo will build the iframe from */
export function patchIframeConfig(figure: HTMLElement, params: Record<string, string>): void {
  const raw = figure.dataset.mwIframeconfig;
  if (!raw) return;
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(raw);
  } catch {
    return;
  }
  if (!config || typeof config.src !== 'string') return;
  config.src = withParams(config.src, params);
  figure.dataset.mwIframeconfig = JSON.stringify(config);
}

/** Reloads the player at a time, playing: for a player that never answered */
export function reloadAt(iframe: HTMLIFrameElement, time: number): void {
  iframe.src = withParams(iframe.src, { start: String(Math.floor(time)), autoplay: '1' });
}

/** What one message from the player says, or null if it isn't one we read */
export function readMessage(data: unknown): PlayerUpdate | null {
  let message: any = data;
  if (typeof data === 'string') {
    try {
      message = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!message || typeof message !== 'object') return null;
  const num = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  const update: PlayerUpdate = {};
  const put = (key: keyof PlayerUpdate, value: unknown) => {
    const n = num(value);
    if (n !== undefined) update[key] = n;
  };
  switch (message.event) {
    case 'initialDelivery':
    case 'infoDelivery':
    case 'onReady': {
      const info = message.info && typeof message.info === 'object' ? message.info : {};
      put('time', info.currentTime);
      put('state', info.playerState);
      put('rate', info.playbackRate);
      put('duration', info.duration);
      return update;
    }
    case 'onStateChange':
      put('state', message.info);
      return update;
    case 'onPlaybackRateChange':
      put('rate', message.info);
      return update;
    default:
      return null;
  }
}

export interface Player {
  readonly iframe: HTMLIFrameElement;
  /** True once the player has answered */
  readonly connected: boolean;
  /** True when the player never answered (10 s); a reload tries again */
  readonly gaveUp: boolean;
  seek(time: number): void;
  play(): void;
  pause(): void;
  onUpdate(listener: (update: PlayerUpdate) => void): void;
  destroy(): void;
}

export class YouTubePlayer implements Player {
  connected = false;
  gaveUp = false;
  private listeners: ((update: PlayerUpdate) => void)[] = [];
  private hello: number | undefined;
  private readonly onMessage = (event: MessageEvent): void => {
    if (event.source !== this.iframe.contentWindow || !YT_ORIGIN.test(event.origin)) return;
    const update = readMessage(event.data);
    if (!update) return;
    if (!this.connected) {
      this.connected = true;
      this.gaveUp = false;
      this.stopHello();
      this.subscribe();
    }
    this.listeners.forEach(listener => listener(update));
  };
  // a new src (or a reload) is a new player: say hello again
  private readonly onLoad = (): void => {
    this.connected = false;
    this.startHello();
  };

  constructor(readonly iframe: HTMLIFrameElement, private readonly win: Window = window) {
    win.addEventListener('message', this.onMessage);
    iframe.addEventListener('load', this.onLoad);
    this.startHello();
  }

  seek(time: number): void {
    this.command('seekTo', [time, true]);
  }

  play(): void {
    this.command('playVideo');
  }

  pause(): void {
    this.command('pauseVideo');
  }

  onUpdate(listener: (update: PlayerUpdate) => void): void {
    this.listeners.push(listener);
  }

  destroy(): void {
    this.win.removeEventListener('message', this.onMessage);
    this.iframe.removeEventListener('load', this.onLoad);
    this.stopHello();
    this.listeners = [];
  }

  private post(message: Record<string, unknown>): void {
    const target = this.iframe.contentWindow;
    if (!target) return;
    let origin: string;
    try {
      origin = new URL(this.iframe.src).origin;
    } catch {
      return;
    }
    target.postMessage(JSON.stringify({ ...message, id: 1, channel: 'widget' }), origin);
  }

  private command(func: string, args: unknown[] = []): void {
    this.post({ event: 'command', func, args });
  }

  private subscribe(): void {
    this.command('addEventListener', ['onStateChange']);
    this.command('addEventListener', ['onPlaybackRateChange']);
  }

  private startHello(): void {
    this.stopHello();
    this.gaveUp = false;
    const started = Date.now();
    const say = (): void => {
      if (this.connected) {
        this.stopHello();
      } else if (Date.now() - started >= HELLO_FOR) {
        this.stopHello();
        this.gaveUp = true;
      } else {
        this.post({ event: 'listening' });
      }
    };
    say();
    this.hello = this.win.setInterval(say, HELLO_EVERY);
  }

  private stopHello(): void {
    if (this.hello !== undefined) {
      this.win.clearInterval(this.hello);
      this.hello = undefined;
    }
  }
}

/**
 * Calls back with the figure's iframe: now if it's there, and whenever EmbedVideo
 * adds a new one (its embedVideo.iframeChanged hook, through `subscribe`; a
 * MutationObserver covers an EmbedVideo without that hook).
 */
export function watchIframe(
  figure: HTMLElement,
  found: (iframe: HTMLIFrameElement) => void,
  subscribe: (listener: (data: { container?: Element } | undefined) => void) => void,
): void {
  let seen: HTMLIFrameElement | null = null;
  const check = (): void => {
    const iframe = figure.querySelector('iframe');
    if (iframe && iframe !== seen) {
      seen = iframe;
      found(iframe);
    }
  };
  subscribe(data => {
    if (!data || !data.container || data.container === figure) check();
  });
  if (typeof MutationObserver === 'function') {
    new MutationObserver(check).observe(figure, { childList: true, subtree: true });
  }
  check();
}
```

(`let message: any` is the one deliberate `any`: it's untyped JSON from another origin, and every field read from it goes through `num()` or an `===` comparison.)

- [ ] **Step 4: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/player.test.ts`
Expected: PASS. If the jsdom frame fires `load` late and the "says listening" count is off, the `await` in `beforeEach` is what prevents it; raise it to 50 ms rather than loosening the assertions.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/player.ts src/gadgets/contents/ColorCodedLyrics/player.test.ts
git commit -m "feat(lyrics): YouTube player over postMessage, EmbedVideo iframe watcher

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Consent

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/consent.ts`
- Create: `src/gadgets/contents/ColorCodedLyrics/fixtures.ts` (EmbedVideo markup shared by this test and Task 9's)
- Test: `src/gadgets/contents/ColorCodedLyrics/consent.test.ts`

- [ ] **Step 1: Write the fixture**

`fixtures.ts` (test-only; nothing imports it from the gadget, so the build never includes it):

```ts
/** EmbedVideo 4.3.0's markup for {{#ev:youtube|ID}} before the video is loaded */
export const FIGURE = `<figure class="embedvideo" data-service="youtube" data-mw-iframeconfig='{"src":"https://www.youtube-nocookie.com/embed/ID?autoplay=1"}'>
<div class="embedvideo-wrapper"><div class="embedvideo-consent" data-show-privacy-notice="1" data-remember-consent="">
<div class="embedvideo-overlay"><div class="embedvideo-loader"><button type="button" class="embedvideo-loader__fakeButton">Load video</button>
<div class="embedvideo-loader__footer"><div class="embedvideo-loader__service">YouTube</div></div></div>
<div class="embedvideo-privacyNotice hidden"><div class="embedvideo-privacyNotice__content">YouTube might collect personal data. <a href="https://www.youtube.com/howyoutubeworks/privacy/" class="embedvideo-privacyNotice__link">Privacy Policy</a></div>
<div class="embedvideo-privacyNotice__buttons"><button class="embedvideo-privacyNotice__continue">Continue</button><button class="embedvideo-privacyNotice__dismiss">Dismiss</button></div></div></div></div></div></figure>`;
```

- [ ] **Step 2: Write the failing test**

```ts
import { needsNotice, loadVideo, consentPopup } from './consent.js';
import { FIGURE } from './fixtures.js';

function figure(): HTMLElement {
  document.body.innerHTML = FIGURE;
  return document.querySelector('figure')!;
}
const store = (value: string | null) => ({ getItem: () => value });
const rect = { left: 100, top: 200, bottom: 220, right: 300, width: 200, height: 20 } as DOMRect;

afterEach(() => { document.body.innerHTML = ''; });

describe('needsNotice', () => {
  test('until the reader accepts it this session', () => {
    const fig = figure();
    expect(needsNotice(fig, { session: store(null), local: store('1') })).toBe(true);
    expect(needsNotice(fig, { session: store('1'), local: store(null) })).toBe(false);
  });
  test('remembered consent lives in localStorage', () => {
    const fig = figure();
    fig.querySelector<HTMLElement>('.embedvideo-consent')!.dataset.rememberConsent = '1';
    expect(needsNotice(fig, { session: store(null), local: store('1') })).toBe(false);
  });
  test('no notice shown, or the video already loaded', () => {
    const fig = figure();
    fig.querySelector<HTMLElement>('.embedvideo-consent')!.dataset.showPrivacyNotice = '0';
    expect(needsNotice(fig, { session: null, local: null })).toBe(false);
    fig.querySelector('.embedvideo-consent')!.remove();
    expect(needsNotice(fig, { session: null, local: null })).toBe(false);
  });
  test('storage that throws means asking', () => {
    const fig = figure();
    const broken = { getItem: () => { throw new Error('blocked'); } };
    expect(needsNotice(fig, { session: broken, local: broken })).toBe(true);
  });
});

describe('loadVideo', () => {
  test("after the reader agreed: presses EmbedVideo's own Continue", () => {
    const fig = figure();
    const pressed = jest.fn();
    fig.querySelector('.embedvideo-privacyNotice__continue')!.addEventListener('click', pressed);
    loadVideo(fig, true);
    expect(pressed).toHaveBeenCalledTimes(1);
  });
  test('when no notice is needed: clicks the overlay, as "Load video" does', () => {
    const fig = figure();
    const pressed = jest.fn();
    const opened = jest.fn();
    fig.querySelector('.embedvideo-privacyNotice__continue')!.addEventListener('click', pressed);
    fig.querySelector('.embedvideo-consent')!.addEventListener('click', opened);
    loadVideo(fig, false);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(pressed).not.toHaveBeenCalled();
  });
});

describe('consentPopup', () => {
  test("shows EmbedVideo's notice and button labels by the line", () => {
    const fig = figure();
    consentPopup(document, fig, rect, () => {});
    const popup = document.querySelector<HTMLElement>('.ccl-consent')!;
    expect(popup.getAttribute('role')).toBe('dialog');
    expect(popup.getAttribute('aria-label')).toBe('YouTube');
    expect(popup.querySelector('.ccl-consent__text')!.textContent).toBe('YouTube might collect personal data. Privacy Policy');
    expect(popup.querySelector('a')!.getAttribute('href')).toBe('https://www.youtube.com/howyoutubeworks/privacy/');
    expect(popup.querySelector('.ccl-consent__continue')!.textContent).toBe('Continue');
    expect(popup.querySelector('.ccl-consent__dismiss')!.textContent).toBe('Dismiss');
    expect(popup.style.top).toBe('228px');
    expect(document.activeElement).toBe(popup.querySelector('.ccl-consent__continue'));
  });

  test('Continue closes it and goes on', () => {
    const onContinue = jest.fn();
    consentPopup(document, figure(), rect, onContinue);
    document.querySelector<HTMLElement>('.ccl-consent__continue')!.click();
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.ccl-consent')).toBeNull();
  });

  test('Dismiss, Escape and a click outside close it without going on', () => {
    const onContinue = jest.fn();
    consentPopup(document, figure(), rect, onContinue);
    document.querySelector<HTMLElement>('.ccl-consent__dismiss')!.click();
    expect(document.querySelector('.ccl-consent')).toBeNull();

    consentPopup(document, figure(), rect, onContinue);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.ccl-consent')).toBeNull();

    consentPopup(document, figure(), rect, onContinue);
    const popup = document.querySelector('.ccl-consent')!;
    popup.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(document.querySelector('.ccl-consent')).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(document.querySelector('.ccl-consent')).toBeNull();
    expect(onContinue).not.toHaveBeenCalled();
  });

  test('no notice to show: no popup', () => {
    const fig = figure();
    fig.querySelector('.embedvideo-privacyNotice__content')!.remove();
    expect(consentPopup(document, fig, rect, () => {})).toBeNull();
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/consent.test.ts`
Expected: FAIL, `Cannot find module './consent.js'`.

- [ ] **Step 4: Implement**

```ts
/**
 * Loading the video from a lyric line, through EmbedVideo's own consent step.
 *
 * EmbedVideo shows a privacy notice before it loads a video. A reader who clicks a
 * lyric line before the video is loaded gets that notice in a popup by the line
 * (the page never scrolls up to the player), and its Continue presses EmbedVideo's
 * own Continue button, so EmbedVideo stores the consent and builds the player
 * itself. The popup's text, link and button labels are copied from EmbedVideo's
 * notice on the page, so they say whatever EmbedVideo says.
 */

export interface ConsentStores {
  session: Pick<Storage, 'getItem'> | null;
  local: Pick<Storage, 'getItem'> | null;
}

/** Whether EmbedVideo would show its notice first: it has one, and it hasn't been accepted */
export function needsNotice(figure: HTMLElement, stores: ConsentStores): boolean {
  const consent = figure.querySelector<HTMLElement>('.embedvideo-consent');
  if (!consent || consent.dataset.showPrivacyNotice !== '1') return false;
  // EmbedVideo keeps remembered consent in localStorage, otherwise for the session
  const store = consent.dataset.rememberConsent === '1' ? stores.local : stores.session;
  try {
    return !store || store.getItem(`ev-${figure.dataset.service}-consent-given`) !== '1';
  } catch {
    return true;
  }
}

/**
 * Loads the video through EmbedVideo: `agreed` (the reader pressed our Continue)
 * presses its Continue; otherwise it clicks the overlay as "Load video" would,
 * which loads straight away when no notice is needed.
 */
export function loadVideo(figure: HTMLElement, agreed: boolean): void {
  const consent = figure.querySelector<HTMLElement>('.embedvideo-consent');
  if (!consent) return;
  const proceed = agreed ? consent.querySelector<HTMLElement>('.embedvideo-privacyNotice__continue') : null;
  (proceed || consent).click();
}

export interface ConsentPopup {
  close(): void;
}

const GAP = 8;

/** The notice in a popup under (or above) `at`; null when the figure has no notice */
export function consentPopup(doc: Document, figure: HTMLElement, at: DOMRect, onContinue: () => void): ConsentPopup | null {
  const notice = figure.querySelector('.embedvideo-privacyNotice__content');
  if (!notice) return null;
  const textOf = (selector: string, fallback: string): string => {
    const el = figure.querySelector(selector);
    return (el && el.textContent ? el.textContent : fallback).trim();
  };
  const button = (className: string, label: string): HTMLButtonElement => {
    const el = doc.createElement('button');
    el.type = 'button';
    el.className = className;
    el.textContent = label;
    return el;
  };

  const box = doc.createElement('div');
  box.className = 'ccl-consent';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', textOf('.embedvideo-loader__service', 'Video'));
  const text = notice.cloneNode(true) as HTMLElement;
  text.className = 'ccl-consent__text';
  const buttons = doc.createElement('div');
  buttons.className = 'ccl-consent__buttons';
  const yes = button('ccl-consent__continue', textOf('.embedvideo-privacyNotice__continue', 'Continue'));
  const no = button('ccl-consent__dismiss', textOf('.embedvideo-privacyNotice__dismiss', 'Dismiss'));
  buttons.append(yes, no);
  box.append(text, buttons);
  doc.body.appendChild(box);

  const view = doc.defaultView;
  const width = view ? view.innerWidth : 1024;
  const height = view ? view.innerHeight : 768;
  const size = box.getBoundingClientRect();
  const left = Math.min(Math.max(GAP, at.left), Math.max(GAP, width - size.width - GAP));
  const below = at.bottom + GAP;
  const top = below + size.height > height - GAP ? Math.max(GAP, at.top - size.height - GAP) : below;
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close();
  };
  const onOutside = (event: Event): void => {
    if (!(event.target instanceof Node) || !box.contains(event.target)) close();
  };
  function close(): void {
    box.remove();
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('pointerdown', onOutside, true);
  }
  yes.addEventListener('click', () => {
    close();
    onContinue();
  });
  no.addEventListener('click', close);
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('pointerdown', onOutside, true);
  yes.focus();
  return { close };
}
```

- [ ] **Step 5: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/consent.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/consent.ts src/gadgets/contents/ColorCodedLyrics/consent.test.ts src/gadgets/contents/ColorCodedLyrics/fixtures.ts
git commit -m "feat(lyrics): EmbedVideo consent popup by the clicked line

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Follow lyrics

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/follow.ts`
- Test: `src/gadgets/contents/ColorCodedLyrics/follow.test.ts`

Rules (spec §3, "Follow lyrics", as refined in the plan):
- On by default; it scrolls only when the caller allows it (the player mostly out of view, and not full screen).
- The reader's own scrolling is judged when it stops: if the lit line is still on screen, following keeps on (they scrolled from the video down to the lyrics); if it's off screen, following stops. Scrolling back to the lit line turns it on again; so do clicking a line and "Follow lyrics" (the caller's `set(true)`).

- [ ] **Step 1: Write the failing test**

```ts
import { Follower, SETTLE } from './follow.js';

const place = (top: number, height = 30): HTMLElement => {
  const el = document.createElement('span');
  el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  return el;
};

describe('Follower', () => {
  let lit: HTMLElement | null;
  let changes: boolean[];
  let follower: Follower;

  beforeEach(() => {
    jest.useFakeTimers();
    window.scrollBy = jest.fn();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    lit = null;
    changes = [];
    follower = new Follower(window, () => lit, on => changes.push(on));
  });
  afterEach(() => {
    follower.destroy();
    jest.useRealTimers();
  });

  test('scrolls a line outside the middle band to the middle', () => {
    follower.reveal(place(700), true);
    expect(window.scrollBy).toHaveBeenCalledWith({ top: 715 - 400, behavior: 'smooth' });
  });

  test('leaves a line in the middle band alone', () => {
    follower.reveal(place(300), true);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  test('not when off, not when the caller says no', () => {
    follower.reveal(place(700), false);
    follower.set(false);
    follower.reveal(place(700), true);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  test('jumps instead of gliding under reduced motion', () => {
    window.matchMedia = jest.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    follower.reveal(place(700), true);
    expect(window.scrollBy).toHaveBeenCalledWith({ top: 315, behavior: 'auto' });
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  test('scrolling the lit line off screen stops following', () => {
    lit = place(-200);
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(false);
    expect(changes).toEqual([false]);
  });

  test('scrolling with the lit line still on screen keeps following', () => {
    lit = place(500);
    window.dispatchEvent(new Event('touchmove'));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(true);
    expect(changes).toEqual([]);
  });

  test('scrolling back to the lit line turns it on again', () => {
    follower.set(false);
    lit = place(500);
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE);
    expect(changes).toEqual([false, true]);
  });

  test('judged only once the scroll stops', () => {
    lit = place(-200);
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE - 50);
    window.dispatchEvent(new Event('scroll')); // still gliding
    jest.advanceTimersByTime(SETTLE - 50);
    expect(follower.on).toBe(true);
    jest.advanceTimersByTime(50);
    expect(follower.on).toBe(false);
  });

  test('our own scrolling is not the reader scrolling', () => {
    lit = place(-200);
    window.dispatchEvent(new Event('scroll'));
    jest.advanceTimersByTime(SETTLE * 2);
    expect(follower.on).toBe(true);
  });

  test('scroll keys count, but not Space on a button', () => {
    lit = place(-200);
    const button = document.createElement('button');
    document.body.appendChild(button);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(false);
    button.remove();
  });

  test('nothing lit: scrolling changes nothing', () => {
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/follow.test.ts`
Expected: FAIL, `Cannot find module './follow.js'`.

- [ ] **Step 3: Implement**

```ts
/**
 * "Follow lyrics": keeping the lit line in the middle of the screen while the video
 * plays. The caller says when scrolling is allowed (not while the reader watches the
 * player, not in full screen).
 *
 * The reader's own scrolling (wheel, touch, scroll keys) is judged once it stops:
 * with the lit line still on screen, following carries on (say, they scrolled from
 * the video down to the lyrics); with it scrolled off screen, following stops.
 * Scrolling back to the lit line, clicking a line or "Follow lyrics" turn it on.
 * Our own scrolling has no wheel/touch/key input, so it never counts.
 */
export const BAND: [number, number] = [0.2, 0.8];
export const SETTLE = 250;

const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);
// keys pressed here type or press a control instead of scrolling
const CONTROLS = 'input, textarea, select, button, [contenteditable=""], [contenteditable="true"]';

export class Follower {
  on = true;
  private settle: number | undefined;
  private readonly onUser = (): void => {
    this.win.clearTimeout(this.settle);
    this.settle = this.win.setTimeout(() => this.settled(), SETTLE);
  };
  // a scroll still gliding after the reader's input pushes the judgment back
  private readonly onScroll = (): void => {
    if (this.settle !== undefined) this.onUser();
  };
  private readonly onKey = (event: KeyboardEvent): void => {
    if (!SCROLL_KEYS.has(event.key)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest(CONTROLS)) return;
    this.onUser();
  };

  constructor(
    private readonly win: Window,
    private readonly litLine: () => Element | null,
    private readonly changed: (on: boolean) => void,
  ) {
    win.addEventListener('wheel', this.onUser, { passive: true });
    win.addEventListener('touchmove', this.onUser, { passive: true });
    win.addEventListener('scroll', this.onScroll, { passive: true });
    win.addEventListener('keydown', this.onKey);
  }

  set(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    this.changed(on);
  }

  /** Scrolls the line to the middle when following, allowed, and it's outside the middle band */
  reveal(line: Element | null, allowed: boolean): void {
    if (!this.on || !allowed || !line) return;
    const rect = line.getBoundingClientRect();
    const height = this.win.innerHeight;
    if (rect.top >= height * BAND[0] && rect.bottom <= height * BAND[1]) return;
    const reduce = typeof this.win.matchMedia === 'function'
      && this.win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.win.scrollBy({ top: rect.top + rect.height / 2 - height / 2, behavior: reduce ? 'auto' : 'smooth' });
  }

  destroy(): void {
    this.win.clearTimeout(this.settle);
    this.win.removeEventListener('wheel', this.onUser);
    this.win.removeEventListener('touchmove', this.onUser);
    this.win.removeEventListener('scroll', this.onScroll);
    this.win.removeEventListener('keydown', this.onKey);
  }

  private settled(): void {
    this.settle = undefined;
    const line = this.litLine();
    if (!line) return;
    const rect = line.getBoundingClientRect();
    this.set(rect.bottom > 0 && rect.top < this.win.innerHeight);
  }
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/follow.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/follow.ts src/gadgets/contents/ColorCodedLyrics/follow.test.ts
git commit -m "feat(lyrics): follow the lit line, judged on where the reader stops scrolling

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Floating bar

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/bar.ts`
- Test: `src/gadgets/contents/ColorCodedLyrics/bar.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { createBar } from './bar.js';

describe('createBar', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('starts hidden on <body>, shows on request', () => {
    const bar = createBar(document, { toggle: () => {}, follow: () => {} });
    expect(bar.el.parentElement).toBe(document.body);
    expect(bar.el.hidden).toBe(true);
    bar.show(true);
    expect(bar.el.hidden).toBe(false);
  });

  test('play/pause button says what it will do', () => {
    const toggle = jest.fn();
    const bar = createBar(document, { toggle, follow: () => {} });
    const play = bar.el.querySelector<HTMLButtonElement>('.ccl-bar__play')!;
    expect(play.getAttribute('aria-label')).toBe('Play');
    bar.setPlaying(true);
    expect(play.getAttribute('aria-label')).toBe('Pause');
    expect(play.dataset.playing).toBe('true');
    play.click();
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  test('time, with the length when known', () => {
    const bar = createBar(document, { toggle: () => {}, follow: () => {} });
    const time = bar.el.querySelector('.ccl-bar__time')!;
    bar.setTime(62.4, 0);
    expect(time.textContent).toBe('1:02');
    bar.setTime(62.4, 225);
    expect(time.textContent).toBe('1:02 / 3:45');
  });

  test('"Follow lyrics" only while following is off', () => {
    const follow = jest.fn();
    const bar = createBar(document, { toggle: () => {}, follow });
    const button = bar.el.querySelector<HTMLButtonElement>('.ccl-bar__follow')!;
    expect(button.hidden).toBe(true);
    bar.setFollowing(false);
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe('Follow lyrics');
    button.click();
    expect(follow).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/bar.test.ts`
Expected: FAIL, `Cannot find module './bar.js'`.

- [ ] **Step 3: Implement**

```ts
/**
 * The floating bar: play/pause, the time, and "Follow lyrics" while following is
 * off. sync.ts shows it while the video is loaded but its player is out of view, so
 * a reader down in the lyrics can pause without scrolling back up.
 */
import { formatTime } from './timing.js';

export interface Bar {
  el: HTMLDivElement;
  show(visible: boolean): void;
  setPlaying(playing: boolean): void;
  setTime(time: number, duration: number): void;
  setFollowing(on: boolean): void;
}

export function createBar(doc: Document, actions: { toggle(): void; follow(): void }): Bar {
  const el = doc.createElement('div');
  el.className = 'ccl-bar';
  el.hidden = true;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Video');

  const play = doc.createElement('button');
  play.type = 'button';
  play.className = 'ccl-bar__play';
  play.addEventListener('click', () => actions.toggle());

  const time = doc.createElement('span');
  time.className = 'ccl-bar__time';

  const follow = doc.createElement('button');
  follow.type = 'button';
  follow.className = 'ccl-bar__follow';
  follow.textContent = 'Follow lyrics';
  follow.hidden = true;
  follow.addEventListener('click', () => actions.follow());

  el.append(play, time, follow);
  doc.body.appendChild(el);

  let shown = '';
  const bar: Bar = {
    el,
    show: visible => { el.hidden = !visible; },
    setPlaying: playing => {
      play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      play.dataset.playing = String(playing);
    },
    setTime: (t, duration) => {
      const text = duration > 0 ? `${formatTime(t)} / ${formatTime(duration)}` : formatTime(t);
      if (text !== shown) {
        time.textContent = text;
        shown = text;
      }
    },
    setFollowing: on => { follow.hidden = on; },
  };
  bar.setPlaying(false);
  return bar;
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/bar.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/bar.ts src/gadgets/contents/ColorCodedLyrics/bar.test.ts
git commit -m "feat(lyrics): floating play/pause bar for the PV

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: LyricsSync

**Files:**
- Create: `src/gadgets/contents/ColorCodedLyrics/sync.ts`
- Test: `src/gadgets/contents/ColorCodedLyrics/sync.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { LyricsSync, ACTIVE, TIMED_PART, TIMED_LINE, type SyncEnv } from './sync.js';
import { STATE, type PlayerUpdate } from './clock.js';
import type { Player } from './player.js';
import { FIGURE } from './fixtures.js';

const TABLE = `<table class="ccl-lyrics"><tbody>
<tr><th>Japanese</th><th>Romaji</th></tr>
<tr class="sxfn lan" data-t="0:10"><td>ja one</td><td>ro one <a href="#x">link</a></td></tr>
<tr class="sxfn suchi" data-t="0:20 0:24"><td>ja two a
<p>ja two b
</p></td><td>ro two a
<p>ro two b
</p></td></tr>
<tr class="sxfn kosame" data-t="0:24"><td>ja three</td><td>ro three</td></tr>
<tr class="sxfn"><td colspan="2">untimed</td></tr>
</tbody></table>`;

class FakePlayer implements Player {
  connected = false;
  gaveUp = false;
  seek = jest.fn();
  play = jest.fn();
  pause = jest.fn();
  destroy = jest.fn();
  private listeners: ((update: PlayerUpdate) => void)[] = [];
  constructor(readonly iframe: HTMLIFrameElement) {}
  onUpdate(listener: (update: PlayerUpdate) => void): void { this.listeners.push(listener); }
  report(update: PlayerUpdate): void {
    this.connected = true;
    this.listeners.forEach(listener => listener(update));
  }
}

let now: number;
let frames: Map<number, () => void>;
let nextFrame = 1;
let inView: (visible: boolean) => void;
let iframeFound: (iframe: HTMLIFrameElement) => void;
let players: FakePlayer[];
let session: string | null;
let sync: LyricsSync;

function setup(table = TABLE): void {
  document.body.innerHTML = `<div class="mw-parser-output">${FIGURE}${table}</div>`;
  now = 0;
  frames = new Map();
  players = [];
  session = null;
  const env: SyncEnv = {
    win: window,
    doc: document,
    now: () => now,
    frame: cb => { const id = nextFrame++; frames.set(id, cb); return id; },
    cancelFrame: id => { frames.delete(id); },
    stores: { session: { getItem: () => session }, local: null },
    observe: (_el, cb) => { inView = cb; },
    connect: iframe => { const player = new FakePlayer(iframe); players.push(player); return player; },
    watch: (_figure, found) => { iframeFound = found; },
  };
  sync = new LyricsSync(document.querySelector<HTMLElement>('figure')!, env);
  sync.refresh();
}
const runFrames = () => { const due = Array.from(frames.values()); frames.clear(); due.forEach(cb => cb()); };
const lit = () => Array.from(document.querySelectorAll(`.${ACTIVE}`)).map(el => el.textContent);
const line = (text: string) => Array.from(document.querySelectorAll<HTMLElement>('.ccl-line')).find(el => el.textContent === text)!;
const rows = () => document.querySelectorAll('tr');
const config = () => JSON.parse(document.querySelector<HTMLElement>('figure')!.dataset.mwIframeconfig!).src as string;
function loadPlayer(): FakePlayer {
  const iframe = document.createElement('iframe');
  document.querySelector('.embedvideo-wrapper')!.appendChild(iframe);
  iframeFound(iframe);
  return players[players.length - 1];
}
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

beforeAll(() => { window.scrollBy = jest.fn(); });
afterEach(() => {
  sync.destroy();
  document.body.innerHTML = '';
});

describe('reading the page', () => {
  test('marks timed parts and wraps their lines', () => {
    setup();
    expect(rows()[1].classList.contains(TIMED_PART)).toBe(true);
    expect(rows()[4].classList.contains(TIMED_PART)).toBe(false);
    expect(Array.from(rows()[2].querySelectorAll('.ccl-line')).map(l => l.textContent))
      .toEqual(['ja two a', 'ja two b', 'ro two a', 'ro two b']);
    expect(line('ja two b').classList.contains(TIMED_LINE)).toBe(true);
    expect(rows()[4].querySelector('.ccl-line')).toBeNull();
  });

  test('asks for the player API before the reader loads the video', () => {
    setup();
    expect(config()).toContain('enablejsapi=1');
    expect(config()).toContain(`origin=${encodeURIComponent(location.origin)}`);
  });

  test('running again keeps everything as it is', () => {
    setup();
    const before = document.querySelector('table')!.innerHTML;
    sync.refresh();
    expect(document.querySelector('table')!.innerHTML).toBe(before);
  });

  test('warns once about a time it cannot read', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    setup(TABLE.replace('data-t="0:10"', 'data-t="0:1O"'));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(line('ja one').classList.contains(TIMED_LINE)).toBe(false);
    sync.refresh();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('the highlight', () => {
  test('nothing is lit before the video loads', () => {
    setup();
    expect(lit()).toEqual([]);
  });

  test('lights the line being sung in every column', () => {
    setup();
    loadPlayer().report({ time: 20.5, state: STATE.PLAYING });
    expect(lit()).toEqual(['ja two a', 'ro two a']);
  });

  test('lines with the same time light together, across parts', () => {
    setup();
    loadPlayer().report({ time: 24, state: STATE.PAUSED });
    expect(lit()).toEqual(['ja two b', 'ro two b', 'ja three', 'ro three']);
  });

  test('runs on between reports and stops when paused', () => {
    setup();
    const player = loadPlayer();
    player.report({ time: 9.5, state: STATE.PLAYING });
    expect(lit()).toEqual([]);
    now = 1000;
    runFrames();
    expect(lit()).toEqual(['ja one', 'ro one link']);
    player.report({ state: STATE.PAUSED });
    expect(frames.size).toBe(0);
    now = 60000;
    expect(lit()).toEqual(['ja one', 'ro one link']);
  });

  test('clears when the video ends', () => {
    setup();
    const player = loadPlayer();
    player.report({ time: 24, state: STATE.PLAYING });
    player.report({ state: STATE.ENDED });
    expect(lit()).toEqual([]);
  });
});

describe('clicking a line', () => {
  test('seeks there and lights it at once, keeping pause', () => {
    setup();
    const player = loadPlayer();
    player.report({ time: 0, state: STATE.PAUSED });
    click(line('ro two b'));
    expect(player.seek).toHaveBeenCalledWith(24);
    expect(lit()).toContain('ja two b');
    expect(player.play).not.toHaveBeenCalled();
  });

  test("outside the lines: the part's first time", () => {
    setup();
    const player = loadPlayer();
    player.report({ time: 0, state: STATE.PAUSED });
    click((rows()[2] as HTMLTableRowElement).cells[1]);
    expect(player.seek).toHaveBeenCalledWith(20);
  });

  test('links, untimed parts and text selections do not seek', () => {
    setup();
    const player = loadPlayer();
    player.report({ time: 0, state: STATE.PAUSED });
    click(document.querySelector('a[href="#x"]')!);
    click((rows()[4] as HTMLTableRowElement).cells[0]);
    const range = document.createRange();
    range.selectNodeContents(line('ja one'));
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    click(line('ja one'));
    window.getSelection()!.removeAllRanges();
    expect(player.seek).not.toHaveBeenCalled();
  });

  test('while the player is still connecting: seeks once it answers', () => {
    setup();
    const player = loadPlayer();
    click(line('ja one'));
    expect(player.seek).not.toHaveBeenCalled();
    player.report({ time: 0, state: STATE.PLAYING });
    expect(player.seek).toHaveBeenCalledWith(10);
  });

  test('a player that never answered is reloaded at the line', () => {
    setup();
    const player = loadPlayer();
    player.iframe.src = 'https://www.youtube-nocookie.com/embed/ID?enablejsapi=1';
    player.gaveUp = true;
    click(line('ja three'));
    expect(player.iframe.src).toContain('start=24');
    expect(player.iframe.src).toContain('autoplay=1');
  });
});

describe('before the video is loaded', () => {
  test('a click opens the privacy notice by the line; Continue loads the video there', () => {
    setup();
    const pressed = jest.fn();
    document.querySelector('.embedvideo-privacyNotice__continue')!.addEventListener('click', pressed);
    click(line('ja two b'));
    const popup = document.querySelector('.ccl-consent')!;
    expect(popup.textContent).toContain('YouTube might collect personal data.');
    expect(pressed).not.toHaveBeenCalled();
    expect(config()).not.toContain('start=');
    popup.querySelector<HTMLElement>('.ccl-consent__continue')!.click();
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(config()).toContain('start=24');
    const player = loadPlayer();
    player.report({ time: 24, state: STATE.PLAYING });
    expect(player.seek).toHaveBeenCalledWith(24);
  });

  test('Dismiss leaves the video unloaded and its start alone', () => {
    setup();
    const pressed = jest.fn();
    document.querySelector('.embedvideo-privacyNotice__continue')!.addEventListener('click', pressed);
    click(line('ja one'));
    document.querySelector<HTMLElement>('.ccl-consent__dismiss')!.click();
    expect(document.querySelector('.ccl-consent')).toBeNull();
    expect(pressed).not.toHaveBeenCalled();
    expect(config()).not.toContain('start=');
  });

  test('with consent already given this session it loads straight away', () => {
    setup();
    session = '1';
    const opened = jest.fn();
    document.querySelector('.embedvideo-consent')!.addEventListener('click', opened);
    click(line('ja one'));
    expect(document.querySelector('.ccl-consent')).toBeNull();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(config()).toContain('start=10');
  });
});

describe('the bar', () => {
  const bar = () => document.querySelector<HTMLElement>('.ccl-bar')!;
  const fullscreen = (el: Element | null) => {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el });
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  afterEach(() => { delete (document as { fullscreenElement?: unknown }).fullscreenElement; });

  test('shows while the video plays out of view; not in full screen or after the end', () => {
    setup();
    const player = loadPlayer();
    player.report({ time: 5, state: STATE.PLAYING, duration: 225 });
    expect(bar().hidden).toBe(true);
    inView(false);
    expect(bar().hidden).toBe(false);
    expect(bar().textContent).toContain('0:05 / 3:45');
    fullscreen(player.iframe);
    expect(bar().hidden).toBe(true);
    fullscreen(null);
    expect(bar().hidden).toBe(false);
    player.report({ state: STATE.ENDED });
    expect(bar().hidden).toBe(true);
  });

  test('plays and pauses', () => {
    setup();
    const player = loadPlayer();
    player.report({ time: 1, state: STATE.PLAYING });
    bar().querySelector<HTMLElement>('.ccl-bar__play')!.click();
    expect(player.pause).toHaveBeenCalledTimes(1);
    player.report({ state: STATE.PAUSED });
    bar().querySelector<HTMLElement>('.ccl-bar__play')!.click();
    expect(player.play).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/sync.test.ts`
Expected: FAIL, `Cannot find module './sync.js'`.

- [ ] **Step 3: Implement**

```ts
/**
 * Lyrics–video sync: lights the line being sung while the page's YouTube PV plays,
 * and seeks the video to a line when it's clicked. Editors time lines with data-t
 * on a lyric part (see timing.ts). Spec:
 * docs/superpowers/specs/2026-12-15-lyrics-video-sync-design.md
 *
 * Everything outside the page (the clock, frames, storage, the player, the
 * IntersectionObserver) comes in through SyncEnv, so the whole flow runs in tests.
 */
import { parseTimes, lineTimes, buildCues, activeAt, cueKey, type Cue } from './timing.js';
import { wrapLines } from './lines.js';
import { Clock, STATE, type PlayerUpdate } from './clock.js';
import { patchIframeConfig, reloadAt, type Player } from './player.js';
import { needsNotice, loadVideo, consentPopup, type ConsentStores, type ConsentPopup } from './consent.js';
import { Follower } from './follow.js';
import { createBar, type Bar } from './bar.js';

export const ACTIVE = 'ccl-line--active';
export const TIMED_LINE = 'ccl-line--timed';
export const TIMED_PART = 'ccl-timed';
/** The lyric parts with times */
export const TIMED_PARTS = '.mw-parser-output tr[data-t], .mw-parser-output div[data-t]';
/** Lines light this much early, so a seek landing a hair before a line's time still lights it */
export const LEAD = 0.1;

export interface SyncEnv {
  win: Window;
  doc: Document;
  /** Milliseconds, like performance.now() */
  now(): number;
  frame(cb: () => void): number;
  cancelFrame(id: number): void;
  stores: ConsentStores;
  /** Calls back whenever the player becomes mostly in view or mostly out of it */
  observe(figure: Element, cb: (inView: boolean) => void): void;
  /** Wraps EmbedVideo's iframe in a Player */
  connect(iframe: HTMLIFrameElement): Player;
  /** Calls back with each new iframe in the figure */
  watch(figure: HTMLElement, found: (iframe: HTMLIFrameElement) => void): void;
}

interface Part {
  el: HTMLElement;
  /** lines[cell][i]: line i of each cell (a <div> part is its own single cell) */
  lines: HTMLElement[][];
  /** Each line's time (lineTimes), null for none */
  times: (number | null)[];
}

export class LyricsSync {
  private parts: Part[] = [];
  private cues: Cue[] = [];
  private readonly clock = new Clock();
  private player: Player | null = null;
  private lit: HTMLElement[] = [];
  private litKey = '';
  private frameId: number | null = null;
  private inView = true;
  private everPlayed = false;
  /** A seek waiting for the player to answer */
  private pending: number | null = null;
  private popup: ConsentPopup | null = null;
  private readonly bar: Bar;
  private readonly follower: Follower;
  private readonly onClick = (event: MouseEvent): void => this.clicked(event);
  private readonly onFullscreen = (): void => {
    this.updateBar();
    if (!this.fullscreen()) this.reveal();
  };
  private readonly onVisibility = (): void => this.tick();
  private readonly loop = (): void => {
    this.frameId = null;
    this.tick();
  };

  constructor(readonly figure: HTMLElement, private readonly env: SyncEnv) {
    patchIframeConfig(figure, { enablejsapi: '1', origin: env.win.location.origin });
    this.bar = createBar(env.doc, {
      toggle: () => this.toggle(),
      follow: () => {
        this.follower.set(true);
        this.reveal();
      },
    });
    this.follower = new Follower(env.win, () => this.litLine(), on => this.bar.setFollowing(on));
    env.observe(figure, inView => {
      this.inView = inView;
      this.updateBar();
    });
    env.watch(figure, iframe => this.attach(iframe));
    env.doc.addEventListener('click', this.onClick);
    env.doc.addEventListener('fullscreenchange', this.onFullscreen);
    env.doc.addEventListener('webkitfullscreenchange', this.onFullscreen);
    env.doc.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Reads the timed parts on the page; call again whenever new content is shown */
  refresh(): void {
    this.parts = [];
    this.env.doc.querySelectorAll<HTMLElement>(TIMED_PARTS).forEach(el => {
      const first = el.dataset.cclPart === undefined;
      const { times, bad } = parseTimes(el.dataset.t || '');
      const cells = el instanceof HTMLTableRowElement ? (Array.from(el.cells) as HTMLElement[]) : [el];
      const lines = cells.map(cell => wrapLines(cell));
      const count = Math.max(0, ...lines.map(list => list.length));
      if (first) {
        bad.forEach(token => console.warn(`ColorCodedLyrics: "${token}" isn't a time; that line counts as "-"`, el));
        if (times.length > count) console.warn(`ColorCodedLyrics: ${times.length} times for ${count} lines; the extra ones are ignored`, el);
      }
      const each = lineTimes(times, count);
      el.dataset.cclPart = String(this.parts.length);
      el.classList.add(TIMED_PART);
      lines.forEach(list => list.forEach((span, i) => span.classList.toggle(TIMED_LINE, each[i] !== null)));
      this.parts.push({ el, lines, times: each });
    });
    this.cues = buildCues(this.parts.map(part => part.times));
    this.litKey = '\u0000'; // repaint on the next tick
    this.tick();
  }

  destroy(): void {
    if (this.frameId !== null) this.env.cancelFrame(this.frameId);
    if (this.player) this.player.destroy();
    if (this.popup) this.popup.close();
    this.follower.destroy();
    this.bar.el.remove();
    this.env.doc.removeEventListener('click', this.onClick);
    this.env.doc.removeEventListener('fullscreenchange', this.onFullscreen);
    this.env.doc.removeEventListener('webkitfullscreenchange', this.onFullscreen);
    this.env.doc.removeEventListener('visibilitychange', this.onVisibility);
  }

  private attach(iframe: HTMLIFrameElement): void {
    if (this.player) this.player.destroy();
    this.player = this.env.connect(iframe);
    this.player.onUpdate(update => this.updated(update));
  }

  private updated(update: PlayerUpdate): void {
    this.clock.update(update, this.env.now());
    if (this.pending !== null) {
      const time = this.pending;
      this.pending = null;
      this.seek(time);
    }
    if (this.clock.playing) this.everPlayed = true;
    this.bar.setPlaying(this.clock.playing);
    this.updateBar();
    this.tick();
  }

  private seek(time: number): void {
    if (!this.player) return;
    this.player.seek(time);
    this.clock.set(time, this.env.now());
    this.tick();
  }

  private toggle(): void {
    if (!this.player) return;
    if (this.clock.playing) this.player.pause();
    else this.player.play();
  }

  private clicked(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest('a, button, input, select, textarea, label')) return;
    const partEl = target.closest<HTMLElement>('[data-ccl-part]');
    if (!partEl) return;
    const part = this.parts[Number(partEl.dataset.cclPart)];
    if (!part || part.el !== partEl) return;
    // the end of a drag that selected some lyrics isn't a click on a line
    const selection = this.env.win.getSelection ? this.env.win.getSelection() : null;
    if (selection && !selection.isCollapsed && selection.toString().trim() !== ''
      && selection.anchorNode && partEl.contains(selection.anchorNode)) return;
    const line = target.closest<HTMLElement>('.ccl-line');
    const time = line && partEl.contains(line)
      ? part.times[Number(line.dataset.line)]
      : part.times.find(t => t !== null);
    if (time === null || time === undefined) return;
    this.follower.set(true);
    this.goTo(time, line || partEl);
  }

  private goTo(time: number, anchor: Element): void {
    const player = this.player;
    if (player && player.connected) {
      this.seek(time);
      return;
    }
    if (player && player.gaveUp) {
      reloadAt(player.iframe, time);
      return;
    }
    if (player) {
      this.pending = time;
      return;
    }
    // No video yet: through EmbedVideo's consent step. The start time goes on the
    // config only when the video really loads, so a dismissed notice leaves
    // EmbedVideo's own "Load video" starting at 0:00.
    const load = (agreed: boolean): void => {
      patchIframeConfig(this.figure, { start: String(Math.floor(time)) });
      this.pending = time;
      loadVideo(this.figure, agreed);
    };
    if (!needsNotice(this.figure, this.env.stores)) {
      load(false);
      return;
    }
    if (this.popup) this.popup.close();
    this.popup = consentPopup(this.env.doc, this.figure, anchor.getBoundingClientRect(), () => {
      this.popup = null;
      load(true);
    });
    // no notice text to copy: let EmbedVideo show its own, in the player
    if (!this.popup) load(false);
  }

  private tick(): void {
    const time = this.clock.time(this.env.now());
    const live = this.player !== null && this.player.connected && this.clock.state !== STATE.ENDED;
    const active = live ? activeAt(this.cues, time + LEAD) : [];
    const key = active.map(cue => cueKey(cue.part, cue.line)).join(' ');
    if (key !== this.litKey) {
      this.litKey = key;
      this.lit.forEach(el => el.classList.remove(ACTIVE));
      this.lit = [];
      active.forEach(cue => {
        const part = this.parts[cue.part];
        if (part) part.lines.forEach(list => { if (list[cue.line]) this.lit.push(list[cue.line]); });
      });
      this.lit.forEach(el => el.classList.add(ACTIVE));
      this.reveal();
    }
    this.bar.setTime(time, this.clock.duration);
    this.schedule();
  }

  /** Frames run only while the video plays and the tab is visible */
  private schedule(): void {
    const run = this.clock.playing && !this.env.doc.hidden;
    if (run && this.frameId === null) {
      this.frameId = this.env.frame(this.loop);
    } else if (!run && this.frameId !== null) {
      this.env.cancelFrame(this.frameId);
      this.frameId = null;
    }
  }

  /** The first lit line in a shown column */
  private litLine(): HTMLElement | null {
    return this.lit.find(el => !el.closest('[hidden]')) || null;
  }

  /** Follow scrolling only while the reader is in the lyrics: the player out of view, not full screen */
  private reveal(): void {
    this.follower.reveal(this.litLine(), !this.inView && !this.fullscreen());
  }

  private fullscreen(): boolean {
    const doc = this.env.doc as Document & { webkitFullscreenElement?: Element | null };
    const el = doc.fullscreenElement || doc.webkitFullscreenElement || null;
    const iframe = this.player ? this.player.iframe : null;
    return !!el && !!iframe && (el === iframe || el.contains(iframe));
  }

  private updateBar(): void {
    this.bar.show(this.player !== null && this.everPlayed && this.clock.state !== STATE.ENDED
      && !this.inView && !this.fullscreen());
  }
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics/sync.test.ts`
Expected: PASS.

- [ ] **Step 5: Run the folder and the type-check**

Run: `npx jest src/gadgets/contents/ColorCodedLyrics && npx tsc -p tsconfig.jest.json`
Expected: all suites pass; no type errors in `src/gadgets/contents/ColorCodedLyrics/`.

- [ ] **Step 6: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/sync.ts src/gadgets/contents/ColorCodedLyrics/sync.test.ts
git commit -m "feat(lyrics): LyricsSync ties highlight, seeking, consent, follow and bar together

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Wire into the gadget, styles, build

**Files:**
- Modify: `src/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.ts` (imports at the top; header comment; the `wikipage.content` hook at the bottom)
- Modify: `src/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.less` (append)

- [ ] **Step 1: Header comment and imports**

In `ColorCodedLyrics.ts`, add this paragraph to the top comment, after the "Multi-language tables …" paragraph:

```ts
 * On a page with a YouTube PV (EmbedVideo), lyric parts timed with data-t follow
 * the video: the line being sung lights up, and clicking a line seeks to it (see
 * sync.ts).
```

and after the existing imports:

```ts
import { LyricsSync, TIMED_PARTS } from './sync.js';
import { YouTubePlayer, watchIframe } from './player.js';
```

- [ ] **Step 2: Start the sync from the content hook**

Inside the IIFE, right before `let bound = false;`, add:

```ts
  function sessionStore(): Storage | null {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }

  // Lyrics following the PV: the first YouTube EmbedVideo on the page (normally the
  // header's), once the page has timed parts
  let sync: LyricsSync | null = null;
  function videoSync(): void {
    if (!document.querySelector(TIMED_PARTS)) return;
    if (!sync) {
      const figure = document.querySelector<HTMLElement>('.mw-parser-output figure.embedvideo[data-service="youtube"]');
      if (!figure) return;
      sync = new LyricsSync(figure, {
        win: window,
        doc: document,
        now: () => performance.now(),
        frame: cb => window.requestAnimationFrame(() => cb()),
        cancelFrame: id => window.cancelAnimationFrame(id),
        stores: { session: sessionStore(), local: storage() },
        observe: (el, cb) => {
          if (!('IntersectionObserver' in window)) return;
          new IntersectionObserver(entries => entries.forEach(entry => cb(entry.intersectionRatio >= 0.5)), {
            threshold: [0, 0.5, 1],
          }).observe(el);
        },
        connect: iframe => new YouTubePlayer(iframe),
        watch: (el, found) => watchIframe(el, found, listener => { mw.hook('embedVideo.iframeChanged').add(listener); }),
      });
    }
    sync.refresh();
  }
```

and in the `mw.hook('wikipage.content').add(…)` handler, after `partsSlider($content[0]);`, add:

```ts
    videoSync();
```

- [ ] **Step 3: Styles**

Append to `ColorCodedLyrics.less`:

```less
// Lyrics following the PV (sync.ts): timed lines, the lit line, the consent popup
// and the floating bar.
//
// A lyric cell's color gradient is its background clipped to its text, with the
// text itself transparent. A background on a line inside it would be painted over
// those letters, so a line's band is the bottom layer of the line's own two
// backgrounds, with the part's gradient (inherited --lyric-gradient) clipped to the
// text on top. The inline padding gives the band some room; the negative margin
// keeps the text exactly where it was.
@ccl-band: color-mix(in srgb, var(--color-progressive, #36c) 20%, transparent);
@ccl-band-hover: color-mix(in srgb, var(--color-progressive, #36c) 9%, transparent);

.ccl-line--timed {
  padding: 0.05em 0.25em;
  margin: 0 -0.25em;
  border-radius: 0.3em;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  cursor: pointer;
}

.ccl-band(@band) {
  background-image: var(--lyric-gradient, linear-gradient(currentColor, currentColor)), linear-gradient(@band, @band);
  -webkit-background-clip: text, padding-box;
  background-clip: text, padding-box;
  -webkit-text-fill-color: transparent;
}

@media (hover: hover) {
  .ccl-line--timed:hover {
    .ccl-band(@ccl-band-hover);
  }
}

.ccl-line--active,
.ccl-line--active:hover {
  .ccl-band(@ccl-band);
}

// The privacy notice by a clicked line, before the video is loaded
.ccl-consent {
  position: fixed;
  z-index: 1001;
  max-width: min(20rem, calc(100vw - 16px));
  padding: 0.75rem;
  border: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.35));
  border-radius: 0.5rem;
  background-color: var(--color-surface-1, #fff);
  color: var(--color-base, inherit);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  font-size: 0.875rem;
  line-height: 1.5;
}

.ccl-consent__buttons {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.625rem;

  button {
    padding: 0.3125rem 0.875rem;
    border: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.35));
    border-radius: 0.375rem;
    background-color: transparent;
    color: var(--color-base, inherit);
    font: inherit;
    cursor: pointer;

    &:hover {
      background-color: rgba(128, 128, 128, 0.12);
    }

    &:focus-visible {
      outline: 2px solid var(--color-progressive, #36c);
      outline-offset: 1px;
    }
  }

  .ccl-consent__continue {
    border-color: var(--color-progressive, #36c);
    background-color: var(--color-progressive, #36c);
    color: #fff;

    &:hover {
      background-color: var(--color-progressive--hover, var(--color-progressive, #36c));
    }
  }
}

// The floating bar while the PV plays out of view. On phones Citizen's header sits
// at the bottom; --header-size-block-end is its height there and 0px elsewhere.
@ccl-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M8 5v14l11-7z'/%3E%3C/svg%3E");
@ccl-pause: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M6 5h4v14H6zM14 5h4v14h-4z'/%3E%3C/svg%3E");

.ccl-bar {
  position: fixed;
  z-index: 999;
  left: 50%;
  bottom: calc(var(--header-size-block-end, 0px) + 0.75rem);
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: calc(100vw - 1rem);
  padding: 0.25rem 0.5rem 0.25rem 0.25rem;
  border: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.35));
  border-radius: 999px;
  background-color: var(--color-surface-1, #fff);
  color: var(--color-base, inherit);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  font-size: 0.875rem;
  line-height: 1.5;

  &[hidden] {
    display: none;
  }
}

.ccl-bar__play {
  position: relative;
  flex: none;
  width: 2.25rem;
  height: 2.25rem;
  border: 0;
  border-radius: 50%;
  background-color: var(--color-progressive, #36c);
  cursor: pointer;

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    margin: auto;
    width: 1.125rem;
    height: 1.125rem;
    background-color: #fff;
    -webkit-mask: @ccl-play center / contain no-repeat;
    mask: @ccl-play center / contain no-repeat;
  }

  &[data-playing='true']::before {
    -webkit-mask-image: @ccl-pause;
    mask-image: @ccl-pause;
  }

  &:focus-visible {
    outline: 2px solid var(--color-progressive, #36c);
    outline-offset: 2px;
  }
}

.ccl-bar__time {
  min-width: 6.5em;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.ccl-bar__follow {
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--border-color-base, rgba(128, 128, 128, 0.35));
  border-radius: 999px;
  background-color: transparent;
  color: var(--color-base, inherit);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background-color: rgba(128, 128, 128, 0.12);
  }

  &:focus-visible {
    outline: 2px solid var(--color-progressive, #36c);
    outline-offset: 1px;
  }

  &[hidden] {
    display: none;
  }
}

@media (pointer: coarse) {
  .ccl-bar__play {
    width: 2.75rem;
    height: 2.75rem;
  }

  .ccl-bar__follow {
    padding: 0.5rem 0.875rem;
  }
}
```

- [ ] **Step 4: Tests, type-check, build**

```bash
npx jest src/gadgets/contents/ColorCodedLyrics
npx tsc -p tsconfig.jest.json
node node_modules/vite/bin/vite.js build
grep -c "ccl-line--active" dist/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.css
grep -c "embedVideo.iframeChanged" dist/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.js
grep -c "fixtures" dist/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.js
```

Expected: tests pass; no type errors in the folder; build OK; the first two greps ≥ 1; the last grep `0` (the test fixture isn't bundled).

- [ ] **Step 5: Commit**

```bash
git add src/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.ts src/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.less
git commit -m "feat(lyrics): start lyrics–video sync from the ColorCodedLyrics gadget; styles

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Documentation

**Files:**
- Modify: `wiki/templates/ColorCodedLyrics/doc.wikitext`

- [ ] **Step 1: Check the repo copy matches the live page**

```bash
curl -s -A "UtaiteWikiInterfaceCode-sync/1.0" "https://utaite.wiki/w/api.php?action=query&prop=revisions&rvprop=content|ids&rvslots=main&format=json&formatversion=2&titles=Template:ColorCodedLyrics/doc" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s).query.pages[0].revisions[0];require('fs').writeFileSync(process.argv[1],r.slots.main.content);console.log('rev',r.revid)})" "$TEMP/ccl-doc-live.wikitext"
diff <(tr -d '\r' < wiki/templates/ColorCodedLyrics/doc.wikitext) <(tr -d '\r' < "$TEMP/ccl-doc-live.wikitext") && echo SAME
```

Expected: `SAME` (a trailing-newline difference is fine). If it differs, take the live text into the repo file first and tell the user what changed on the wiki. Note the rev id for Task 13.

- [ ] **Step 2: Add the section**

Insert before the line `=== Legend options ===`:

```
=== Timing with the video ===
On a page with a YouTube video (the PV in {{tl|OriginalSong}}, or a <code><nowiki>{{#ev:youtube|…}}</nowiki></code>), the lyrics can follow it: the line being sung lights up, and clicking a line jumps the video there. Give a part its times with <code>data-t</code>, one per line:
<pre>
|- class="sxfn suchi" data-t="1:02 1:06 - 1:14"
| line 1
line 2
line 3
line 4
| romaji 1
…
</pre>
A <code>&lt;div&gt;</code> part takes it the same way: <code><nowiki><div class="sxfn lan" data-t="0:32"></nowiki></code>.
* A time is <code>m:ss</code> (<code>1:02</code>), <code>h:mm:ss</code> or seconds (<code>62</code>), with tenths if you like (<code>1:02.5</code>): the moment the line starts being sung.
* The first time is the part's first line, the second its second line, and so on, in every column at once. A single time lights the whole part.
* <code>-</code> means a line has no time of its own: it lights up with the line before it. Lines after the last time do the same.
* Lines with the same time light up together, even in different parts (members singing at once). Parts don't have to be in time order.
* A line stays lit until the next later time; the last one until the video ends.
* A part without <code>data-t</code> never lights up, so a song can be timed a bit at a time.
* A time that can't be read is skipped (the browser console says which), and extra times are ignored.

What readers get:
* Clicking a timed line jumps the video there, playing or paused. Before the video is loaded, its privacy notice opens next to the line, and Continue loads the video at that line.
* While the video plays, the page keeps the lit line on screen, except while the video itself is in view or full screen. Scrolling the lit line off screen stops that; scrolling back to it, clicking a line, or '''Follow lyrics''' starts it again.
* While the video is out of view, a small bar at the bottom has play/pause and the time.
* Only the page's first YouTube video is followed.
```

and in the `=== How it works ===` list, after the line about `MediaWiki:Gadget-ColorCodedLyrics.js`, add:

```
* Following the video is in the same gadget. It talks to the YouTube player through the player's own messages (no extra script) and loads the video only through EmbedVideo's privacy notice.
```

- [ ] **Step 3: Parse check (no save)**

```bash
node -e "
const fs=require('fs');const text=fs.readFileSync('wiki/templates/ColorCodedLyrics/doc.wikitext','utf8');
fetch('https://utaite.wiki/w/api.php',{method:'POST',headers:{'User-Agent':'UtaiteWikiInterfaceCode-sync/1.0'},body:new URLSearchParams({action:'parse',format:'json',formatversion:'2',contentmodel:'wikitext',title:'Template:ColorCodedLyrics/doc',prop:'text|parsewarnings',text})}).then(r=>r.json()).then(j=>{console.log('warnings',JSON.stringify(j.parse.parsewarnings));console.log(/Timing with the video/.test(j.parse.text)?'section OK':'section MISSING')})"
```

Expected: `warnings []`, `section OK`.

- [ ] **Step 4: Commit**

```bash
git add wiki/templates/ColorCodedLyrics/doc.wikitext
git commit -m "docs(lyrics): timing lyrics with the video (data-t)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Live check and screenshots (user gate)

**Files:** none (nothing is saved to the wiki).

- [ ] **Step 1: Prepare the injection payloads**

```bash
node -e "
const fs=require('fs');
fs.writeFileSync(process.env.TEMP+'/ccl-sync-js.json',JSON.stringify(fs.readFileSync('dist/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.js','utf8')));
fs.writeFileSync(process.env.TEMP+'/ccl-sync-css.json',JSON.stringify(fs.readFileSync('dist/gadgets/contents/ColorCodedLyrics/ColorCodedLyrics.css','utf8')));
console.log('ok')"
```

Read both JSON files (in Git Bash `$TEMP` is the Windows temp folder, e.g. `C:\Users\<user>\AppData\Local\Temp`; `echo $TEMP` shows it); their contents are the string literals used below as `JS` and `CSS`.

- [ ] **Step 2: Inject on the Meguri page with test times**

Open `https://utaite.wiki/wiki/SIXFONIA/Songs/%E5%BB%BB_(Meguri)` in the built-in browser and run (with `CSS` and `JS` replaced by the literals):

```js
// test times only, never saved: 6 s apart, one per line
let t = 8;
document.querySelectorAll('table.ccl-lyrics tr.sxfn').forEach(tr => {
  const lines = Math.max(...Array.from(tr.cells).map(td => td.textContent.trim().split('\n').length));
  tr.dataset.t = Array.from({ length: lines }, () => { const s = t; t += 6; return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }).join(' ');
});
const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
new Function(JS)(); // the new gadget code; mw.hook replays the last wikipage.content to it
document.querySelectorAll('.ccl-line--timed').length
```

Expected: a count > 50. (The old gadget copy is also running, so the singer tooltip may be doubled; that's only in this test.)

- [ ] **Step 3: Exercise the flow (Continue is a user gate)**

1. Scroll to the lyrics and click a line in the middle: the consent popup appears by the line and the page doesn't move. Screenshot.
2. Ask the user: "May I press Continue on the YouTube privacy notice in the browser pane?" With a yes, press it: the video loads in the header (off screen) and starts at that line; the line lights up; the floating bar shows. Screenshot.
3. Watch for 15 s: the highlight moves line by line and the page follows. Screenshot.
4. Click the bar's pause: the video pauses, the highlight holds. Click a later line: the highlight jumps, still paused.
5. Scroll up so the lit line is off screen: after a moment "Follow lyrics" shows on the bar; press it: the page returns to the lit line.
6. Scroll to the top, play, and scrub in the YouTube player: the highlight follows the new time, and the page doesn't scroll away from the video.
7. Full screen from the YouTube button, wait, then leave it: the bar is gone in full screen and back after.
8. Dark, light (toggle `<html>` `skin-theme-clientpref-night` ↔ `skin-theme-clientpref-day`), and phone width (`resize_window` preset `mobile`, reload, redo Step 2): screenshot the lit line in each. Check: the band sits behind the letters without hiding them; the gradient on the lit line still reads; the bar sits above Citizen's bottom header on the phone. Reset the viewport (`preset: desktop`).

Check `read_console_messages` with `onlyErrors: true` for errors from the gadget.

- [ ] **Step 4: Send the screenshots to the user and wait for approval before Task 13.** Adjust `@ccl-band` / padding or anything else they ask for, rebuild, re-run Steps 1–3 for what changed, and commit with a message saying what changed.

---

### Task 13: Publish, merge, push (user gates)

- [ ] **Step 1: Sync the gadget (after the Task 12 approval)**

```bash
node dev-sync/sync.ts --summary "ColorCodedLyrics: lyrics follow the PV (data-t line times, click to seek, follow scroll, floating bar)"
```

Expected: `MediaWiki:Gadget-ColorCodedLyrics.js` and `MediaWiki:Gadget-ColorCodedLyrics.css` edited; other gadgets unchanged.

- [ ] **Step 2: Save the doc page with edit-conflict safety**

Write `$TEMP/save-ccl-doc.mjs`:

```js
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const REPO = process.argv[2];
const require = createRequire(REPO + '/package.json');
const { Mwn } = require('mwn');
// .env without a dependency; values never printed
for (const line of readFileSync(REPO + '/.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const bot = await Mwn.init({
  apiUrl: process.env.WIKI_API_URL, username: process.env.BOT_USERNAME,
  password: process.env.BOT_PASSWORD, userAgent: process.env.BOT_USERAGENT,
});
const title = 'Template:ColorCodedLyrics/doc';
const expect = Number(process.argv[3]);
const r = await bot.request({ action: 'query', prop: 'revisions', titles: title, rvprop: 'content|ids|timestamp', rvslots: 'main', formatversion: 2 });
const rev = r.query.pages[0].revisions[0];
if (rev.revid !== expect) { console.log('CHANGED since check: live rev', rev.revid); process.exit(1); }
const text = readFileSync(REPO + '/wiki/templates/ColorCodedLyrics/doc.wikitext', 'utf8').replace(/\r\n/g, '\n');
const res = await bot.request({ action: 'edit', title, text, basetimestamp: rev.timestamp, summary: 'Timing lyrics with the video (data-t)', token: bot.csrfToken, formatversion: 2 });
console.log(res.edit.result, res.edit.newrevid);
```

Run: `node "$TEMP/save-ccl-doc.mjs" "$(pwd)" <rev id from Task 11 Step 1>`
Expected: `Success <newrevid>`. On `CHANGED`, redo Task 11 Step 1 and merge the live change in first.

- [ ] **Step 3: Live check**

Logged-out pages are CDN-cached for up to 5 minutes; check with a cache-busted load: `https://utaite.wiki/w/load.php?modules=ext.gadget.ColorCodedLyrics&only=scripts&debug=1&_=<now>` contains `embedVideo.iframeChanged`. Then, in the browser pane, reload the Meguri page: no `data-t` there yet, so nothing changes (no bar, no line spans); the console has no gadget errors.

- [ ] **Step 4: Ask the user before merging and pushing**; with a yes:

```bash
npx jest src/gadgets/contents/ColorCodedLyrics
git switch main
git merge --no-ff feat/lyrics-video-sync -m "Merge branch 'feat/lyrics-video-sync'

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git branch -d feat/lyrics-video-sync
git -c credential.helper= -c 'credential.helper=!f() { test "$1" = get || exit 0; echo username=arknokiseki; echo "password=$(gh auth token --user arknokiseki)"; }; f' push origin main
```

Expected: tests pass; push `main -> main`. The active gh account stays as it is.

- [ ] **Step 5: Tell the user** the feature is live and that the Meguri page (and any other song) needs real `data-t` times from someone watching the PV.
