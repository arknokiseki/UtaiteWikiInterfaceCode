/**
 * The mini player: on a big enough screen, while the reader is down in the lyrics,
 * the PV itself floats in the bottom-right corner by the scrollbar, with the bar
 * under it. bar.ts decides when and where; this moves the video.
 *
 * The iframe never moves in the page: that would reload the video. Its wrapper goes
 * into the top layer instead (a manual popover), which is placed by the window
 * whatever its ancestors are. (A plain position: fixed would be pinned to the page
 * content, whose backdrop-filter makes it the containing block.) The figure keeps its
 * height meanwhile, so the page doesn't jump and "is the player in view" still reads
 * the same box.
 */

/** The class on the video's wrapper while it floats */
export const MINI = 'ccl-mini';
/** YouTube wants an embedded player at least 200 px tall: 356×200 at 16:9 */
export const MINI_MIN = 356;
export const MINI_MAX = 480;
/** Gap to the window's edge (the scrollbar) */
export const EDGE = 16;
/** The window must be at least this tall, or the player would take too much of it */
export const MINI_HEIGHT = 600;

/** The player's width for the room right of the content: filling it, within the limits */
export function miniWidth(room: number): number {
  return Math.round(Math.min(MINI_MAX, Math.max(MINI_MIN, room - 2 * EDGE)));
}

export interface MiniPlace {
  /** From the window's right edge, px */
  right: number;
  /** From the window's bottom edge, px */
  bottom: number;
  width: number;
}

const VARS = ['--ccl-mini-right', '--ccl-mini-bottom', '--ccl-mini-width'];

export class MiniPlayer {
  floating = false;
  private el: HTMLElement | null = null;
  private held: HTMLElement | null = null;

  /** `video`: EmbedVideo's wrapper around the iframe, looked up each time */
  constructor(private readonly video: () => HTMLElement | null) {}

  /** True when there's a video and the browser has popovers */
  get supported(): boolean {
    const el = this.video();
    return !!el && typeof el.showPopover === 'function';
  }

  float(place: MiniPlace): void {
    if (!this.floating) {
      const el = this.video();
      if (!el || typeof el.showPopover !== 'function') return;
      const figure = el.parentElement;
      if (figure) {
        figure.style.minHeight = `${figure.offsetHeight}px`;
        this.held = figure;
      }
      el.setAttribute('popover', 'manual');
      el.classList.add(MINI);
      el.showPopover();
      this.el = el;
      this.floating = true;
    }
    const style = this.el!.style;
    style.setProperty('--ccl-mini-right', `${Math.round(place.right)}px`);
    style.setProperty('--ccl-mini-bottom', `${Math.round(place.bottom)}px`);
    style.setProperty('--ccl-mini-width', `${Math.round(place.width)}px`);
  }

  dock(): void {
    if (!this.floating || !this.el) return;
    const el = this.el;
    if (typeof el.hidePopover === 'function') el.hidePopover();
    el.removeAttribute('popover');
    el.classList.remove(MINI);
    VARS.forEach(name => el.style.removeProperty(name));
    if (this.held) this.held.style.removeProperty('min-height');
    this.el = null;
    this.held = null;
    this.floating = false;
  }
}
