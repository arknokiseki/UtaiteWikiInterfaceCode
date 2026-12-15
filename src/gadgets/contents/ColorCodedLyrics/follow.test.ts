import { Follower, SETTLE } from './follow.js';

const place = (top: number, height = 30): HTMLElement => {
  const el = document.createElement('span');
  el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  return el;
};

describe('Follower', () => {
  let lit: HTMLElement | null;
  let changes: boolean[];
  let follower: Follower;

  beforeEach(() => {
    jest.useFakeTimers();
    window.scrollBy = jest.fn();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    lit = null;
    changes = [];
    follower = new Follower(window, () => lit, on => changes.push(on));
  });
  afterEach(() => {
    follower.destroy();
    jest.useRealTimers();
  });

  test('scrolls a line outside the middle band to the middle', () => {
    follower.reveal(place(700), true);
    expect(window.scrollBy).toHaveBeenCalledWith({ top: 715 - 400, behavior: 'smooth' });
  });

  test('leaves a line in the middle band alone', () => {
    follower.reveal(place(300), true);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  test('not when off, not when the caller says no', () => {
    follower.reveal(place(700), false);
    follower.set(false);
    follower.reveal(place(700), true);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  test('jumps instead of gliding under reduced motion', () => {
    window.matchMedia = jest.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    follower.reveal(place(700), true);
    expect(window.scrollBy).toHaveBeenCalledWith({ top: 315, behavior: 'auto' });
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  test('scrolling the lit line off screen stops following', () => {
    lit = place(-200);
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(false);
    expect(changes).toEqual([false]);
  });

  test('scrolling with the lit line still on screen keeps following', () => {
    lit = place(500);
    window.dispatchEvent(new Event('touchmove'));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(true);
    expect(changes).toEqual([]);
  });

  test('scrolling back to the lit line turns it on again', () => {
    follower.set(false);
    lit = place(500);
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE);
    expect(changes).toEqual([false, true]);
  });

  test('judged only once the scroll stops', () => {
    lit = place(-200);
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE - 50);
    window.dispatchEvent(new Event('scroll')); // still gliding
    jest.advanceTimersByTime(SETTLE - 50);
    expect(follower.on).toBe(true);
    jest.advanceTimersByTime(50);
    expect(follower.on).toBe(false);
  });

  test('our own scrolling is not the reader scrolling', () => {
    lit = place(-200);
    window.dispatchEvent(new Event('scroll'));
    jest.advanceTimersByTime(SETTLE * 2);
    expect(follower.on).toBe(true);
  });

  test('scroll keys count, but not Space on a button', () => {
    lit = place(-200);
    const button = document.createElement('button');
    document.body.appendChild(button);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(false);
    button.remove();
  });

  test('nothing lit: scrolling changes nothing', () => {
    window.dispatchEvent(new Event('wheel'));
    jest.advanceTimersByTime(SETTLE);
    expect(follower.on).toBe(true);
  });
});
