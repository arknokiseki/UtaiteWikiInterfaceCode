import { mentions } from './mentions.ts';

test('calls and full names are sure', () => {
  for (const code of ['{{old box|a}}', '{{ Old_box }}', '{{subst:Old box}}', '[[Template:Old box]]', 'preload=Template:Old_box']) {
    expect([code, mentions(code, 'Template:Old box').sure]).toEqual([code, true]);
  }
  expect(mentions('{{#invoke:Old|main}}', 'Module:Old').sure).toBe(true);
  expect(mentions("require('Module:Old')", 'Module:Old').sure).toBe(true);
});
test('subpages and longer names are other pages', () => {
  for (const code of ['{{Old box/doc}}', 'Template:Old box/doc', '{{Old boxes}}']) expect(mentions(code, 'Template:Old box')).toEqual({ sure: false, word: false });
});
test('a name that Lua puts together is found as a word', () => {
  expect(mentions("title = 'Template:' .. (x and 'Old box' or y)", 'Template:Old box')).toEqual({ sure: false, word: true });
  expect(mentions("'Tl'", 'Template:Tl').word).toBe(false);
});
