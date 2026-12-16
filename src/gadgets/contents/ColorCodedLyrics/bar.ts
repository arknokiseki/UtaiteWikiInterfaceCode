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
 *
 * With a mini player (mini.ts) on a big enough screen, the video itself floats by the
 * scrollbar instead, with the bar under it, as wide as it. Its chevron minimizes the
 * video (it goes back to its place in the page and keeps playing) and shows it again;
 * the bar stays where it is, so the button stays under the pointer. The choice holds
 * for the rest of the visit to the page.
 */
import { formatTime } from './timing.js';
import { EDGE, MINI_HEIGHT, miniWidth, type MiniPlayer } from './mini.js';

/** From this window width (px) the bar moves to the content's bottom-right corner */
export const WIDE = 1000;

export interface Bar {
  el: HTMLDivElement;
  /** True while the video floats above the bar */
  readonly mini: boolean;
  /** True while the reader has the floating video minimized */
  readonly folded: boolean;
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
  /** The video, to float above the bar on a big screen */
  mini?: MiniPlayer;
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

  const fold = doc.createElement('button');
  fold.type = 'button';
  fold.className = 'ccl-bar__fold';
  fold.hidden = true;
  let folded = false;
  const label = (): void => {
    const text = folded ? 'Show video' : 'Minimize video';
    fold.setAttribute('aria-label', text);
    fold.title = text;
    fold.setAttribute('aria-expanded', String(!folded));
  };
  label();
  fold.addEventListener('click', () => {
    folded = !folded;
    label();
    place();
  });

  el.append(play, time, follow, fold);
  doc.body.appendChild(el);

  const setVar = (name: string, value: string | null): void => {
    if (value === null) el.style.removeProperty(name);
    else el.style.setProperty(name, value);
  };

  const fullscreen = (): boolean => {
    const d = doc as Document & { webkitFullscreenElement?: Element | null };
    return !!(d.fullscreenElement || d.webkitFullscreenElement);
  };

  const place = (): void => {
    // a full-screen video changes the window's size; it's placed again on the way out
    if (!layout || el.hidden || fullscreen()) return;
    const { win } = layout;
    const content = layout.content && win.innerWidth >= WIDE ? layout.content.getBoundingClientRect() : null;
    // `right` on a fixed box counts from the edge of the page, not the window:
    // without the scrollbar, which innerWidth includes
    const pageWidth = doc.documentElement.clientWidth || win.innerWidth;
    const mini = layout.mini;
    // room for the video by the scrollbar; it floats there unless minimized
    const room = !!mini && !!content && win.innerHeight >= MINI_HEIGHT && mini.supported;
    const floating = room && !folded;
    const width = room && content ? miniWidth(pageWidth - content.right) : 0;
    el.classList.toggle('ccl-bar--mini', room);
    el.classList.toggle('ccl-bar--folded', room && folded);
    el.classList.toggle('ccl-bar--corner', !room && !!content);
    setVar('--ccl-mini-width', room ? `${width}px` : null);
    setVar('--ccl-bar-right', room ? `${EDGE}px`
      : content ? `${Math.max(8, Math.round(pageWidth - content.right))}px` : null);
    fold.hidden = !room;

    // Above the notice only where it's under the bar (and the video, which is as
    // wide): on a wide screen it can sit off to one side
    const box = layout.notice();
    const rect = box && box.isConnected ? box.getBoundingClientRect() : null;
    const span = el.getBoundingClientRect();
    const under = !!rect && rect.height > 0 && rect.left < span.right && rect.right > span.left;
    const clear = under ? Math.max(0, win.innerHeight - rect!.top) : 0;
    setVar('--ccl-bar-clear', clear > 0 ? `${Math.round(clear)}px` : null);

    if (!mini) return;
    // the video sits on the bar's top edge
    if (floating) mini.float({ right: EDGE, bottom: win.innerHeight - el.getBoundingClientRect().top, width });
    else mini.dock();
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
    get mini() { return !!(layout && layout.mini && layout.mini.floating); },
    get folded() { return folded; },
    show: visible => {
      const was = !el.hidden;
      el.hidden = !visible;
      if (visible && !was) place();
      if (!visible && was && layout && layout.mini) layout.mini.dock();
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
      if (layout && layout.mini) layout.mini.dock();
      watchers.forEach(watcher => watcher.disconnect());
      el.remove();
    },
  };
  bar.setPlaying(false);
  return bar;
}
