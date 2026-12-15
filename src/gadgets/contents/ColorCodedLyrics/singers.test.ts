import { readGroups, singersOf, groupOf, singerless } from './singers.js';

const chip = (key: string, name: string, aliases = '', icon = `${key}.png`) =>
  `<span class="ccl-member" data-member="${key}" data-aliases="${aliases}" data-name="${name}"><img src="${icon}"></span>`;

const dataBlock = `<div class="ccl-data ccl-sxfn" data-part="sxfn" style="display:none">${
  chip('lan', 'LAN') + chip('kosame', 'Ameno Kosame') + chip('natsu', 'Hima72', 'hima72')
}</div>`;

function page(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
}

describe('readGroups', () => {
  test('reads members in group order from the hidden data block', () => {
    const group = readGroups(page(dataBlock)).get('sxfn')!;
    expect(group.members.map(m => m.key)).toEqual(['lan', 'kosame', 'natsu']);
    expect(group.members[2].aliases).toEqual(['hima72']);
    expect(group.members[1].name).toBe('Ameno Kosame');
  });

  test('takes the chip from the legend (its icon overrides) but keeps the group order', () => {
    const legend = `<div class="ccl-legend ccl-sxfn" data-part="sxfn">${
      chip('natsu', 'Hima72', 'hima72', 'meguri-natsu.png') + chip('lan', 'LAN', '', 'meguri-lan.png')
    }</div>`;
    const group = readGroups(page(legend + dataBlock)).get('sxfn')!;
    expect(group.members.map(m => m.key)).toEqual(['lan', 'kosame', 'natsu']);
    expect(group.members.map(m => m.chip.querySelector('img')!.getAttribute('src')))
      .toEqual(['meguri-lan.png', 'kosame.png', 'meguri-natsu.png']);
  });

  test('works from a legend alone', () => {
    const legend = `<div class="ccl-legend" data-part="sxfn">${chip('lan', 'LAN')}</div>`;
    expect(readGroups(page(legend)).get('sxfn')!.members.map(m => m.key)).toEqual(['lan']);
  });

  test('keeps groups apart', () => {
    const other = `<div class="ccl-data" data-part="xyz">${chip('a', 'A')}</div>`;
    const groups = readGroups(page(dataBlock + other));
    expect([...groups.keys()]).toEqual(['sxfn', 'xyz']);
  });

  test('tooltip names are off unless the data block asks for them', () => {
    expect(readGroups(page(dataBlock)).get('sxfn')!.names).toBe(false);
    const withNames = dataBlock.replace('data-part="sxfn"', 'data-part="sxfn" data-tooltip-names="yes"');
    expect(readGroups(page(withNames)).get('sxfn')!.names).toBe(true);
  });

  test('no data on the page: no groups', () => {
    expect(readGroups(page('<div class="sxfn lan">x</div>')).size).toBe(0);
  });
});

describe('singersOf', () => {
  const group = readGroups(page(dataBlock)).get('sxfn')!;
  const part = (cls: string) => page(`<div class="${cls}">x</div>`).firstElementChild!;

  test('a solo part', () => {
    const s = singersOf(part('sxfn kosame'), group);
    expect(s.members.map(m => m.key)).toEqual(['kosame']);
    expect(s.everyone).toBe(false);
  });

  test('several singers come out in group order, whatever the class order', () => {
    expect(singersOf(part('sxfn natsu lan'), group).members.map(m => m.key)).toEqual(['lan', 'natsu']);
  });

  test('an alias counts as its member', () => {
    expect(singersOf(part('sxfn hima72'), group).members.map(m => m.key)).toEqual(['natsu']);
  });

  test('no member class means everyone', () => {
    const s = singersOf(part('sxfn'), group);
    expect(s.everyone).toBe(true);
    expect(s.members).toHaveLength(3);
  });

  test('every member named is everyone too', () => {
    expect(singersOf(part('sxfn lan kosame natsu'), group).everyone).toBe(true);
  });

  test('groupOf finds the group by part class', () => {
    const groups = readGroups(page(dataBlock));
    expect(groupOf(part('sxfn lan'), groups)?.part).toBe('sxfn');
    expect(groupOf(part('lan'), groups)).toBeUndefined();
  });

  test('a part marked none has no singers', () => {
    expect(singerless(part('sxfn none'))).toBe(true);
    expect(singerless(part('sxfn none ccl-stanza'))).toBe(true);
    expect(singerless(part('sxfn'))).toBe(false);
    expect(singerless(part('sxfn lan'))).toBe(false);
  });
});
