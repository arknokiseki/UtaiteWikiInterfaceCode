# Lyrics–video sync (ColorCodedLyrics × EmbedVideo) — design

Date: 2026-12-15. Status: approved in brainstorming, awaiting spec review.

## Goal

On a song page with a YouTube PV (EmbedVideo) and color-coded lyrics, readers can:

- click a lyric line to jump the video to that line;
- watch the line being sung light up while the video plays, staying in step through
  play, pause, buffering, scrubbing in the YouTube player, playback speed and our own seeks.

Editors add the times as an attribute on the existing lyric rows and div parts.

## Background (what exists)

- `{{OriginalSong}}` embeds the PV with `{{#ev:youtube|ID|640}}` in `.os-media`.
  EmbedVideo 4.3.0 (commit 34d1e95, 2026-12-08) renders
  `figure.embedvideo[data-service=youtube][data-mw-iframeconfig]` with a consent overlay
  (`.embedvideo-consent`, privacy notice on, consent remembered per session in
  `sessionStorage` key `ev-youtube-consent-given`).
- The iframe exists only after "Load video" → "Continue". `createIframeHandler` reads
  `data-mw-iframeconfig` **at click time** (`getIframeConfig()`), merges it over
  `mw.config ev-youtube-config`, creates the iframe, and fires
  `mw.hook('embedVideo.iframeChanged')` with `{ iframe, container, service }`.
- The src is `https://www.youtube-nocookie.com/embed/ID?autoplay=1`: no `enablejsapi`.
- Site CSP allows `frame-src *.youtube-nocookie.com` (and `script-src www.youtube.com`,
  not used).
- Lyrics: `table.ccl-lyrics` rows (`|- class="sxfn lan"`) and `<div class="sxfn …">` parts.
  A part's lines are separated by newlines inside text nodes (`white-space: pre-line`)
  and, for 2+ line parts, by MediaWiki's `<p>` wrapping (lines 2… inside `<p>`).
- `Gadget-ColorCodedLyrics` (src/gadgets/contents/ColorCodedLyrics) already loads on
  every page in Category:Pages with color-coded lyrics and owns the tooltip, column
  buttons and size slider.

## 1. Writing the times (editor syntax)

```
|- class="sxfn suchi" data-t="1:02 1:06 - 1:14"
<div class="sxfn lan" data-t="0:32">…</div>
```

- Attribute `data-t` on a table row or a div part.
- Time formats: `m:ss`, `mm:ss`, `h:mm:ss`, plain seconds (`62`), each optionally with a
  decimal fraction (`1:02.5`, `62.5`). Separated by whitespace.
- Time *i* belongs to line *i* of the part, in every column at once.
- `-` means "this line has no time of its own". Lines past the end of the list are the
  same. Such a line is lit together with the nearest earlier line that has a time, and
  clicking it seeks to that time.
- Extra times beyond the line count are ignored (console warning).
- A malformed token is skipped, as if it were `-` (console warning naming row and token).
- Columns with fewer lines than others: line *i* lights wherever it exists.
- A `colspan` cell (♪) is one line like any other.
- Rows/parts without `data-t` are never lit and not clickable.

## 2. Timing rules

- Every timed line on the page becomes a cue `{ time, lineKey }`. All cues are sorted by
  time. A cue is active from its time until the next **greater** time on the page.
- Equal times are active together, across rows. Document order doesn't matter.
- Before the first cue nothing is lit. The last cue stays lit until the video ends
  (player state "ended"), then the highlight clears.
- Lines with `-`/no own time are lit with their inheriting cue (same window).
- Clock: anchored on each YouTube update (`currentTime`, state, `playbackRate`). While
  playing, the estimate is `anchor + (now − anchorAt) × rate`, advanced by
  `requestAnimationFrame`; paused/buffering/cued freeze it. Each reported time is taken
  at once, except one a hair (< 0.25 s) behind the estimate while playing, which is
  the report's own delay and would flicker the highlight back across a line boundary.
  Scrubbing in the player is a bigger jump, so it's taken at once.
  Hidden tab: the rAF loop stops; the next update re-anchors.
- Lines light 0.1 s early, so a seek that lands a hair before a line's time still
  lights that line.
- The highlight DOM changes only when the active set changes.

## 3. Interaction

### Clicking a line (video loaded)

- Seeks to that line's time (inherited time for `-` lines); a click on a part's padding,
  not on a line, seeks to the part's first time.
- The estimate moves to the new time at once (optimistic), so the highlight jumps
  without waiting for YouTube.
- Play/pause state is kept (a paused video stays paused at the new spot).
- Turns "follow lyrics" back on.
- Ignored when the click ends a text selection (non-empty selection inside the part),
  lands on a link, or lands on a control (`button`, `input`).
- Touch: the same tap also shows the existing singer tooltip, as today.
  Desktop: click seeks, hover still shows the tooltip.

### Clicking a line (video not loaded yet)

- The page never scrolls to the player (on any device).
- A consent popup opens by the clicked line, positioned like the singer tooltip. It
  shows a copy of EmbedVideo's own notice (`.embedvideo-privacyNotice__content`, so its
  wording and link are whatever EmbedVideo shows), with Continue and Dismiss.
  Esc, Dismiss or a click outside closes it.
- Continue: the gadget sets `start=<floor(t)>` in the figure's `data-mw-iframeconfig`
  src, then clicks EmbedVideo's own `.embedvideo-privacyNotice__continue` (EmbedVideo
  stores consent and builds the iframe itself; consent is never bypassed). When the
  player answers, the gadget seeks to the exact `t`.
- If consent was already given this session (`ev-youtube-consent-given` = `1` in
  session storage, or `mw.storage` when the figure remembers consent), no popup: set
  `start`, click `.embedvideo-consent` directly.
- A figure without a privacy notice (`data-show-privacy-notice` ≠ `1`): same as above.

### Follow lyrics (auto-scroll)

- On by default. When the lit line changes and is outside the middle band of the
  viewport (20–80 % of its height), the page scrolls so the line is centered: smooth,
  or instant under `prefers-reduced-motion`.
- It scrolls only while the reader is in the lyrics: the player mostly (≥ 50 %) out of
  view, and not full screen. A reader watching the video at the top isn't pulled down.
- The reader's own scrolling (`wheel`, `touchmove`, or a scroll key: PageUp/PageDown/
  Home/End/arrow keys/Space outside controls) is judged once it stops (250 ms): with
  the lit line still on screen, following carries on (they scrolled from the video
  down to the lyrics); with it scrolled off screen, following stops. Our own
  programmatic scrolls have no such input, so they never count.
- Turned back on by scrolling back to the lit line, clicking a line, or the bar's
  "Follow lyrics" button.
- Not remembered between pages.
- Never scrolls up to the player.

(Refined while planning: "any reader scroll stops following" would have stopped it
every time a reader scrolled from the video down to the lyrics.)

### Full screen

- While the player is full screen (`document.fullscreenElement` /
  `webkitFullscreenElement` is the iframe, watched via `fullscreenchange` /
  `webkitfullscreenchange`), the bar is hidden and following does no scrolling.
  Highlight state keeps updating (cheap, invisible).
- On exit: one catch-up pass (highlight, bar visibility, follow scroll if on).
- iPhone native full screen happens inside the cross-origin iframe and can't be seen
  from the page. It covers the whole screen, so the bar and follow scrolling behind it
  are harmless; when the reader returns, the page is simply at the followed line.

## 4. Look

- Lit line: soft rounded band behind the line (`.ccl-line--active`), accent color at low
  opacity, in every visible column; on phones in each stacked language. Other lines are
  unchanged (no dimming: it would fight the gradients).
- The cell's gradient is clipped to its text, so a plain background on a line would
  cover the letters. The band is the bottom layer of the line's own two backgrounds,
  under the part's gradient clipped to the text (`background-clip: text, padding-box`).
  On the lit line the gradient spans the line rather than the whole cell; the preview
  decides whether that reads well.
- Timed lines: pointer cursor and a faint hover band. Untimed rows unchanged.
- Exact colors/opacity decided on preview. Screenshots (dark, light, phone) go to the
  user before publishing.

### Floating bar

- Shown when: the video has loaded and played at least once, the player figure is out
  of view (IntersectionObserver), not ended, not full screen.
- Contents: play/pause button, `m:ss / m:ss` (current / duration), and "Follow lyrics"
  while following is off.
- A thin progress line under the time and buttons shows how far into the song it is.
- Position: fixed, above Citizen's bottom header bar and above the cookie notice
  (Extension:CookieWarning) while it's shown; it measures the notice and drops back
  once the notice is accepted (taken off the page). Centered below 1000 px; on wider
  screens at the bottom-right corner of the page content, off the middle of the lyrics.
  (Added after the first live check, at the user's request.)
- Keyboard reachable; buttons have labels (`aria-label` "Play"/"Pause").

## 5. Code layout

All in `src/gadgets/contents/ColorCodedLyrics/` (same gadget, same loading rule):

| File | Responsibility |
|---|---|
| `timing.ts` | Pure: `parseTime(token)`, `parseTimes(attr)`, `buildCues(parts)`, `activeAt(cues, t)` (binary search, ties together). |
| `lines.ts` | DOM: wrap each line of a cell / div part in `span.ccl-line[data-line=i]`, splitting text nodes at `\n` and treating each `<p>` as a line start. Leaves ruby, links and templates intact; never wraps across a line break. |
| `player.ts` | `Player` interface (`time`, `state`, `rate`, `duration`, `seek`, `play`, `pause`, `onUpdate`). YouTube postMessage adapter: adds `enablejsapi=1&origin=…` to `data-mw-iframeconfig` before load; catches the iframe via `embedVideo.iframeChanged`, with a MutationObserver on the figure as fallback; sends `{"event":"listening"}`, reads `infoDelivery`/`onStateChange`, sends `command` messages (`seekTo`, `playVideo`, `pauseVideo`). Accepts messages only from the iframe's `contentWindow` and the youtube-nocookie origin. Consent helper (popup, `start=` patch, clicking EmbedVideo's buttons). |
| `sync.ts` | Wiring: clock, highlight, clicks, follow, full screen. |
| `bar.ts` | Floating bar UI. |

- Activates only when the page has at least one `[data-t]` part and a
  `figure.embedvideo[data-service=youtube]`; it uses the first such figure (normally the
  header PV).
- YouTube only. Niconico/Bilibili aren't embedded today; the `Player` interface leaves
  room for them.
- No new gadget, no new dependency, no external script.

## 6. Edge cases

- Column hidden by its button: its lines just aren't visible; cues unchanged.
- Phone stacked layout: same spans, same highlight.
- Rows with differing line counts per column; `colspan` cells.
- Malformed tokens, extra tokens (warned, skipped).
- Player never answers `listening` (blocked, old embed): no highlight; a line click
  falls back to reloading the iframe with `start=<t>&autoplay=1`.
- Reader loads a different (second) video on the page: only the first YouTube figure is
  synced.
- `wikipage.content` firing again (edit preview, live preview): parts already wrapped
  (`data-ccl-lines`) are skipped; the cue list is rebuilt; existing player connection kept.
- Video ended → highlight cleared, bar hidden; replay from the player resumes normally.

## 7. Testing

- Jest unit tests:
  - `timing.ts`: formats, `-`, malformed, extras, sorting, equal times, before first /
    after last.
  - `lines.ts`: jsdom fixtures copied from the real Meguri parser output shapes
    (1 line, 2 lines with `<p>`, 4 lines with `<p>` holding two, ruby inside, colspan).
  - `player.ts`: fake iframe `contentWindow` + message events (origin checks, state
    mapping, command payloads, `data-mw-iframeconfig` patching).
  - `sync.ts`: fake clock: play, pause, buffering, scrub, rate 1.5, our seek, ties,
    ended, follow on/off rules.
- Live check: build, inject into the real Meguri page in the browser pane with test
  `data-t` values set in the DOM (nothing saved), exercise consent → seek → play →
  pause → scrub → full screen; screenshots to the user; publish only after approval.
- Docs: a "Timing" section in `Template:ColorCodedLyrics/doc`.

## Out of scope

- Timing the real Meguri lyrics (needs someone watching the PV).
- A floating mini video.
- Per-syllable (karaoke) timing; explicit end times.
