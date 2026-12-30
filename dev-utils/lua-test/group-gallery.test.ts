import { loadLuaModule, toLua } from './lua-harness.ts';

const m = loadLuaModule('wiki/modules/GroupGallery.lua', 'M', { modules: { 'Module:SNS': 'wiki/modules/SNS.lua' } });
const T = "'\"`UNIQ--ref-00000001-QINU`\"'";
const marker = `\x7f${T}\x7f`;

describe('Module:GroupGallery fields', () => {
  it.each([
    ['2020 - present', '2020–present'], ['2014 - Present', '2014–present'], ['2018-2022', '2018–2022'], ['2023–2025', '2023–2025'], ['2013', '2013'],
    ['2016–2019</br>2021', '2016–2019, 2021'], ['Nov 2023 -', 'Nov 2023–'], ['-', ''], ['', ''], [`2020${marker}`, '2020'],
  ])('years %j', (raw, out) => expect(m.eval(`M._years(${toLua(raw)})`)).toBe(out));

  it.each([
    ['<span class="status-templates active-template">ACTIVE</span>[[Category:Active Groups]]', 'Active'],
    ['<span class="status-templates inactive-template">INACTIVE</span>[[Category:Inactive Groups]]', 'Inactive'],
    ['<span style="color:#000">DISBANDED</span>[[Category:Disbanded Groups]]}}', 'Disbanded'],
    ['Hiatus', 'Hiatus'], ['On a break', ''], ['', ''],
  ])('status %j', (raw, out) => expect(m.eval(`M._status(${toLua(raw)})`)).toBe(out));

  it.each([
    ['VOISING', 'VOISING', 'VOISING'], [':Category:Avex Group|Avex Group', 'Avex Group', 'Category:Avex Group'],
    ['[https://x.com/a Some Office]', 'Some Office', ''], ['', '', ''],
  ])('agency %j', (raw, name, page) => expect(m.json(`{ M._agency(${toLua(raw)}) }`)).toEqual([name, page]));

  it.each([['absorb.png', 'absorb.png'], ['SeasonsBanner.png|thumb', 'SeasonsBanner.png'], ['File:A b.png|thumb]]', 'A b.png'], ['', '']])(
    'file %j', (raw, out) => expect(m.eval(`M._file(${toLua(raw)})`)).toBe(out));

  it('leaves out what is empty', () => expect(m.json(`M._groupRow({ Type = 'group', Image = '', Years = '2020' }, 'A')`)).toEqual(
    { name: 'A', type: 'group', years: '2020' }));
});

describe('Module:GroupGallery cards', () => {
  const card = (group: object, members: object[] = []) => m.eval(`M._card(${toLua({ page_name: 'A', name: 'A', ...group })}, ${toLua(members)})`);
  const people = (n: number, extra: object = {}) => Array.from({ length: n }, (_, i) => ({ member: `P${i + 1}`, status: 'active', ...extra }));

  it('a group with everything', () => {
    const html = card({ kanji: 'えー', image: 'a.png', status: 'Active', years: '2020–', agency: 'VOISING', agency_page: 'VOISING' },
      [{ member: 'Ue', image: 'ue.png', color: '#ff0000', status: 'active' }]);
    expect(html).toContain('data-status="Active"');
    expect(html).toContain('data-search="a えー voising ue"');
    expect(html).toContain('[[File:a.png|480x270px|link=A|alt=A|class=ugg-front]]');
    expect(html).toContain('2020– · [[VOISING]]');
    expect(html).toContain('style="border-color:#ff0000;background-color:#ff0000"');
    expect(html).toContain('[[File:ue.png|92px|link=|alt=]]');
    expect(html).toContain('<span class="ugg-name">[[Ue]]</span>');
  });
  it('a group on a category page is a link, not a category', () => {
    const html = card({ page_name: 'Category:Kihenzu', name: 'Kihenzu', image: 'k.png' });
    expect(html).toContain('[[:Category:Kihenzu|Kihenzu]]');
    expect(html).toContain('link=:Category:Kihenzu|');
    expect(html).not.toContain('[[Category:');
  });
  it('an almost empty group', () => {
    const html = card({});
    expect(html).toContain('No picture yet');
    for (const gone of ['ugg-status', 'ugg-kanji', 'ugg-meta', 'ugg-members']) expect(html).not.toContain(gone);
  });
  it('at most 8 members, and all of them can be found', () => {
    const html = card({}, people(33));
    expect(html.match(/ugg-face/g)).toHaveLength(8);
    expect(html).toContain('[[A|+25<span class="ugg-word"> more</span>]]');
    expect(html).toContain('p33');
    expect(card({}, people(8))).not.toContain('ugg-more');
  });
  it('terminated members are left out, former ones are paler', () => {
    const html = card({}, [...people(1, { status: 'terminated' }), { member: 'Q', status: 'graduated' }]);
    expect(html).not.toContain('P1');
    expect(html).not.toContain('p1');
    expect(html).toContain('ugg-former');
  });
  it('quotes and signs stay inside the attribute', () => expect(card({ name: 'A "B" & <C>' })).toContain('data-search="a &quot;b&quot; &amp; &lt;c&gt;'));
  it('no odd colors', () => expect(card({}, [{ member: 'Q', color: 'red;position:fixed' }])).not.toContain('style='));
  it('the Japanese name only once', () => expect(card({ name: '成人 (Seijin)', kanji: '成人' })).not.toContain('ugg-kanji'));
});

describe('Module:GroupGallery list', () => {
  const listed = (rows: object[], list: string) => m.json(`M._listed(${toLua(rows)}, ${toLua(list)}, function(page) if page ~= 'Gone' then return { page_name = page, bare = true } end end)`);
  it('the category decides: rows for those who have one, the text for the others', () =>
    expect(listed([{ page_name: 'Sandbox/A', name: 'x' }, { page_name: 'B', name: 'B' }], 'B¤ Chef &amp; Harmiti ¤Gone¤')).toEqual(
      [{ page_name: 'B', name: 'B' }, { page_name: 'Chef & Harmiti', bare: true }]));
  it('finds the row of a category page', () => expect(listed([{ page_name: 'Category:X', name: 'X' }], ':Category:X¤')).toEqual([{ page_name: 'Category:X', name: 'X' }]));
  it('reads the old infobox', () => expect(m.json(`M._fromText('C', 'C', ${toLua('{{Singer\n|Image = c.png\n|image = c.png\n|status = Inactive\n|years = 2014-2015\n}}')})`)).toEqual(
    { page_name: 'C', name: 'C', image: 'c.png', status: 'Inactive', years: '2014–2015' }));
  it('reads the first picture of a gallery', () => expect(m.json(`M._fromText('Category:BURST', 'BURST', ${toLua('<gallery type="slider">\nFile:BURST 2023.png\nFile:b.png\n</gallery>')})`)).toEqual(
    { page_name: 'Category:BURST', name: 'BURST', image: 'BURST 2023.png' }));
  it('nothing to read', () => expect(m.json(`M._fromText('H', 'H', 'Only text')`)).toEqual({ page_name: 'H', name: 'H' }));
});

describe('Module:GroupGallery gallery', () => {
  const cards = (groups: object[], members: object[] = []) => m.json(`M._cards(${toLua(groups)}, ${toLua(members)})`) as string[];
  const group = (page_name: string, name = page_name) => ({ page_name, name });
  it('A to Z, whatever the case and namespace', () => {
    const names = cards([group('b'), group('Category:Kihenzu', 'Kihenzu'), group('A'), group('Z'), group('KnightX')]).map((c) => c.match(/data-search="(\S+)/)![1]);
    expect(names).toEqual(['a', 'b', 'kihenzu', 'knightx', 'z']);
  });
  it('LAN and LaN keep their own members', () => {
    const [a, b] = cards([group('LAN'), group('LaN')], [{ page_name: 'LAN', member: 'One' }, { page_name: 'LaN', member: 'Two' }]);
    expect([a.includes('One'), a.includes('Two'), b.includes('One'), b.includes('Two')]).toEqual([true, false, false, true]);
  });
  it('one card per page', () => expect(cards([group('A', 'First'), group('A', 'Second')])).toHaveLength(1));
});
