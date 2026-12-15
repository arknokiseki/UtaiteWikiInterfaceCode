import { parseTime, parseTimes, lineTimes, buildCues, activeAt, cueKey, formatTime } from './timing.js';

describe('parseTime', () => {
  test.each([
    ['62', 62], ['62.5', 62.5], ['1:02', 62], ['01:02', 62], ['1:2', 62], ['1:02.5', 62.5], ['1:02:03', 3723], ['0:00', 0],
  ])('%s is %d seconds', (token, seconds) => {
    expect(parseTime(token)).toBe(seconds);
  });

  test.each(['', 'abc', '1:', ':30', '1:60', '1:2:3:4', '1.5:00', '-1', '1:02.', '１:02'])('%s is not a time', token => {
    expect(parseTime(token)).toBeNull();
  });
});

describe('parseTimes', () => {
  test('one time per line, - for none, any spacing', () => {
    expect(parseTimes(' 1:02  1:06 - 1:14 ')).toEqual({ times: [62, 66, null, 74], bad: [] });
  });
  test('a malformed time counts as - and is reported', () => {
    expect(parseTimes('1:02 1:6O 1:10')).toEqual({ times: [62, null, 70], bad: ['1:6O'] });
  });
  test('empty', () => {
    expect(parseTimes('')).toEqual({ times: [], bad: [] });
  });
});

describe('lineTimes', () => {
  test('a line without its own time takes the nearest earlier one', () => {
    expect(lineTimes([62, null, 70], 4)).toEqual([62, 62, 70, 70]);
  });
  test('one time covers the whole part', () => {
    expect(lineTimes([62], 3)).toEqual([62, 62, 62]);
  });
  test('lines before the first time have none', () => {
    expect(lineTimes([null, 66], 2)).toEqual([null, 66]);
  });
  test('extra times are dropped', () => {
    expect(lineTimes([62, 66, 70], 2)).toEqual([62, 66]);
  });
  test('no times', () => {
    expect(lineTimes([], 2)).toEqual([null, null]);
  });
});

describe('buildCues / activeAt', () => {
  // part 0: lines at 10 and 14; part 1: one line at 14 (sung with part 0's second line);
  // part 2: written later on the page but sung first, at 5
  const cues = buildCues([[10, 14], [14], [5]]);
  const at = (t: number) => activeAt(cues, t).map(c => cueKey(c.part, c.line));

  test('sorted by time, page order kept for equal times', () => {
    expect(cues.map(c => [c.time, c.part, c.line])).toEqual([[5, 2, 0], [10, 0, 0], [14, 0, 1], [14, 1, 0]]);
  });
  test('nothing before the first time', () => {
    expect(at(4.9)).toEqual([]);
  });
  test('a line is lit from its time until the next later time', () => {
    expect(at(5)).toEqual(['2:0']);
    expect(at(9.99)).toEqual(['2:0']);
    expect(at(10)).toEqual(['0:0']);
  });
  test('equal times are lit together', () => {
    expect(at(14)).toEqual(['0:1', '1:0']);
  });
  test('the last time stays lit', () => {
    expect(at(999)).toEqual(['0:1', '1:0']);
  });
  test('lines that inherit a time are lit with their source', () => {
    expect(activeAt(buildCues([lineTimes([20], 3)]), 21).map(c => c.line)).toEqual([0, 1, 2]);
  });
  test('lines without a time are not cues', () => {
    expect(buildCues([[null, 3]]).map(c => c.line)).toEqual([1]);
  });
  test('no cues', () => {
    expect(activeAt([], 3)).toEqual([]);
  });
});

describe('formatTime', () => {
  test.each([[0, '0:00'], [5.9, '0:05'], [62, '1:02'], [600, '10:00'], [3723, '1:02:03'], [-3, '0:00']])('%d → %s', (s, text) => {
    expect(formatTime(s)).toBe(text);
  });
});
