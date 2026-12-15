import { createBar, WIDE } from './bar.js';

const rect = (top: number, right = 0, height = 100) =>
  () => ({ top, bottom: top + height, height, left: 0, right, width: right, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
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

  test('nothing to keep clear of: no offset', () => {
    notice.remove();
    const bar = make();
    bar.show(true);
    expect(bar.el.style.getPropertyValue('--ccl-bar-clear')).toBe('');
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
