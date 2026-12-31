import { readFileSync } from 'node:fs';
import { loadLuaModule, toLua } from './lua-harness.ts';

describe('Module:Gallery', () => {
  const m = loadLuaModule('wiki/modules/Gallery.lua');
  const call = (args: Record<string, string>) => `{${Object.entries(args).map(([k, v]) => `[${/^\d+$/.test(k) ? k : JSON.stringify(k)}]=${toLua(v)}`).join(',')}}`;
  const html = (args: Record<string, string>, options = 'nil') => m.eval(`(M._render(${call(args)}, ${options}))`) as string;
  const lost = (args: Record<string, string>) => m.eval(`tostring(select(2, M._render(${call(args)})))`);
  const unnamed = (...values: string[]) => Object.fromEntries(values.map((v, i) => [String(i + 1), v]));
  /** What is shown: "file: caption" */
  const shown = (args: Record<string, string>) => [...html(args).matchAll(/\[\[File:(.*?)\|120x140px\]\]<\/div><\/div>(?:<div class="ugallery__caption">([\s\S]*?)<\/div>)?/g)].map((x) => `${x[1]}: ${x[2] ?? ''}`);

  it('takes parameters without names', () => {
    expect(shown(unnamed('A.png', 'a', ' B.png\n', ' b '))).toEqual(['A.png: a', 'B.png: b']);
    expect(shown(unnamed('A.png'))).toEqual(['A.png: ']);
  });
  it('takes parameters with names, in the order of their numbers', () => {
    expect(shown({ image10: 'C.png', image2: 'B.png', caption2: 'b', image1: 'A.png', caption1: 'a' })).toEqual(['A.png: a', 'B.png: b', 'C.png: ']);
    expect(shown({ image: 'A.png', caption: 'a' })).toEqual(['A.png: a']);
  });
  it('takes both at once and loses no picture', () => {
    expect(shown({ ...unnamed('A.png', 'a'), image2: 'B.png', caption2: 'b' })).toEqual(['A.png: a', 'B.png: b']);
    expect(shown({ ...unnamed('A.png', 'a'), image1: 'B.png', caption1: 'b' })).toEqual(['A.png: a', 'B.png: b']);
    expect(shown({ ...unnamed('A.png'), caption1: 'a' })).toEqual(['A.png: a']);
  });
  it('has no limit, and shows each picture once', () => {
    const many = shown(unnamed(...Array.from({ length: 300 }, (_, i) => [`${i + 1}.png`, `c${i + 1}`]).flat()));
    expect(many).toEqual(Array.from({ length: 300 }, (_, i) => `${i + 1}.png: c${i + 1}`));
  });
  it('skips gaps', () => expect(shown(unnamed('', '', 'B.png', 'b', '', '', 'D.png', 'd'))).toEqual(['B.png: b', 'D.png: d']));
  it('takes File: in front of a name', () => expect(shown(unnamed('File:A.png', '', 'file: B.png'))).toEqual(['A.png: ', 'B.png: ']));
  it('says when there is nothing', () => expect(html({ noscroll: 'true' })).toBe('<div>Currently none or to be added.</div><div style="clear:both;"></div>'));
  it.each<[Record<string, string>, string]>([
    [{}, ' style="max-height:230px"'], [{ height: '140' }, ' style="max-height:140px"'],
    [{ height: '50', 'height-unit': 'vh' }, ' style="max-height:50vh"'], [{ noscroll: 'true' }, ''], [{ height: '' }, ''],
    [{ height: '1px;color:red' }, ''], [{ height: '9', 'height-unit': '"><b>' }, ' style="max-height:9px"'],
  ])('height %j', (args, style) => expect(html({ '1': 'A.png', ...args })).toContain(`<div class="ugallery"${style}>`));
  it('leaves out the link', () => expect(html(unnamed('A.png'), '{ nolink = true }')).toContain('[[File:A.png|120x140px|link=]]'));
  it('takes ready wikitext', () => expect(html(unnamed('[[File:A.png|thumb]]<br>x', 'a'), '{ raw = true }')).toContain('<div class="ugallery__frame"><div>[[File:A.png|thumb]]<br>x</div></div>'));
  it('gives lists and paragraphs their own lines', () => {
    expect(html(unnamed('A.png', '\n* a\n* b\n'))).toContain('caption">\n* a\n* b\n</div>');
    expect(html(unnamed('A.png', 'a\n\n b'))).toContain('caption">\na\n\nb\n</div>');
    expect(html(unnamed('A.png', '\na<br>\n b\n'))).toContain('caption">a<br>\nb</div>');
    expect(html(unnamed('A.png', '* a'))).toContain('caption">* a</div>');
  });
  it('notices what is not shown', () => {
    expect(lost(unnamed('A.png', 'a'))).toBe('false');
    expect(lost({ '1': 'A.png', height: '9', 'height-unit': 'vh', noscroll: 'true', image2: 'B.png', caption2: 'b' })).toBe('false');
    expect(lost(unnamed('A.png', 'a', '', 'b'))).toBe('true');
    expect(lost({ '1': 'A.png', caption3: 'b' })).toBe('true');
    expect(lost({ '1': 'A.png', position: 'center' })).toBe('true');
    expect(lost({ '1': 'A.png', '[https://a.b/watch?v': 'x' })).toBe('true');
    expect(lost(unnamed('A.png', '', '', ''))).toBe('false');
  });
  it.each([['Gallery', 'main'], ['Gallery/nolink', 'main|nolink=yes'], ['Gallery/CustomFormat', 'main|raw=yes']])('%s uses the module', (name, invoke) => expect(readFileSync(`wiki/templates/${name}.wikitext`, 'utf8')).toContain(`{{#invoke:Gallery|${invoke}}}`));
});
