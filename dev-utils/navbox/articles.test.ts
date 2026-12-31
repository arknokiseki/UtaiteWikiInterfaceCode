import { readFileSync } from 'node:fs';
import { pagesOf, withNavbox } from './articles.ts';

describe('withNavbox', () => {
  it.each([
    ['text\n\n[[Category:A]]\n[[Category:B]]', 'text\n\n{{N}}\n\n[[Category:A]]\n[[Category:B]]'],
    ['text\n}}{{Category|A}}', 'text\n}}\n\n{{N}}\n\n{{Category|A}}'],
    ['text\n\n{{ref}}', 'text\n\n{{ref}}\n\n{{N}}'],
    ['a [[Category:X]] b\n', 'a [[Category:X]] b\n\n{{N}}'],
    ['x\n[[category:a|b]]\n', 'x\n\n{{N}}\n\n[[category:a|b]]'],
    ['<noinclude>x</noinclude>\n[[Category:A]]', '<noinclude>x</noinclude>\n\n{{N}}\n\n[[Category:A]]'],
    ['text\n{{DEFAULTSORT:A}}\n[[Category:A]]', 'text\n\n{{N}}\n\n{{DEFAULTSORT:A}}\n[[Category:A]]'],
    ['text\n\n{{N}}\n\n[[Category:A]]', 'text\n\n{{N}}\n\n[[Category:A]]'],
  ])('%j', (before, after) => {
    expect(withNavbox(before, 'N')).toBe(after);
    expect(withNavbox(after, 'N')).toBe(after);
  });
  it('is only on the page itself where the page is shown in others', () => {
    expect(withNavbox('x\n}}\n\n<noinclude>\n[[Category:A]]\n</noinclude>\n', 'N', true)).toBe('x\n}}\n\n<noinclude>\n{{N}}\n\n[[Category:A]]\n</noinclude>');
    expect(withNavbox('x\n[[Category:A]]', 'N', true)).toBe('x\n\n<noinclude>{{N}}</noinclude>\n\n[[Category:A]]');
  });
  it('finds the pages of a navbox', () => {
    const of = (name: string) => pagesOf(readFileSync(`wiki/templates/${name}.wikitext`, 'utf8'));
    expect(of('STPR navbox')).toHaveLength(24);
    expect(of('STPR navbox').slice(0, 2)).toEqual(['Strawberry Prince', 'Rinu']);
    expect(of('VOISING navbox')).toHaveLength(26);
    expect(of('SIXFONIA navbox')).toEqual(['LAN', 'Ameno Kosame', 'Illma', 'Hima72', 'Mikoto', 'Suchi', 'SIXFONIA/Discography', 'SIXFONIA/Songs/廻 (Meguri)',
      'SIXFONIA/Songs/J0KER×JOK3R', 'SIXFONIA/Songs/ただ想う、君がため。 (Tada Omou, Kimi ga Tame.)', 'SIXFONIA', 'SIXFONIA/Songs']);
    expect(of('UraShimaSakataSen navbox')).toHaveLength(14);
    expect(of('Kagerou Project navbox')).toHaveLength(13);
    expect(of('Utattemita Tours navbox')).toHaveLength(10);
  });
});
