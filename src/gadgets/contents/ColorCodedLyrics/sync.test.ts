import { LyricsSync, ACTIVE, TIMED_PART, TIMED_LINE, type SyncEnv } from './sync.js';
import { STATE, type PlayerUpdate } from './clock.js';
import type { Player } from './player.js';
import { FIGURE, stubPopover } from './fixtures.js';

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

  test('a floating video stays up in full screen', () => {
    const popover = stubPopover();
    try {
      setup();
      const player = loadPlayer();
      player.report({ time: 5, state: STATE.PLAYING, duration: 225 });
      inView(false);
      const wrapper = document.querySelector('.embedvideo-wrapper')!;
      expect(wrapper.getAttribute('popover')).toBe('manual');
      fullscreen(player.iframe);
      expect(wrapper.getAttribute('popover')).toBe('manual');
      fullscreen(null);
      inView(true);
      expect(wrapper.hasAttribute('popover')).toBe(false);
    } finally {
      popover.restore();
    }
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
