import { MiniPlayer, miniWidth, MINI, MINI_MIN, MINI_MAX, EDGE } from './mini.js';
import { FIGURE, stubPopover } from './fixtures.js';

describe('miniWidth', () => {
  test('fills the room right of the content, between the smallest and largest size', () => {
    expect(miniWidth(93)).toBe(MINI_MIN); // 1280 px window: no room, the smallest player
    expect(miniWidth(413)).toBe(413 - 2 * EDGE); // 1920 px window: the room by the scrollbar
    expect(miniWidth(1000)).toBe(MINI_MAX);
  });

  test('never under 200 px tall, which YouTube requires of a player', () => {
    expect((miniWidth(0) * 9) / 16).toBeGreaterThanOrEqual(200);
  });
});

describe('MiniPlayer', () => {
  let popover: ReturnType<typeof stubPopover>;
  let figure: HTMLElement;
  let wrapper: HTMLElement;
  let mini: MiniPlayer;
  beforeEach(() => {
    popover = stubPopover();
    document.body.innerHTML = FIGURE;
    figure = document.querySelector('figure')!;
    wrapper = figure.querySelector('.embedvideo-wrapper')!;
    Object.defineProperty(figure, 'offsetHeight', { configurable: true, value: 246 });
    mini = new MiniPlayer(() => figure.querySelector('.embedvideo-wrapper'));
  });
  afterEach(() => {
    popover.restore();
    document.body.innerHTML = '';
  });

  test('floats the video into the corner without moving it in the page', () => {
    expect(mini.supported).toBe(true);
    mini.float({ right: 16, bottom: 60, width: 356 });
    expect(mini.floating).toBe(true);
    expect(wrapper.parentElement).toBe(figure);
    expect(wrapper.getAttribute('popover')).toBe('manual');
    expect(wrapper.classList.contains(MINI)).toBe(true);
    expect(popover.shown).toHaveBeenCalledTimes(1);
    expect(wrapper.style.getPropertyValue('--ccl-mini-right')).toBe('16px');
    expect(wrapper.style.getPropertyValue('--ccl-mini-bottom')).toBe('60px');
    expect(wrapper.style.getPropertyValue('--ccl-mini-width')).toBe('356px');
    // its place keeps its height, so the page doesn't jump
    expect(figure.style.minHeight).toBe('246px');
  });

  test('floating again only moves it', () => {
    mini.float({ right: 16, bottom: 60, width: 356 });
    mini.float({ right: 16, bottom: 200, width: 381 });
    expect(popover.shown).toHaveBeenCalledTimes(1);
    expect(wrapper.style.getPropertyValue('--ccl-mini-bottom')).toBe('200px');
    expect(wrapper.style.getPropertyValue('--ccl-mini-width')).toBe('381px');
  });

  test('docking puts everything back', () => {
    mini.float({ right: 16, bottom: 60, width: 356 });
    mini.dock();
    expect(mini.floating).toBe(false);
    expect(popover.hidden).toHaveBeenCalledTimes(1);
    expect(wrapper.hasAttribute('popover')).toBe(false);
    expect(wrapper.classList.contains(MINI)).toBe(false);
    expect(wrapper.style.getPropertyValue('--ccl-mini-width')).toBe('');
    expect(figure.style.minHeight).toBe('');
    mini.dock();
    expect(popover.hidden).toHaveBeenCalledTimes(1);
  });

  test('a browser without popovers keeps the video where it is', () => {
    popover.restore();
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).showPopover;
    expect(mini.supported).toBe(false);
    mini.float({ right: 16, bottom: 60, width: 356 });
    expect(mini.floating).toBe(false);
    expect(wrapper.hasAttribute('popover')).toBe(false);
  });

  test('no video: nothing to float', () => {
    wrapper.remove();
    expect(mini.supported).toBe(false);
  });
});
