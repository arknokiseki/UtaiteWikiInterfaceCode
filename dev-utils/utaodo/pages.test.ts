import { inMenu, withResults } from './pages.ts';

describe('results in an article', () => {
  const R = '{{Utaodo Collection results}}';
  it('at the end of the collaborations', () => expect(withResults('==Profile==\nA\n\n==Affiliations and Collaboration Projects==\n* B\n===C===\nD\n\n==Gallery==\nE')).toBe(
    `==Profile==\nA\n\n==Affiliations and Collaboration Projects==\n* B\n===C===\nD\n\n${R}\n\n==Gallery==\nE`));
  it('or before the gallery', () => expect(withResults('==Profile==\nA\n==Gallery==\nE')).toBe(`==Profile==\nA\n\n${R}\n\n==Gallery==\nE`));
  it('not inside a comment (Hidamu)', () => expect(withResults('A\n<!--==Discography==\n==Gallery==\nX -->\n==Trivia==\nT')).toBe(
    `A\n<!--==Discography==\n==Gallery==\nX -->\n\n${R}\n\n==Trivia==\nT`));
  it('only once, but a commented one does not count', () => {
    expect(withResults(`A ${R}\n==Trivia==\n`)).toBe(`A ${R}\n==Trivia==\n`);
    expect(withResults(`<!-- ${R} -->\n==Trivia==\n`)).toContain(`-->\n\n${R}\n\n==Trivia==`);
  });
  it('stops without a place', () => {
    expect(() => withResults('Only text')).toThrow('no place');
    expect(() => withResults(null)).toThrow('does not exist');
  });
});

describe('the menu', () => {
  const menu = '\n* navigation\n** a|b\n* Events\n** Utattemita Tours|Utattemita Tours\n** X|Anikora $1\n* Editing guides\n** c|d\n';
  it('last in Events, once', () => {
    const out = inMenu(menu);
    expect(out).toBe(menu.replace('* Editing', () => '** Utaodo Collection|Utaodo Collection\n* Editing'));
    expect(inMenu(out)).toBe(out);
  });
  it('stops without Events', () => expect(() => inMenu('* navigation\n** a|b\n')).toThrow('no Events'));
});
