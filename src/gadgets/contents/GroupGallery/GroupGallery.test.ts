const g = globalThis as any;

const card = (status: string, search: string) => `<div class="ugg-card" data-status="${status}" data-search="${search}"></div>`;

describe('GroupGallery', () => {
  let stored: Record<string, string>;
  let show: () => void;
  const root = () => document.querySelector<HTMLElement>('.ugg')!;
  const shown = () => Array.from(document.querySelectorAll<HTMLElement>('.ugg-card')).filter((c) => !c.hidden).map((c) => c.dataset.search!.split(' ')[0]);
  const press = (text: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent!.startsWith(text))!.click();
  const type = (text: string) => { const i = document.querySelector('input')!; i.value = text; i.dispatchEvent(new Event('input')); };
  const summary = () => document.querySelector('.group-gallery-summary')!.textContent;

  beforeEach(() => {
    stored = {};
    let run: (x: any) => void;
    g.mediaWiki = {
      hook: () => ({ add: (f: any) => { run = f; } }),
      storage: { get: (k: string) => stored[k] ?? null, set: (k: string, v: string) => { stored[k] = v; } },
    };
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./GroupGallery.ts');
    });
    show = () => run({ find: (s: string) => ({ each: (f: any) => document.querySelectorAll(s).forEach((el, i) => f(i, el)) }) });
    document.body.innerHTML = `<div class="ugg js-group-gallery"><div class="ugg-bar"></div><div class="ugg-grid">
      ${card('Active', 'dice いれいす voising hotoke if')}${card('Active', 'knightx ナイト stpr inc. teruto')}
      ${card('Disbanded', 'absorb halyosy that')}${card('', 'odd')}</div></div>`;
    show();
  });

  test('shows every group first, and only the statuses there are', () => {
    expect(shown()).toHaveLength(4);
    expect(summary()).toBe('4 groups');
    expect(Array.from(document.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['All 4', 'Active 2', 'Disbanded 1', 'Faces', 'Names']);
  });
  test('finds groups by member, agency and Japanese name, in any order and width', () => {
    type('HOTOKE'); expect(shown()).toEqual(['dice']);
    type('  if voising '); expect(shown()).toEqual(['dice']);
    type('ﾅｲﾄ'); expect(shown()).toEqual(['knightx']);
    type('ＡＢＳＯＲＢ'); expect(shown()).toEqual(['absorb']);
    expect(summary()).toBe('1 group');
    type(''); expect(shown()).toHaveLength(4);
  });
  test('search and filter work together', () => {
    press('Disbanded'); expect(shown()).toEqual(['absorb']);
    type('dice'); expect(shown()).toEqual([]);
    expect(summary()).toBe('No disbanded group matches.');
    press('All'); expect(shown()).toEqual(['dice']);
  });
  test('faces first; names are remembered', () => {
    expect(root().classList.contains('ugg-names')).toBe(false);
    press('Names');
    expect(root().classList.contains('ugg-names')).toBe(true);
    expect(Object.values(stored)).toEqual(['names']);
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(2);
  });
  test('calls duets duets', () => {
    root().removeAttribute('data-ready');
    root().dataset.word = 'duet';
    document.querySelector('.group-gallery-summary')!.remove();
    show();
    expect(summary()).toBe('4 duets');
    expect(document.querySelector('input')!.placeholder).toBe('Find a duet, member or agency');
  });
  test('sets up a gallery once', () => { show(); expect(document.querySelectorAll('input')).toHaveLength(1); });
});

export {};
