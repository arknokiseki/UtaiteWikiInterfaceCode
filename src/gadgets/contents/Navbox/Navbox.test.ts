const g = globalThis as any;

describe('Navbox', () => {
  let run: (x: any) => void;
  const expanded: (() => void)[] = [];
  const show = (html: string) => {
    document.body.innerHTML = `<div class="mw-parser-output">${html}</div>`;
    run({ find: (s: string) => ({ get: () => Array.from(document.querySelectorAll(s)) }) });
  };
  const order = () => Array.from(document.querySelector('.mw-parser-output')!.children).map((el) => el.id || el.className);
  const section = (n: number, html: string) => `<section id="s${n}" class="mf-section-${n} collapsible-block">${html}</section>`;
  const box = (id: string, inner = '') => `<div id="${id}" class="unav noprint">${inner}</div>`;

  beforeEach(() => {
    expanded.length = 0;
    g.mediaWiki = { hook: () => ({ add: (f: any) => { run = f; } }) };
    g.$ = () => ({ on: (_: string, f: () => void) => expanded.push(f) });
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./Navbox.ts');
    });
  });

  test('moves the boxes at the end below the last section, in order', () => {
    show(section(0, 'lead') + section(1, `<p>text</p>${box('a')}<style>x{}</style><p><br></p>${box('b')}<link>`));
    expect(order()).toEqual(['s0', 's1', 'a', 'b']);
    expect(document.querySelector('#s1 p')!.textContent).toBe('text');
  });
  test('leaves a box that is followed by something', () => {
    show(section(0, '') + section(1, `${box('a')}<p>text</p>${box('b')}`));
    expect(order()).toEqual(['s0', 's1', 'b']);
    show(section(0, '') + section(1, `${box('a')}<p><img></p>`));
    expect(order()).toEqual(['s0', 's1']);
  });
  test('leaves boxes in other sections, in a lead alone and on desktop', () => {
    show(section(0, box('a')) + section(1, box('b')) + section(2, 'x'));
    expect(order()).toEqual(['s0', 's1', 's2']);
    show(section(0, box('a')));
    expect(order()).toEqual(['s0']);
    show(`<p id="p">text</p>${box('a')}`);
    expect(order()).toEqual(['p', 'a']);
  });
  test('running twice changes nothing more', () => {
    show(section(0, '') + section(1, `x${box('a')}`));
    run({ find: (s: string) => ({ get: () => Array.from(document.querySelectorAll(s)) }) });
    expect(order()).toEqual(['s0', 's1', 'a']);
  });
  test('scrolls the covers to this page, also after opening', () => {
    show(box('a', '<ul class="unav__list--covers"><li></li><li class="unav__item--here"></li></ul>'));
    const list = document.querySelector<HTMLElement>('ul')!;
    expect(list.scrollLeft).toBe(0);
    Object.defineProperties(list, { scrollWidth: { value: 1000 }, clientWidth: { value: 300 } });
    list.getBoundingClientRect = () => ({ left: 10, width: 300 }) as DOMRect;
    list.querySelector<HTMLElement>('.unav__item--here')!.getBoundingClientRect = () => ({ left: 610, width: 100 }) as DOMRect;
    expanded[0]();
    expect(list.scrollLeft).toBe(500);
  });
});
