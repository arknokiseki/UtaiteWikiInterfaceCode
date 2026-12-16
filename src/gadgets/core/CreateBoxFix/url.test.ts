import { createUrl, formFields, type EncodeTitle } from './url.js';

// mw.util.wikiUrlencode, as MediaWiki ships it.
const wikiUrlencode: EncodeTitle = (str) => encodeURIComponent(String(str))
  .replace(/'/g, '%27').replace(/%20/g, '_').replace(/%3B/g, ';').replace(/%40/g, '@')
  .replace(/%24/g, '$').replace(/%2C/g, ',').replace(/%2F/g, '/').replace(/%3A/g, ':');

const url = (fields: [string, string][]) => createUrl(fields, '/wiki/$1', wikiUrlencode);

describe('createUrl', () => {
  test('goes to the article path with the title as UTF-8 percent-escapes', () => {
    expect(url([
      ['action', 'edit'],
      ['title', 'SIXFONIA/Songs/ただ想う、君がため。 (Tada Omou, Kimi ga Tame..)'],
      ['create', 'Create this page'],
    ])).toBe(
      '/wiki/SIXFONIA/Songs/%E3%81%9F%E3%81%A0%E6%83%B3%E3%81%86%E3%80%81%E5%90%9B%E3%81%8C%E3%81%9F%E3%82%81%E3%80%82_(Tada_Omou,_Kimi_ga_Tame..)'
      + '?action=edit&create=Create+this+page',
    );
  });

  test('never goes through index.php?title=, which takes the broken redirect', () => {
    expect(url([['action', 'edit'], ['title', 'ただ']])).not.toMatch(/index\.php|title=/);
  });

  test('joins prefix onto the title and keeps other fields', () => {
    expect(url([
      ['action', 'edit'],
      ['prefix', 'Utaite:'],
      ['title', 'まふまふ'],
      ['preload', 'Template:Preload'],
      ['editintro', ''],
    ])).toBe('/wiki/Utaite:%E3%81%BE%E3%81%B5%E3%81%BE%E3%81%B5?action=edit&preload=Template%3APreload');
  });

  test('escapes characters that would break the URL, and "$" patterns', () => {
    expect(url([['action', 'edit'], ['title', 'A?b&c#d $& $1']]))
      .toBe('/wiki/A%3Fb%26c%23d_$%26_$1?action=edit');
  });

  test('trims the title', () => {
    expect(url([['action', 'edit'], ['title', '  Foo  ']])).toBe('/wiki/Foo?action=edit');
  });

  test('leaves empty titles and non-edit forms alone', () => {
    expect(url([['action', 'edit'], ['title', '   ']])).toBeNull();
    expect(url([['title', 'Special:Search'], ['search', 'foo']])).toBeNull();
    expect(url([['action', 'view'], ['title', 'Foo']])).toBeNull();
  });
});

describe('formFields', () => {
  test('reads an InputBox create form, including the clicked button', () => {
    document.body.innerHTML = `
      <form name="createbox" class="createbox" action="/w/index.php" method="get">
        <input type="hidden" value="edit" name="action" />
        <input name="title" value="ただ" required />
        <input type="submit" name="create" value="Create this page" />
      </form>`;
    const form = document.querySelector('form')!;
    const button = form.querySelector<HTMLElement>('[type=submit]')!;
    expect(formFields(form, button)).toEqual([
      ['action', 'edit'],
      ['title', 'ただ'],
      ['create', 'Create this page'],
    ]);
    expect(formFields(form)).toEqual([['action', 'edit'], ['title', 'ただ']]);
  });
});
