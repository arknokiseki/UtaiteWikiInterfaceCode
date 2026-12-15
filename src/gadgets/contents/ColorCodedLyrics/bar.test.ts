import { createBar } from './bar.js';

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
