import { mayBeProtected, formatExpiry, userLink } from './protection.js';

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

test('userLink copes with a hidden user', () => {
  const html = { escape: (s: string) => s.replace(/</g, '&lt;') };
  expect(userLink('A<b', (t) => '/wiki/' + t, html.escape)).toBe('<a href="/wiki/User:A&lt;b">A&lt;b</a>');
  expect(userLink(undefined, (t) => t, html.escape)).toBe('(username hidden)');
});
