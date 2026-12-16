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
import { MiniPlayer } from './mini.js';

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
    }, {
      win: env.win,
      content: figure.closest('.mw-parser-output'),
      // Extension:CookieWarning's notice, fixed to the bottom until it's accepted
      notice: () => env.doc.querySelector('.mw-cookiewarning-container'),
      // on a big screen the video itself floats above the bar
      mini: new MiniPlayer(() => figure.querySelector<HTMLElement>('.embedvideo-wrapper')),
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
    this.bar.destroy();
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

  /**
   * In full screen the bar goes away, but a floating video stays up: putting it back
   * in the page would mean hiding its wrapper for a moment, under the full-screen
   * iframe. (The full-screen video covers it and the bar anyway.)
   */
  private updateBar(): void {
    this.bar.show(this.player !== null && this.everPlayed && this.clock.state !== STATE.ENDED
      && !this.inView && (!this.fullscreen() || this.bar.mini));
  }
}
