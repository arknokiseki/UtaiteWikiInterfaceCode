/* eslint-disable @typescript-eslint/no-require-imports */
// Makes this file a module. Without it, `g` and `wait` clash with those of other test files.
export {};
const g = globalThis as any;
const wait = () => new Promise((r) => setTimeout(r, 10));

const PRIMARY = 'MediaWiki:PreloadTemplates/primary';
const SECONDARY = 'MediaWiki:PreloadTemplates/secondary';
let pages: Record<string, string | number | Error>;
let asked: URLSearchParams[];
let inserted: string[];
let notes: string[];
let stored: Record<string, any>;
let expiry: number | undefined;

beforeEach(() => {
  pages = {
    [PRIMARY]: 'Articles:\n* Empty|Empty page\n* Coming Soon',
    [SECONDARY]: '* Yt|YT link',
    'Template:Empty/preload': '<includeonly>{{empty}}</includeonly><noinclude>docs</noinclude>',
  };
  asked = [];
  inserted = [];
  notes = [];
  stored = {};
  expiry = undefined;
  document.body.innerHTML = '<form><textarea id="wpTextbox1"></textarea><div id="wpSummaryLabel"></div></form>';
  delete g.PreloadTemplatesInitialized;
  delete g.PreloadTemplates;
  g.fetch = async (url: string) => {
    const query = new URLSearchParams(url.split('?')[1]);
    asked.push(query);
    const page = pages[query.get('title')!];
    if (page instanceof Error) throw page;
    const status = page === undefined ? 404 : typeof page === 'number' ? page : 200;
    return { status, ok: status === 200, text: async () => page };
  };
  g.$ = (x: any) => (typeof x === 'function' ? x() : {
    textSelection: (command: string, value: any) => {
      if (command === 'replaceSelection') inserted.push(value);
      return command === 'getCaretPosition' ? [0, 7] : undefined;
    },
  });
  g.mw = {
    config: { get: (k: string) => ({ wgAction: 'edit', wgFormattedNamespaces: { 10: 'Template' } } as any)[k] },
    util: { wikiScript: () => '/w/index.php', getUrl: (t: string) => '/wiki/' + t },
    storage: {
      getObject: (k: string) => stored[k] ?? null,
      setObject: (k: string, v: any, seconds: number) => { stored[k] = v; expiry = seconds; },
    },
    notify: (text: string) => { notes.push(text); },
  };
});

const load = async () => {
  jest.isolateModules(() => { require('../../src/gadgets/core/preloadtemplate/preloadTemplate.ts'); });
  await wait();
};
const lists = () => [...document.querySelectorAll('select')];
const choose = async (name: string) => {
  lists()[0].value = name;
  lists()[0].dispatchEvent(new Event('change'));
  await wait();
};

it('shows both lists once, also when the gadget runs again', async () => {
  await load();
  await load();
  expect(lists().map((s) => s.id)).toEqual(['pt-list', 'pt-list-secondary']);
  expect([...lists()[0].options].map((o) => [o.textContent, o.value, o.disabled])).toEqual([
    ['(insert boilerplate)', '', true], ['Articles:', '', true], ['Empty page', 'Empty', false], ['Coming Soon', 'Coming Soon', false],
  ]);
  expect(lists().map((s) => s.getAttribute('aria-label'))).toEqual(['insert boilerplate', 'insert template']);
});

it('inserts the text of the preload page and goes back to the placeholder', async () => {
  await load();
  await choose('Empty');
  expect(inserted).toEqual(['{{empty}}']);
  expect(lists()[0].selectedIndex).toBe(0);
  expect(notes).toEqual([]);
});

it('inserts a long text in parts that keep Ctrl+Z working', async () => {
  const text = Array.from({ length: 250 }, (_, i) => `line ${i}`).join('\n');
  pages['Template:Empty/preload'] = text;
  await load();
  await choose('Empty');
  expect(inserted.join('')).toBe(text);
  expect(inserted).toHaveLength(3);
  // MediaWiki's own limit, see execInsertText in jquery.textSelection
  inserted.forEach((part) => expect(part.split('\n').length).toBeLessThanOrEqual(100));
});

it.each([
  [undefined, /does not exist/],
  ['<noinclude>docs</noinclude>', /no text to insert/],
  [503, /Check your connection/],
  [new Error('offline'), /Check your connection/],
])('says what went wrong when the page gives %s', async (page, message) => {
  if (page === undefined) delete pages['Template:Empty/preload'];
  else pages['Template:Empty/preload'] = page;
  await load();
  await choose('Empty');
  expect(inserted).toEqual([]);
  expect(notes).toEqual([expect.stringMatching(message)]);
});

it('keeps the lists for a while and follows the cache settings', async () => {
  g.PreloadTemplates = { storageCacheAge: 60000, serverCacheAge: 5 };
  await load();
  expect(expiry).toBe(60);
  expect(asked.map((q) => q.get('maxage'))).toEqual(['5', '5']);
  document.getElementById('preload-templates')!.remove();
  delete g.PreloadTemplatesInitialized;
  await load();
  expect(asked).toHaveLength(2);
  expect(lists()).toHaveLength(2);
});

it('still shows the first list when the second fails, and does not keep that', async () => {
  pages[SECONDARY] = 503;
  await load();
  expect(lists().map((s) => s.id)).toEqual(['pt-list']);
  expect(stored).toEqual({});
});

it('says so once when the lists cannot be loaded', async () => {
  pages[PRIMARY] = 503;
  await load();
  expect(lists()).toEqual([]);
  expect(document.getElementById('preload-templates')!.textContent!.match(/Could not load/g)).toHaveLength(1);
});

it('does nothing outside the edit form', async () => {
  document.getElementById('wpSummaryLabel')!.remove();
  await load();
  expect(asked).toEqual([]);
});
