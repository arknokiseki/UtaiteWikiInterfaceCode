import { compare, facts } from './facts.ts';

test('reads files, categories, links, addresses and text', () => {
  expect(facts('<div class="x">[[File:a_b.png|link=C|cap [[D]]]] \'\'\'[[e|shown]]\'\'\' [https://x.test/?a=1&amp;b=2 site]</div>[[Category:Songs]][[:Category:Linked]]')).toEqual({
    files: ['A b.png'], categories: ['Songs'], links: ['Category:Linked', 'D', 'E'], addresses: ['https://x.test/?a=1&b=2'], errors: [], text: 'shown site Category:Linked',
  });
});
test('other HTML with the same content is no difference', () => {
  expect(compare(facts('<span>[[A]] b</span>'), facts('<div><b>[[A]]</b>\n b</div>'))).toEqual([]);
});
test('says what is lost, added and broken', () => {
  const found = compare(facts('[[File:a.png]] [[A]]'), facts('[[B]] <strong class="error">Lua error</strong>'));
  expect(found.map((d) => `${d.kind}: ${d.detail.split('\n')[0]}`)).toEqual(['error: Lua error', 'lost file: A.png', 'lost link: A', 'added: link B', 'text: A']);
});
