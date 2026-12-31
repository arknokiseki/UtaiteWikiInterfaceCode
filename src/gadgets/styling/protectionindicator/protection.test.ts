import { mayBeProtected, formatExpiry, parseProtections } from './protection.js';

describe('mayBeProtected', () => {
  test('an unprotected article needs no lookup', () => {
    expect(mayBeProtected({ wgRestrictionEdit: [], wgRestrictionMove: [] }, 0)).toBe(false);
    expect(mayBeProtected({}, 0)).toBe(false);
  });
  test('any restriction does', () => {
    expect(mayBeProtected({ wgRestrictionEdit: [], wgRestrictionMove: ['sysop'] }, 0)).toBe(true);
    expect(mayBeProtected({ wgRestrictionCreate: ['sysop'] }, 0)).toBe(true);
  });
  // Cascading protection is not in wgRestriction*, and it reaches what a page is built from.
  test.each([10, 828])('namespace %i always does', (ns) => { expect(mayBeProtected({ wgRestrictionEdit: [] }, ns)).toBe(true); });
});

test('formatExpiry', () => {
  expect(formatExpiry('infinity')).toBe('infinite');
  expect(formatExpiry('')).toBe('infinite');
  expect(formatExpiry('2026-03-01T12:34:00Z')).toMatch(/^\d\d:\d\d, \d+ [A-Z][a-z]+ 2026$/);
  expect(formatExpiry('soon')).toBe('soon');
});

test('parseProtections gives one entry per lock', () => {
  const edit = { type: 'edit', level: 'sysop', expiry: 'infinity' };
  expect(parseProtections(undefined)).toEqual([]);
  expect(parseProtections([edit, { ...edit, source: 'A' }, { ...edit, source: 'B' }])).toEqual([
    { action: 'edit', level: 'sysop', expiry: 'infinity', cascading: false },
    { action: 'edit', level: 'sysop', expiry: 'infinity', cascading: true },
  ]);
});
