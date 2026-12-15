import { Clock, STATE } from './clock.js';

describe('Clock', () => {
  test('starts unstarted at 0', () => {
    const c = new Clock();
    expect(c.playing).toBe(false);
    expect(c.time(5000)).toBe(0);
  });

  test('a paused video stays at its reported time', () => {
    const c = new Clock();
    c.update({ time: 30, state: STATE.PAUSED }, 0);
    expect(c.time(5000)).toBe(30);
  });

  test('a playing video runs on between reports', () => {
    const c = new Clock();
    c.update({ time: 30, state: STATE.PLAYING }, 1000);
    expect(c.time(3000)).toBeCloseTo(32);
  });

  test('at the playback rate', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING, rate: 1.5 }, 0);
    expect(c.time(2000)).toBeCloseTo(13);
  });

  test('a rate change keeps the time so far', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ rate: 2 }, 1000);
    expect(c.time(2000)).toBeCloseTo(13);
  });

  test('pausing freezes the time where it was', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ state: STATE.PAUSED }, 2000);
    expect(c.time(9000)).toBeCloseTo(12);
  });

  test('buffering freezes too', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ state: STATE.BUFFERING }, 1000);
    expect(c.time(5000)).toBeCloseTo(11);
  });

  test('a report a hair behind the estimate is ignored, so the highlight does not flicker back', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ time: 10.9 }, 1000);
    expect(c.time(1000)).toBeCloseTo(11);
  });

  test('a report ahead of the estimate is taken', () => {
    const c = new Clock();
    c.update({ time: 10, state: STATE.PLAYING }, 0);
    c.update({ time: 11.2 }, 1000);
    expect(c.time(1000)).toBeCloseTo(11.2);
  });

  test('scrubbing back in the player is taken at once', () => {
    const c = new Clock();
    c.update({ time: 60, state: STATE.PLAYING }, 0);
    c.update({ time: 20 }, 1000);
    expect(c.time(1000)).toBeCloseTo(20);
  });

  test('set moves the time outright (our own seek)', () => {
    const c = new Clock();
    c.update({ time: 60, state: STATE.PLAYING }, 0);
    c.set(5, 1000);
    expect(c.time(2000)).toBeCloseTo(6);
  });

  test('keeps the duration', () => {
    const c = new Clock();
    c.update({ duration: 225 }, 0);
    c.update({ duration: 0 }, 0);
    expect(c.duration).toBe(225);
  });
});
