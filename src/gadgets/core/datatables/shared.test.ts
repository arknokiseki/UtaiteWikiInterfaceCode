import { trackNumber, once } from './shared.js';

test('tracks sort by number, then letter', () => {
  const tracks = ['10', '2', '1b', '1', '<b>1a</b>', '1-c', 'Bonus'];
  expect(tracks.sort((a, b) => trackNumber(a) - trackNumber(b))).toEqual(['1', '<b>1a</b>', '1b', '1-c', '2', '10', 'Bonus']);
  expect(trackNumber(3 as any)).toBe(3000);
});

test('once shares one load, and a failed one can be tried again', async () => {
  let calls = 0;
  let fail = true;
  const load = once(() => { calls++; return fail ? Promise.reject(new Error('offline')) : Promise.resolve(); });
  const both = await Promise.allSettled([load(), load()]);
  expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  expect(calls).toBe(1);
  fail = false;
  await load();
  await load();
  expect(calls).toBe(2);
});
