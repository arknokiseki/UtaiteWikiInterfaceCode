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
