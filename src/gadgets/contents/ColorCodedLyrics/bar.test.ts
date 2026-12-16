import { createBar, WIDE } from './bar.js';
import { MiniPlayer, MINI_HEIGHT, MINI_MIN, EDGE } from './mini.js';
import { FIGURE, stubPopover } from './fixtures.js';

const rect = (top: number, right = 0, height = 100, left = 0) =>
  () => ({ top, bottom: top + height, height, left, right, width: right - left, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const setWidth = (width: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });

describe('where the bar sits', () => {
  let content: HTMLElement;
  let notice: HTMLElement;
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    setWidth(800);
    content = document.createElement('div');
    content.getBoundingClientRect = rect(0, 1100);
    notice = document.createElement('div');
    notice.className = 'mw-cookiewarning-container';
    notice.getBoundingClientRect = rect(604, 1000, 100);
    document.body.append(content, notice);
  });
  afterEach(() => { document.body.innerHTML = ''; });

  const make = () => createBar(document, { toggle: () => {}, follow: () => {} }, {
    win: window, content, notice: () => document.querySelector('.mw-cookiewarning-container'),
  });

  test('above the cookie notice while it is there', async () => {
    const bar = make();
    bar.el.getBoundingClientRect = rect(620, 600, 44, 200);
    bar.show(true);
    expect(bar.el.style.getPropertyValue('--ccl-bar-clear')).toBe('164px');
    notice.remove(); // accepting it takes it off the page
    await Promise.resolve(); // MutationObserver callbacks run as microtasks
    expect(bar.el.style.getPropertyValue('--ccl-bar-clear')).toBe('');
    bar.destroy();
  });

  test('at the content’s bottom-right corner on a wide screen, centered otherwise', () => {
    const bar = make();
    bar.show(true);
    expect(bar.el.classList.contains('ccl-bar--corner')).toBe(false);
    setWidth(WIDE + 200);
    window.dispatchEvent(new Event('resize'));
    expect(bar.el.classList.contains('ccl-bar--corner')).toBe(true);
    expect(bar.el.style.getPropertyValue('--ccl-bar-right')).toBe(`${WIDE + 200 - 1100}px`);
    bar.destroy();
  });

  test('a notice off to one side, not under the bar: no offset', () => {
    const bar = make();
    bar.el.getBoundingClientRect = rect(620, 1180, 44, 1010);
    bar.show(true);
    expect(bar.el.style.getPropertyValue('--ccl-bar-clear')).toBe('');
    bar.destroy();
  });

  test('nothing to keep clear of: no offset', () => {
    notice.remove();
    const bar = make();
    bar.show(true);
    expect(bar.el.style.getPropertyValue('--ccl-bar-clear')).toBe('');
    bar.destroy();
  });
});

describe('the mini player on a big screen', () => {
  let popover: ReturnType<typeof stubPopover>;
  let content: HTMLElement;
  let mini: MiniPlayer;
  beforeEach(() => {
    popover = stubPopover();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    setWidth(WIDE + 280);
    document.body.innerHTML = FIGURE;
    content = document.createElement('div');
    content.getBoundingClientRect = rect(0, 1180);
    document.body.append(content);
    mini = new MiniPlayer(() => document.querySelector('.embedvideo-wrapper'));
  });
  afterEach(() => {
    popover.restore();
    document.body.innerHTML = '';
  });

  const make = () => createBar(document, { toggle: () => {}, follow: () => {} }, {
    win: window, content, notice: () => null, mini,
  });
  const fold = (bar: ReturnType<typeof make>) => bar.el.querySelector<HTMLButtonElement>('.ccl-bar__fold')!;
  const resize = (width: number, height = 768) => {
    setWidth(width);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
    window.dispatchEvent(new Event('resize'));
  };

  test('the video floats by the scrollbar, the bar under it, as wide as it', () => {
    const bar = make();
    bar.show(true);
    expect(mini.floating).toBe(true);
    expect(bar.mini).toBe(true);
    expect(bar.el.classList.contains('ccl-bar--mini')).toBe(true);
    expect(bar.el.classList.contains('ccl-bar--corner')).toBe(false);
    expect(bar.el.style.getPropertyValue('--ccl-bar-right')).toBe(`${EDGE}px`);
    // 100 px of room right of the content: the smallest player
    expect(bar.el.style.getPropertyValue('--ccl-mini-width')).toBe(`${MINI_MIN}px`);
    expect(fold(bar).hidden).toBe(false);
    bar.destroy();
    expect(mini.floating).toBe(false);
  });

  test('hiding the bar puts the video back', () => {
    const bar = make();
    bar.show(true);
    bar.show(false);
    expect(mini.floating).toBe(false);
    bar.destroy();
  });

  test('a narrow or short window keeps the bar alone', () => {
    const bar = make();
    bar.show(true);
    resize(WIDE - 1);
    expect(mini.floating).toBe(false);
    expect(bar.el.classList.contains('ccl-bar--mini')).toBe(false);
    expect(fold(bar).hidden).toBe(true);
    resize(WIDE + 280, MINI_HEIGHT - 1);
    expect(mini.floating).toBe(false);
    expect(bar.el.classList.contains('ccl-bar--corner')).toBe(true);
    resize(WIDE + 280);
    expect(mini.floating).toBe(true);
    bar.destroy();
  });

  test('the chevron minimizes the video and shows it again; the bar stays put', () => {
    const bar = make();
    bar.show(true);
    expect(fold(bar).getAttribute('aria-label')).toBe('Minimize video');
    expect(fold(bar).getAttribute('aria-expanded')).toBe('true');
    fold(bar).click();
    expect(mini.floating).toBe(false);
    expect(bar.mini).toBe(false);
    expect(bar.folded).toBe(true);
    expect(bar.el.hidden).toBe(false);
    // same place and width as under the video, so the button stays under the pointer
    expect(bar.el.classList.contains('ccl-bar--mini')).toBe(true);
    expect(bar.el.classList.contains('ccl-bar--folded')).toBe(true);
    expect(bar.el.style.getPropertyValue('--ccl-bar-right')).toBe(`${EDGE}px`);
    expect(fold(bar).getAttribute('aria-label')).toBe('Show video');
    expect(fold(bar).getAttribute('aria-expanded')).toBe('false');
    fold(bar).click();
    expect(mini.floating).toBe(true);
    expect(bar.el.classList.contains('ccl-bar--folded')).toBe(false);
    bar.destroy();
  });

  test('minimized stays minimized after the reader goes back to the video and down again', () => {
    const bar = make();
    bar.show(true);
    fold(bar).click();
    bar.show(false);
    bar.show(true);
    expect(mini.floating).toBe(false);
    expect(bar.folded).toBe(true);
    resize(WIDE + 300);
    expect(mini.floating).toBe(false);
    bar.destroy();
  });

  test('a browser without popovers keeps the bar alone', () => {
    popover.restore();
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).showPopover;
    const bar = make();
    bar.show(true);
    expect(bar.mini).toBe(false);
    expect(bar.el.classList.contains('ccl-bar--corner')).toBe(true);
    bar.destroy();
  });
});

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

  test('a progress line: the share of the song played', () => {
    const bar = createBar(document, { toggle: () => {}, follow: () => {} });
    bar.setTime(54, 216);
    expect(bar.el.style.getPropertyValue('--ccl-progress')).toBe('0.25');
    bar.setTime(300, 216);
    expect(bar.el.style.getPropertyValue('--ccl-progress')).toBe('1');
    bar.setTime(5, 0);
    expect(bar.el.style.getPropertyValue('--ccl-progress')).toBe('');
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
