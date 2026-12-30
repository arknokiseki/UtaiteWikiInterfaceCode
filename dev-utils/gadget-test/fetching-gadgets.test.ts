/* eslint-disable @typescript-eslint/no-require-imports */
import { $ } from './mini-jquery.js';

const g = globalThis as any;
const wait = () => new Promise((r) => setTimeout(r, 20));

/** mw.Api over an answering function; it rejects like mw.Api, with (code, result). */
function api(answer: (p: any) => any) {
  const asked: any[] = [];
  g.jQuery = g.$ = $;
  g.mediaWiki = g.mw = {
    loader: { using: () => Promise.resolve() },
    util: { getUrl: (t: string) => '/wiki/' + t },
    html: { escape: (s: string) => s.replace(/</g, '&lt;') },
    config: { get: () => 'CustomIcon' },
    notify: jest.fn(),
    Api: function () {
      const run = (p: any) => {
        asked.push(p);
        const a = answer(p);
        if (typeof a !== 'string') return Promise.resolve(a);
        const failed: any = {
          then: (_ok: any, no?: any) => (no ? Promise.resolve().then(() => no(a, {})) : failed),
          catch: (no: any) => failed.then(null, no),
        };
        return failed;
      };
      return { get: run, postWithToken: (_t: string, p: any) => run(p) };
    },
  };
  return asked;
}
const page = (title: string, content: string) => ({ query: { pages: [{ title, revisions: [{ timestamp: 'T1', slots: { main: { content } } }] }], }, curtimestamp: 'T2' });

describe('CustomIconGlobal', () => {
  const css = () => document.getElementById('uw-custom-icon-styles')?.textContent || '';
  async function load(icons: unknown, fail = false) {
    const asked = api((p) => {
      if (p.prop === 'revisions') return page('MediaWiki:CustomIcon.json', JSON.stringify(icons));
      if (fail) return 'http';
      const titles: string[] = p.titles.split('|');
      if (titles.length > 50) return 'toomanyvalues';
      const norm = (t: string) => { const s = t.slice(5).replace(/_/g, ' '); return 'File:' + s[0].toUpperCase() + s.slice(1); };
      return { query: {
        normalized: titles.filter((t) => norm(t) !== t).map((t) => ({ from: t, to: norm(t) })),
        pages: titles.map((t) => ({ title: norm(t), imageinfo: [{ url: 'https://static.wikitide.net/' + encodeURIComponent(norm(t).slice(5)) }] })),
      } };
    });
    jest.isolateModules(() => { require('../../src/gadgets/utility/CustomIconGlobal/CustomIconGlobal.ts'); });
    await wait();
    return asked;
  }
  beforeEach(() => { localStorage.clear(); document.head.innerHTML = ''; });
  afterEach(() => { jest.restoreAllMocks(); });

  it('finds a file however its name is written', async () => {
    await load({ 'uw-a': 'Amatsuki_kakkokawa.svg', 'uw-b': 'lower.svg', 'uw-c': 'Plain.svg' });
    expect(css()).toContain('.uw-a { -webkit-mask-image: url("https://static.wikitide.net/Amatsuki%20kakkokawa.svg")');
    expect(css()).toContain('.uw-b { -webkit-mask-image: url("https://static.wikitide.net/Lower.svg")');
    expect(css()).toContain('.uw-c {');
  });

  it('gives TmBox its second color, by the theme', async () => {
    await load({ 'uw-tmbox': 'Tmbox.svg' });
    const sheet = document.querySelector<HTMLStyleElement>('#uw-custom-icon-styles')!.sheet!;
    const rule = (part: string) => [...sheet.cssRules].map((r) => r.cssText).filter((t) => t.includes(part) && t.includes('data:image/svg+xml'));
    expect(rule('.skin-theme-clientpref-ocean .uw-icon.uw-tmbox').join()).toContain('%231944ff');
    expect(rule('prefers-color-scheme: dark').join()).toContain('%231944ff');
    expect(rule('uw-tmbox').filter((t) => t.startsWith('.uw-icon.uw-tmbox')).join()).toContain('%23c9a100');
    expect(css()).toContain('.uw-tmbox { -webkit-mask-image: url("https://static.wikitide.net/Tmbox.svg")');
  });

  it('saves the styles under the names that the editor clears', () => {
    const { readFileSync } = require('node:fs');
    const names = (file: string, what: RegExp) => [...readFileSync(`src/gadgets/utility/${file}/${file}.ts`, 'utf8').matchAll(what)].map((m) => m[1]).sort();
    const saved = names('CustomIconGlobal', /'(uw_custom_icons_\w+)'/g);
    expect(saved).toHaveLength(2);
    expect(names('CustomIconManager', /removeItem\('(\w+)'\)/g)).toEqual(saved);
  });

  it('asks for more than 50 icons in parts', async () => {
    const asked = await load(Object.fromEntries(Array.from({ length: 120 }, (_, i) => ['uw-i' + i, `F${i}.svg`])));
    expect(asked.filter((p) => p.prop === 'imageinfo')).toHaveLength(3);
    expect(css()).toContain('.uw-i119 {');
  });

  it('keeps the shared icon styles when the files cannot be looked up, and tries again next time', async () => {
    await load({ 'uw-a': 'A.svg' }, true);
    expect(css()).toContain('.uw-icon {');
    expect(localStorage.length).toBe(0);
  });

  it.each([null, [], 'x'])('ignores a config that is %j', async (config) => {
    await load(config);
    expect(css()).toContain('.uw-icon {');
  });

  it('works without localStorage', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    await load({ 'uw-a': 'A.svg' });
    expect(css()).toContain('.uw-a {');
  });
});

describe('CustomIconManager', () => {
  async function open(answer: (p: any) => any = () => ({})) {
    document.body.innerHTML = '<button class="id-edit-icons-btn"></button>';
    const asked = api((p) => (p.action === 'query' ? page('MediaWiki:CustomIcon.json', '{"uw-a":"A.svg"}') : answer(p)));
    g.createToolModal = (o: any) => {
      const m = document.createElement('div');
      m.innerHTML = o.contentHtml + o.footerHtml;
      document.body.append(m);
      return { open() { /* always shown */ } };
    };
    jest.isolateModules(() => { require('../../src/gadgets/utility/CustomIconManager/CustomIconManager.ts'); });
    await wait();
    document.querySelector<HTMLElement>('.id-edit-icons-btn')!.click();
    await wait();
    return asked;
  }
  const save = async (text: string) => {
    document.querySelector<HTMLTextAreaElement>('#uw-icon-json-editor')!.value = text;
    document.querySelector<HTMLElement>('#uw-icon-save')!.click();
    await wait();
  };
  const edits = (asked: any[]) => asked.filter((p) => p.action === 'edit');

  it.each(['null', '[]', '"x"', '{', '{"uw-a": 1}'])('refuses to save %s', async (text) => {
    const asked = await open();
    await save(text);
    expect(edits(asked)).toEqual([]);
  });

  it('saves once for a double click, guarded against somebody else\'s edit', async () => {
    const asked = await open(() => new Promise(() => undefined));
    document.querySelector<HTMLTextAreaElement>('#uw-icon-json-editor')!.value = '{"uw-b":"B.svg"}';
    document.querySelector<HTMLElement>('#uw-icon-save')!.click();
    document.querySelector<HTMLElement>('#uw-icon-save')!.click();
    await wait();
    expect(edits(asked)).toHaveLength(1);
    expect(edits(asked)[0]).toMatchObject({ basetimestamp: 'T1', starttimestamp: 'T2' });
  });

  it('can save again after a failure', async () => {
    const asked = await open(() => 'editconflict');
    await save('{}');
    await save('{}');
    expect(edits(asked)).toHaveLength(2);
  });
});

describe('TextExtractsLoader', () => {
  const slot = (p: string) => `<div class="js-text-extract" data-page="${p}"><span class="extract-loading">Loading...</span></div>`;
  const shown = () => [...document.querySelectorAll('.js-text-extract')].map((e) => e.textContent);
  async function load(titles: string[], answer: (p: any) => any) {
    document.body.innerHTML = titles.map(slot).join('');
    const asked = api(answer);
    jest.isolateModules(() => { require('../../src/gadgets/core/TextExtractsLoader/TextExtractsLoader.ts'); });
    await wait();
    return asked;
  }

  it('fills in titles the wiki spells differently', async () => {
    await load(['25', 'user blog:A_b/c', 'Gone'], () => ({ query: {
      normalized: [{ from: 'user blog:A_b/c', to: 'User blog:A b/c' }],
      pages: [{ title: '25', extract: 'number' }, { title: 'User blog:A b/c', extract: 'spelled' }, { title: 'Gone', missing: true }],
    } }));
    expect(shown()).toEqual(['number', 'spelled', '(Page not found)']);
  });

  it('goes on with the next part when one fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const titles = Array.from({ length: 21 }, (_, i) => 'P' + i);
    await load(titles, (p) => (p.titles.includes('P0|') ? 'http' : { query: { pages: [{ title: 'P20', extract: 'ok' }] } }));
    expect(shown()[0]).toBe('(Preview unavailable)');
    expect(shown()[20]).toBe('ok');
    jest.restoreAllMocks();
  });
});
