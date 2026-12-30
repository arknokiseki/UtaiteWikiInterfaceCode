/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;
const fired: unknown[] = [];
let onContent: (content: unknown) => void;

beforeAll(() => {
  g.mediaWiki = {
    hook: (name: string) => ({
      add: (fn: typeof onContent) => { if (name === 'wikipage.content') onContent = fn; },
      fire: (arg: unknown) => { if (name === 'datatables.init') fired.push(arg); },
    }),
  };
  g.jQuery = (x: unknown) => x;
  require('../../src/gadgets/contents/SonglistCRUD/SonglistViewSwitch.ts');
});

const S = () => g.SonglistViewSwitch;

function page(): { block: HTMLElement; heading: HTMLElement } {
  document.body.innerHTML = `
    <section class="citizen-section">
      <div class="mw-heading citizen-section-heading"><h2>Songs</h2>
        <button class="citizen-section-toggle"></button></div>
      <div class="citizen-section-body">
        <div class="songlist-views">
          <div class="songlist-view-list"></div>
          <div class="songlist-view-table"><table class="songlist-dt dt-songlist-X"></table></div>
        </div>
      </div>
    </section>`;
  return {
    block: document.querySelector('.songlist-views') as HTMLElement,
    heading: document.querySelector('.citizen-section-heading') as HTMLElement,
  };
}

beforeEach(() => { localStorage.clear(); fired.length = 0; });

describe('SonglistViewSwitch preference', () => {
  it('defaults to list', () => {
    expect(S().readView()).toBe('list');
  });
  it('reads a stored table', () => {
    localStorage.setItem('songlist-view', 'table');
    expect(S().readView()).toBe('table');
  });
  it('ignores an invalid value', () => {
    localStorage.setItem('songlist-view', 'grid');
    expect(S().readView()).toBe('list');
  });
});

describe('SonglistViewSwitch init', () => {
  it('puts the switcher in the section heading, before the toggle', () => {
    const { block, heading } = page();
    S().init(block);
    const sw = heading.querySelector('.slviews-switch');
    expect(sw).not.toBeNull();
    expect(sw!.nextElementSibling!.classList.contains('citizen-section-toggle')).toBe(true);
  });

  it('starts on the list and does not set up the table', () => {
    const { block } = page();
    S().init(block);
    expect(block.classList.contains('songlist-views--table')).toBe(false);
    expect(block.querySelector('table')!.classList.contains('datatable')).toBe(false);
    expect(fired).toHaveLength(0);
  });

  it('opens the table on click, sets it up once, and remembers it', () => {
    const { block, heading } = page();
    S().init(block);
    const tableBtn = heading.querySelector('[data-view="table"]') as HTMLElement;
    tableBtn.click();
    tableBtn.click();
    expect(block.classList.contains('songlist-views--table')).toBe(true);
    expect(block.querySelector('table')!.classList.contains('datatable')).toBe(true);
    expect(fired).toHaveLength(1);
    expect(localStorage.getItem('songlist-view')).toBe('table');
    expect(tableBtn.getAttribute('aria-checked')).toBe('true');
  });

  it('starts on the table when that was stored', () => {
    localStorage.setItem('songlist-view', 'table');
    const { block } = page();
    S().init(block);
    expect(block.classList.contains('songlist-views--table')).toBe(true);
  });

  it('does not let the click reach the heading (Citizen collapses on heading clicks)', () => {
    const { block, heading } = page();
    S().init(block);
    let reached = false;
    heading.addEventListener('click', () => { reached = true; });
    (heading.querySelector('[data-view="table"]') as HTMLElement).click();
    expect(reached).toBe(false);
  });

  it('falls back to the top of the block when there is no section heading', () => {
    document.body.innerHTML = '<div class="songlist-views"><div class="songlist-view-list"></div></div>';
    const block = document.querySelector('.songlist-views') as HTMLElement;
    S().init(block);
    expect(block.firstElementChild!.classList.contains('slviews-switch--inline')).toBe(true);
  });

  it('runs only once per block', () => {
    const { block, heading } = page();
    S().init(block);
    S().init(block);
    expect(heading.querySelectorAll('.slviews-switch')).toHaveLength(1);
  });
});

describe('SonglistViewSwitch by screen size', () => {
  const width = window.innerWidth;
  afterEach(() => { window.innerWidth = width; document.body.className = ''; });

  function switcherAt(px: number, bodyClass = '') {
    const { block, heading } = page();
    window.innerWidth = px;
    document.body.className = bodyClass;
    onContent({ find: () => ({ each: (fn: () => void) => fn.call(block) }) });
    return heading.querySelector('.slviews-switch');
  }

  it('draws no switcher on phones', () => {
    expect(switcherAt(767)).toBeNull();
    expect(switcherAt(1200, 'mw-mf')).toBeNull();
  });

  it('draws it on tablets, also once datatables-helper has marked the page mobile', () => {
    expect(switcherAt(768)).not.toBeNull();
    expect(switcherAt(1024, 'is-mobile-device')).not.toBeNull();
  });
});

describe('SonglistViewSwitch Edit option', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  afterEach(() => {
    delete g.mediaWiki.user;
    delete g.mediaWiki.Api;
    delete g.mediaWiki.loader;
    delete g.mediaWiki.config;
    delete g.SonglistEdit;
  });

  function editor(canEdit: boolean) {
    g.mediaWiki.user = { isAnon: () => false };
    g.mediaWiki.config = { get: () => 'Rinu' };
    g.mediaWiki.Api = function () {
      return { get: () => Promise.resolve({ query: { pages: [{ actions: { edit: canEdit } }] } }) };
    };
    g.mediaWiki.loader = { using: () => Promise.resolve() };
  }

  it('adds Edit for someone who can edit songs.json', async () => {
    editor(true);
    const { block, heading } = page();
    S().init(block);
    await flush();
    expect(heading.querySelector('[data-view="edit"]')).not.toBeNull();
  });

  it('leaves Edit out otherwise', async () => {
    editor(false);
    const { block, heading } = page();
    S().init(block);
    await flush();
    expect(heading.querySelector('[data-view="edit"]')).toBeNull();
  });

  it('opens Edit mode without storing it as the preference', async () => {
    editor(true);
    const opened: any[] = [];
    g.SonglistEdit = { open: (_b: any, o: any) => { opened.push(o.jsonPage); return Promise.resolve(); }, requestExit: () => Promise.resolve(true) };
    const { block, heading } = page();
    S().init(block);
    await flush();
    (heading.querySelector('[data-view="edit"]') as HTMLElement).click();
    await flush();
    expect(block.classList.contains('songlist-views--edit')).toBe(true);
    expect(opened).toEqual(['Rinu/Songs/songs.json']);
    expect(localStorage.getItem('songlist-view')).toBeNull();
  });

  it('scrolls with the switcher when Edit mode moves it down the page', async () => {
    editor(true);
    g.SonglistEdit = { open: () => Promise.resolve(), requestExit: () => Promise.resolve(true) };
    const { block, heading } = page();
    S().init(block);
    await flush();
    const sw = heading.querySelector('.slviews-switch') as HTMLElement;
    sw.getBoundingClientRect = () => ({ top: block.classList.contains('songlist-views--edit') ? 900 : 200 }) as DOMRect;
    const scrollBy = jest.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    (heading.querySelector('[data-view="table"]') as HTMLElement).click();
    expect(scrollBy).not.toHaveBeenCalled();
    (heading.querySelector('[data-view="edit"]') as HTMLElement).click();
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 700, behavior: 'instant' });
    (heading.querySelector('[data-view="list"]') as HTMLElement).click();
    await flush();
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -700, behavior: 'instant' });
    scrollBy.mockRestore();
  });

  it('asks before leaving Edit mode and stays when refused', async () => {
    editor(true);
    let answer = false;
    g.SonglistEdit = { open: () => Promise.resolve(), requestExit: () => Promise.resolve(answer) };
    const { block, heading } = page();
    S().init(block);
    await flush();
    (heading.querySelector('[data-view="edit"]') as HTMLElement).click();
    await flush();
    (heading.querySelector('[data-view="list"]') as HTMLElement).click();
    await flush();
    expect(block.classList.contains('songlist-views--edit')).toBe(true);
    answer = true;
    (heading.querySelector('[data-view="list"]') as HTMLElement).click();
    await flush();
    expect(block.classList.contains('songlist-views--edit')).toBe(false);
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistViewSwitch while Edit mode loads', () => {
  it('does not open Edit mode once the reader has picked another view', async () => {
    g.mediaWiki.user = { isAnon: () => false };
    g.mediaWiki.config = { get: () => 'Rinu/Songs' };
    g.mediaWiki.Api = function () { return { get: () => Promise.resolve({ query: { pages: [{ actions: { edit: true } }] } }) }; };
    let loaded: any;
    g.mediaWiki.loader = { using: () => new Promise((r) => { loaded = r; }) };
    delete g.SonglistEdit;
    const { block, heading } = page();
    S().init(block);
    await new Promise((r) => setTimeout(r, 0));
    (heading.querySelector('[data-view="edit"]') as HTMLElement).click();
    (heading.querySelector('[data-view="table"]') as HTMLElement).click();
    const open = jest.fn(() => Promise.resolve());
    g.SonglistEdit = { open, requestExit: () => Promise.resolve(true) };
    loaded();
    await new Promise((r) => setTimeout(r, 0));
    expect(open).not.toHaveBeenCalled();
    expect(block.dataset.view).toBe('table');
  });
});
