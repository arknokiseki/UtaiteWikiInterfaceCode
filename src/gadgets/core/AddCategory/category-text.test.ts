import { applyCategoryEdits, highlightMatch, canHoldCategories } from './category-text.js';

const edit = (text: string, add: string[], remove: string[] = [], template = false) =>
  applyCategoryEdits(text, { add, remove, namespace: 'Category', template });

describe('adding categories', () => {
  test('goes at the end of an article', () => {
    expect(edit('Text', ['A', 'B'])).toBe('Text\n[[Category:A]]\n[[Category:B]]\n');
  });

  test('is skipped for one that is already there, however it is written', () => {
    expect(edit('Text\n[[category:some_name|Key]]', ['Some name'])).toBe('Text\n[[category:some_name|Key]]');
  });

  test('on a template stays off the pages that use it', () => {
    expect(edit('Text<noinclude>\n{{doc}}\n</noinclude>', ['A'], [], true))
      .toBe('Text<noinclude>\n{{doc}}\n[[Category:A]]\n</noinclude>');
    // No line break before a new <noinclude>: it would end up on those pages too.
    expect(edit('Text', ['A'], [], true)).toBe('Text<noinclude>\n[[Category:A]]\n</noinclude>');
    expect(edit('<noinclude>x</noinclude>Text', ['A'], [], true))
      .toBe('<noinclude>x</noinclude>Text<noinclude>\n[[Category:A]]\n</noinclude>');
  });

  test('keeps the blank lines of a template, which can be part of its output', () => {
    expect(edit('a\n\n\n\nb', ['A'], [], true)).toContain('a\n\n\n\nb');
  });
});

test('removing takes every spelling out', () => {
  expect(edit('x\n[[Category:A b]]\n[[ category : a_b |k]]\ny', [], ['A b'])).toBe('x\n\ny');
});

test.each([['wikitext', true], ['Scribunto', false], ['sanitized-css', false], ['css', false], ['json', false], ['GadgetDefinition', false]])(
  'a %s page: %s', (model, ok) => { expect(canHoldCategories(model)).toBe(ok); });

test('the highlight never cuts an escaped character in two', () => {
  expect(highlightMatch('Rock & Roll', 'amp')).toBe('Rock &amp; Roll');
  expect(highlightMatch('Rock & Roll', '& r')).toBe('Rock <span class="match">&amp; R</span>oll');
  expect(highlightMatch('<b> a<b>', 'b')).toBe('&lt;<span class="match">b</span>&gt; a&lt;<span class="match">b</span>&gt;');
  expect(highlightMatch('abc', '')).toBe('abc');
});
