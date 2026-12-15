/**
 * The floating bar: play/pause, the time with a thin progress line, and "Follow
 * lyrics" while following is off. sync.ts shows it while the video is loaded but its
 * player is out of view, so a reader down in the lyrics can pause without scrolling
 * back up.
 *
 * Where it sits (with `layout`): above a box fixed to the bottom of the screen (the
 * cookie notice, until it's accepted, which takes it off the page), and on a wide
 * screen at the bottom-right corner of the page content rather than over the middle
 * of the lyrics. On narrower screens it stays centered.
 */
import { formatTime } from './timing.js';

/** From this window width (px) the bar moves to the content's bottom-right corner */
export const WIDE = 1000;

export interface Bar {
  el: HTMLDivElement;
  show(visible: boolean): void;
  setPlaying(playing: boolean): void;
  setTime(time: number, duration: number): void;
  setFollowing(on: boolean): void;
  destroy(): void;
}

export interface BarLayout {
  win: Window;
  /** The page content, whose right edge the bar lines up with on a wide screen */
  content: Element | null;
  /** The box to keep clear of, looked up each time (it goes away when accepted) */
  notice: () => Element | null;
}

export function createBar(doc: Document, actions: { toggle(): void; follow(): void }, layout?: BarLayout): Bar {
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

  const setVar = (name: string, value: string | null): void => {
    if (value === null) el.style.removeProperty(name);
    else el.style.setProperty(name, value);
  };

  const place = (): void => {
    if (!layout || el.hidden) return;
    const { win } = layout;
    const box = layout.notice();
    const rect = box && box.isConnected ? box.getBoundingClientRect() : null;
    const clear = rect && rect.height > 0 ? Math.max(0, win.innerHeight - rect.top) : 0;
    setVar('--ccl-bar-clear', clear > 0 ? `${Math.round(clear)}px` : null);
    const content = layout.content && win.innerWidth >= WIDE ? layout.content.getBoundingClientRect() : null;
    el.classList.toggle('ccl-bar--corner', !!content);
    // `right` on a fixed box counts from the edge of the page, not the window:
    // without the scrollbar, which innerWidth includes
    const pageWidth = doc.documentElement.clientWidth || win.innerWidth;
    setVar('--ccl-bar-right', content ? `${Math.max(8, Math.round(pageWidth - content.right))}px` : null);
  };

  // Re-place when the window changes size, and when the notice is resized or taken
  // off the page
  const watchers: { disconnect(): void }[] = [];
  const onResize = (): void => place();
  if (layout) {
    layout.win.addEventListener('resize', onResize);
    const box = layout.notice();
    if (box && box.parentNode && typeof MutationObserver === 'function') {
      const mutations = new MutationObserver(place);
      mutations.observe(box.parentNode, { childList: true });
      watchers.push(mutations);
    }
    if (box && typeof ResizeObserver === 'function') {
      const sizes = new ResizeObserver(place);
      sizes.observe(box);
      watchers.push(sizes);
    }
  }

  let shown = '';
  let progress = '';
  const bar: Bar = {
    el,
    show: visible => {
      const was = !el.hidden;
      el.hidden = !visible;
      if (visible && !was) place();
    },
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
      // the line is drawn from --ccl-progress (0–1); a thousandth is finer than a pixel
      const share = duration > 0 ? String(Math.round(Math.min(1, Math.max(0, t / duration)) * 1000) / 1000) : '';
      if (share !== progress) {
        setVar('--ccl-progress', share || null);
        progress = share;
      }
    },
    setFollowing: on => { follow.hidden = on; },
    destroy: () => {
      if (layout) layout.win.removeEventListener('resize', onResize);
      watchers.forEach(watcher => watcher.disconnect());
      el.remove();
    },
  };
  bar.setPlaying(false);
  return bar;
}
