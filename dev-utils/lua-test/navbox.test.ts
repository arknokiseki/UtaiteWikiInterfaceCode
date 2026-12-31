import { loadLuaModule, toLua } from './lua-harness.ts';

describe('Module:Navbox', () => {
  const m = loadLuaModule('wiki/modules/Navbox.lua', 'M', { modules: { 'Module:Box': 'wiki/modules/Box.lua' } });
  const box = (args: Record<string, string>, here = 'Somewhere') => m.eval(`M._render(${toLua(args)}, ${JSON.stringify(here)})`);
  const bar = (args: Record<string, string>) => m.eval(`M._bar(${toLua(args)})`);
  const items = (html: string) => [...html.matchAll(/<li.*?<\/li>/g)].map((x) => x[0]);
  const text = (html: string) => html.replace(/<[^>]+>/g, '');
  const steps = (html: string) => [...html.matchAll(/unav__step--(prev|next)">(.*?)(?=<span class="unav__step |<span class="unav__up|<\/div>)/g)].map((x) => text(x[2]));

  it('shows nothing without a list', () => {
    expect(box({ title: 'A' })).toBe('');
    expect(box({ title: 'A', list1: '  ' })).toBe('');
    expect(box({ list: '[[A]]', listx: '[[A]]' })).toBe('');
  });
  it('is a card that can be closed', () => {
    const html = box({ title: 'A', list1: '* [[B]]' });
    expect(html).toContain('<div class="unav mw-collapsible noprint navigation-not-searchable" role="navigation" aria-label="A">');
    expect(html).toMatch(/<\/div><div class="mw-collapsible-toggle unav__toggle" role="button"/);
    expect(html).toContain('<div class="mw-collapsible-content unav__body">');
    expect(html).toContain('fa-layer-group');
  });
  it('closes every tag', () => {
    const html = box({ title: '[[A]]', name: 'N', tag: 't', above: 'x', below: '* y', pager: '1', view: 'faces', group1: 'G', note1: 'n', image1: 'I.png', list1: '* A.png; [[B]]; s; #fff\n* [[C]]' }, 'B')
      + box({ style: 'compact', title: 'A', name: 'N', list1: '[[B]]' }) + bar({ prev: '[[A]]', up: '[[B]]', next: '[[C]]' });
    for (const tag of ['div', 'span', 'ul', 'li', 'i']) {
      expect([html.match(new RegExp(`<${tag}[ >]`, 'g'))!.length, tag]).toEqual([html.match(new RegExp(`</${tag}>`, 'g'))!.length, tag]);
    }
  });
  it.each([
    ['header', 'unav unav--header mw-collapsible noprint navigation-not-searchable'], ['compact', 'unav unav--compact noprint navigation-not-searchable'], ['nonsense', 'unav mw-collapsible noprint navigation-not-searchable'], [' Header ', 'unav unav--header mw-collapsible noprint navigation-not-searchable'],
  ])('style=%s', (style, cls) => expect(box({ style, list1: '[[A]]' })).toContain(`class="${cls}"`));
  it('starts closed with state=collapsed', () => expect(box({ state: 'collapsed', list1: '[[A]]' })).toContain('mw-collapsible mw-collapsed'));
  it('puts groups side by side with layout=columns, but not in one line', () => {
    expect(box({ layout: 'columns', list1: '[[A]]' })).toContain('unav--columns');
    expect(box({ layout: 'columns', style: 'compact', list1: '[[A]]' })).not.toContain('unav--columns');
  });
  it('shows the lists in order, also with gaps and more than nine', () => {
    expect(items(box({ list10: '[[C]]', list2: '[[A]]', list9: '[[B]]' })).map(text)).toEqual(['[[A]]', '[[B]]', '[[C]]']);
  });

  describe('entries', () => {
    const one = (line: string, view = 'faces') => items(box({ view, list1: `* ${line}\n* [[Z]]` }))[0];
    it('reads picture, link, small text and color', () => {
      expect(one('Stpri Riinu.png; [[Rinu]]; since 2016; #d52426')).toBe('<li class="unav__item" style="--unav-ring:#d52426"><span class="unav__pic"><span class="unav__face">[[File:Stpri Riinu.png|160px|link=|alt=]]</span></span>'
        + '<span class="unav__name">[[Rinu]]</span><span class="unav__note">since 2016</span></li>');
    });
    it.each([
      ['[[Rinu]]', '[[Rinu]]'], ['[[Rinu]]; 2016', '[[Rinu]]2016'], ['[[Rinu]]; #fff', '[[Rinu]]'], ['A b (1).webp;[[Rinu]]', '[[File:A b (1).webp|160px|link=|alt=]][[Rinu]]'],
      ['File:A.jpg; [[Rinu]]', '[[File:A.jpg|160px|link=|alt=]][[Rinu]]'], ['[[A]] &amp; [[B]]', '[[A]] &amp; [[B]]'], ['[[A|Q&amp;A]]', '[[A|Q&amp;A]]'],
      ['[[A|x; y]]; note', '[[A|x; y]]note'], ['no link; here', 'no link; here'],
    ])('%s', (line, shown) => expect(text(one(line))).toBe(shown));
    it('frames a face', () => {
      const face = '<span class="unav__face" style="transform:scale(2.5) translate(7%,32%)">[[File:A.png|160px|link=|alt=]]</span>';
      expect(one('A.png; [[A]]; #fff; face 2.5 43 18')).toContain(face);
      expect(one('A.png; [[A]]; face 2.5 43 18')).toContain(face);
      expect(text(one('[[A]]; face 2.5 43 18; since 2016; #fff'))).toBe('[[A]]since 2016');
      expect(one('A.png; [[A]]; #fff; face 2.5 43 18', 'covers')).not.toContain('unav__face');
      expect(text(one('[[A]]; face of the group'))).toBe('[[A]]face of the group');
    });
    it('leaves markup with a semicolon alone', () => {
      const badge = '[[Template:Active|<span style="color:green; font-weight:bold">ACTIVE</span>]]';
      expect(one(badge, 'plain')).toContain(`<span class="unav__name">${badge}</span>`);
    });
    it('takes only colors for a style', () => {
      expect(one('[[A]]; #12"onclick')).not.toContain('--unav-ring');
      expect(box({ color: 'red;background:url(x)', list1: '[[A]]' })).not.toContain('style=');
      expect(box({ color: '#e5337a', color1: 'teal', list1: '[[A]]' })).toMatch(/aria-label="Related pages" style="--unav-tone:#e5337a">.*unav__row unav__row--wide" style="--unav-tone:teal"/);
    });
    it('reads several on one line', () => {
      expect(items(box({ list1: '[[A]] ・ [[B]] · [[C]] • [[D|d·d]]' })).map(text)).toEqual(['[[A]]', '[[B]]', '[[C]]', '[[D|d·d]]']);
    });
    it('uses the view of the group before the one of the box', () => {
      const html = box({ view: 'covers', view2: 'plain', list1: '[[A]]', list2: '[[B]]', view3: 'odd', list3: '[[C]]' });
      expect([...html.matchAll(/unav__list--(\w+)/g)].map((x) => x[1])).toEqual(['covers', 'plain', 'chips']);
    });
    it('keeps a label that is the name of the subpage', () => {
      expect(one('[[Utaodo Collection/2022/Spring|Spring]]')).toContain('[[Utaodo Collection/2022/Spring|Spring&#8288;]]');
      expect(one('[[A/b|c]]')).toContain('[[A/b|c]]');
    });
  });

  describe('the page the reader is on', () => {
    const here = (link: string, page: string) => box({ list1: `* ${link}\n* [[Z]]` }, page).includes('unav__item--here');
    it.each([
      ['[[Rinu]]', 'Rinu', true], ['[[rinu]]', 'Rinu', true], ['[[Vau_x|V]]', 'Vau x', true], ['[[:Category:A]]', 'Category:A', true], ['[[Rinu#Songs]]', 'Rinu', false],
      ['[[SIXFONIA]]', 'SIXFONIA/Songs', true], ['[[Rin]]', 'Rinu', false], ['[[A.B]]', 'AxB', false], ['no link', 'Rinu', false], ['[[#top]]', 'Rinu', false],
    ])('%s on %s: %s', (link, page, expected) => expect(here(link, page)).toBe(expected));
    it('marks only the closest page', () => {
      const on = (page: string) => items(box({ list1: '* [[S|Profile]]\n* [[S/Songs|Songs]]\n* [[S/Songs/A|A]]' }, page)).filter((x) => x.includes('--here')).map(text).join();
      expect([on('S'), on('S/Songs'), on('S/Songs/A'), on('S/Songs/B'), on('S/Media'), on('Sx')]).toEqual(['[[S|Profile]]', '[[S/Songs|Songs&#8288;]]', '[[S/Songs/A|A&#8288;]]', '[[S/Songs|Songs&#8288;]]', '[[S|Profile]]', '']);
    });
    it('marks the name of a group', () => expect(box({ group1: '[[KnightX]]', list1: '[[A]]' }, 'KnightX')).toContain('unav__label--here'));
  });

  describe('previous and next', () => {
    const seasons = { pager: '1', group1: '2022', list1: '* [[U/22/S|Spring]]\n* [[U/22/A|Autumn]]', group2: '[[U/23|2023]]', list2: '* [[U/23/S|Spring]]' };
    it('come from the lists, across groups', () => {
      expect(steps(box(seasons, 'U/22/A'))).toEqual(['Previous[[:U/22/S|2022 Spring]]', 'Next[[:U/23/S|2023 Spring]]']);
    });
    it('leave out the group when the name says enough', () => {
      expect(steps(box({ pager: '1', group1: 'G', list1: '* A.png; [[X/A|A]]; 2015\n* [[B]]\n* [[C]]' }, 'B'))).toEqual(['Previous[[File:A.png|64px|link=|alt=]][[:X/A|A&#8288;]]', 'Next[[:C|C]]'].map((s) => s.replace(/^Previous(\[\[File.*?\]\])/, '$1Previous')));
    });
    it('are empty at the ends', () => {
      expect(steps(box(seasons, 'U/22/S'))).toEqual(['', 'Next[[:U/22/A|Autumn&#8288;]]'.replace('Autumn&#8288;', 'Autumn')]);
      expect(steps(box(seasons, 'U/23/S'))[1]).toBe('');
    });
    it.each([['not in the lists', 'Elsewhere', '1'], ['on a subpage', 'U/22/S/x', '1'], ['switched off', 'U/22/A', 'no']])('are not shown: %s', (_, page, pager) => {
      expect(box({ ...seasons, pager }, page)).not.toContain('unav__pager');
    });
  });

  it('counts its entries in a tag', () => {
    const tag = (t: string) => box({ tag: t, list1: '* [[A]]\n* [[B]]', list2: '[[C]]' }).match(/unav__tag">(.*?)</)![1];
    expect([tag('# songs'), tag('5 groups'), tag('#1 fans')]).toEqual(['3 songs', '5 groups', '#1 fans']);
  });
  it('opens its template with the pencil', () => {
    expect(box({ name: 'STPR', list1: '[[A]]' })).toContain('title=Template:STPR&action=edit ');
    expect(box({ name: 'Template:STPR', list1: '[[A]]' })).toContain('title=Template:STPR&action=edit ');
    expect(box({ list1: '[[A]]' })).not.toContain('unav__edit');
  });
  it('names itself for screen readers without markup', () => {
    expect(box({ title: "[[A/b|The ''X'']] <b>of</b> [[Y]]", list1: '[[A]]' })).toMatch(/aria-label="The .*X.* of Y"/);
  });
  it('starts a list in the text on a new line', () => expect(box({ below: '* a\n* b', list1: '[[A]]' })).toContain('<div class="unav__text">\n* a\n* b\n</div>'));

  describe('navbar', () => {
    it('shows what there is', () => {
      expect(bar({})).toBe('');
      expect(bar({ 1: 'navbar/doc', mini: '1' })).toBe('');
      expect(text(bar({ prev: '[[A]]', up: '[[T/B|B]]', note: 'n', next: 'C.png; [[C|c]]' }))).toBe('Previous[[:A|A]][[T/B|B&#8288;]]nNext[[:C|c]][[File:C.png|64px|link=|alt=]]');
      expect(steps(bar({ next: '[[C]]' }))).toEqual(['', 'Next[[:C|C]]']);
    });
  });
});
