import { parseContext, fill, replacement, lineHeightPx } from './context.js';

/** The text with | at the caret */
const at = (marked: string) => ({ text: marked.replace('^', ''), caret: marked.indexOf('^') });
const parse = (marked: string) => { const { text, caret } = at(marked); return parseContext(text, caret); };

describe('picking a suggestion', () => {
  const pick = (typed: string, title: string, now = typed) => {
    const context = parse(typed)!;
    const { text, caret } = at(now);
    const r = replacement(text, caret, context, fill(context.format, title));
    return r && text.slice(0, r.from) + r.insert + text.slice(r.to);
  };

  test.each([
    ['a [[Som^ b', 'Some page', 'a [[Some page]] b'],
    ['[[:Cat^', 'Category:X', '[[:Category:X]]'],
    ['{{Inf^', 'Infobox', '{{Infobox}}'],
    ['{{subst:Inf^', 'Infobox', '{{subst:Infobox}}'],
    ['{{subst::Pag^', 'Page', '{{subst::Page}}'],
    ['{{:Pag^', 'Page', '{{:Page}}'],
  ])('%s with %s', (typed, title, result) => { expect(pick(typed, title)).toBe(result); });

  test('a title with $ in it stays as it is', () => {
    expect(pick('[[A^', "A$&B $' $$")).toBe("[[A$&B $' $$]]");
  });

  test('does nothing when the caret has moved somewhere else since', () => {
    expect(pick('[[Som^\nkeep this\n', 'Some page', '[[Som\nkeep this\n^')).toBeNull();
    expect(pick('[[Som^ [[x', 'Some page', '[[Som [[x^')).toBeNull();
  });
});

test.each(['{{{par^', '{{#if^', '[[a]] ^', '[[a|b^', 'plain^'])('no suggestions in %s', (t) => { expect(parse(t)).toBeNull(); });

test('a line height of "normal" still gives a number', () => {
  expect(lineHeightPx('24px', '14px')).toBe(24);
  expect(lineHeightPx('normal', '15px')).toBe(18);
  expect(lineHeightPx('', '')).toBe(20);
});
