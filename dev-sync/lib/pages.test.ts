import { candidates, clean, parsePages, stateOfFile, stateOfPlan } from './pages.ts';

describe('files of pages', () => {
  test('each namespace has its folder', () => {
    expect(candidates('Module:SNS/sites')[0]).toBe('wiki/modules/SNS/sites.lua');
    expect(candidates('Template:Box/styles.css')).toContain('wiki/templates/Box/styles.css.css');
    expect(candidates('Category:Galleries to check')).toContain('wiki/categories/Galleries to check.wikitext');
    expect(candidates('Utaite Wiki:Tutorial/Albums')).toContain('wiki/project/Tutorial/Albums.wikitext');
    expect(candidates('MediaWiki:PWA-default-serviceWorker.js')).toContain('wiki/mediawiki/PWA-default-serviceWorker.js');
  });
  test('an article keeps a colon that is not a namespace', () => {
    expect(candidates('Re:verb')).toContain('wiki/pages/Re%3Averb.wikitext');
  });
  test('a page can name its file', () => {
    expect(parsePages('Module:A | Template:TmBox=wiki/templates/TmBox icon.wikitext|')).toEqual([
      { title: 'Module:A' }, { title: 'Template:TmBox', file: 'wiki/templates/TmBox icon.wikitext' }]);
  });
});

describe('what may be saved', () => {
  test('line endings, outer space and the layout of JSON make no difference', () => {
    expect(clean('a\r\nb\n')).toBe(clean('a\nb'));
    expect(clean('{ "a": 1 }')).toBe(clean('{\n\t"a": 1\n}'));
    expect(clean('{{Album}}')).toBe('{{Album}}');
  });
  test('a version from the repository may be replaced, anything else is an edit', () => {
    expect(stateOfFile(null, 'new', [])).toBe('new');
    expect(stateOfFile('new\n', 'new', [])).toBe('same');
    expect(stateOfFile('old', 'new', ['newer', 'old\r\n'])).toBe('changes');
    expect(stateOfFile('old, and a fix', 'new', ['newer', 'old'])).toBe('EDITED');
  });
  test('a plan only fits the revision it was made from', () => {
    expect(stateOfPlan({ text: 'old', revid: 5 }, 'new', 5)).toBe('changes');
    expect(stateOfPlan({ text: 'old', revid: 6 }, 'new', 5)).toBe('EDITED');
    expect(stateOfPlan({ text: 'old', revid: 6 }, 'new', null)).toBe('EDITED');
    expect(stateOfPlan({ text: 'new', revid: 6 }, 'new', 5)).toBe('same');
    expect(stateOfPlan(null, 'new', null)).toBe('new');
    expect(stateOfPlan(null, 'new', 5)).toBe('GONE');
  });
});
