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
