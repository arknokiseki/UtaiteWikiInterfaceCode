/* eslint-disable @typescript-eslint/no-require-imports */
import { $ } from './mini-jquery.js';

const g = globalThis as any;
const wait = () => new Promise((r) => setTimeout(r, 60));

describe('getuserprofile', () => {
  let hooks: Record<string, (el: any) => void>;
  const fire = (el: any) => hooks['wikipage.content'](el);
  let asked: string[];
  const avatars: Record<string, string> = {};
  let failWith: string | null = null;

  beforeEach(() => {
    asked = [];
    hooks = {};
    failWith = null;
    sessionStorage.clear();
    g.jQuery = $;
    g.mediaWiki = g.mw = {
      loader: { using: () => Promise.resolve() },
      hook: (name: string) => ({ add: (f: any) => { hooks[name] = f; } }),
      Api: function () {
        return {
          get: (p: any) => {
            asked.push(p.user_name);
            const code = failWith;
            const done = Promise.resolve({ query: [{ 'profile-avatar': avatars[p.user_name] }] });
            return { then: (ok: any, no: any) => ({ always: (f: any) => { done.then((d) => (code ? no(code) : ok(d))).then(f); } }) };
          },
        };
      },
    };
    jest.isolateModules(() => { require('../../src/gadgets/utility/getuserprofile/getuserprofile.ts'); });
    return wait();
  });

  async function show(...spans: string[]) {
    document.body.innerHTML = spans.join('');
    fire($(document.body));
    await wait();
    return [...document.querySelectorAll('img')].map((i) => i.getAttribute('src'));
  }
  const span = (name: string, fallback = '') =>
    `<span class="useravatar-container" data-username="${name}"${fallback && ` data-fallback="${fallback}"`}></span>`;

  it.each(['constructor', 'toString', '__proto__'])('loads the avatars after a user called %s', async (name) => {
    avatars.Bob = 'https://static.wikitide.net/bob.png';
    expect((await show(span(name), span('Bob')))[1]).toBe('https://static.wikitide.net/bob.png');
    expect(asked).toEqual([name, 'Bob']);
  });

  it.each([
    '//static.wikitide.net/utaitewiki/thumb/5/58/JUN.png/40px-JUN.png',
    'https://static.wikitide.net/utaitewiki/5/58/JUN.png',
    '/wiki/Special:FilePath/JUN.png?width=60',
  ])('uses the fallback %s', async (url) => {
    expect(await show(span('Nobody', url))).toEqual([url]);
  });

  it.each([
    'https://attacker.example/t.png',
    '//attacker.example/t.png',
    'https://static.wikitide.net.attacker.example/t.png',
    'javascript:alert(1)',
    'https://[',
    '   ',
  ])('keeps the placeholder for the fallback %s', async (url) => {
    expect((await show(span('Nobody', url)))[0]).toContain('Site-logo.png');
  });

  it('fills avatars in the content and in the header userblog adds', async () => {
    avatars.Bob = 'https://static.wikitide.net/bob.png';
    expect(Object.keys(hooks).sort()).toEqual(['getuserprofile.content', 'wikipage.content']);
    document.body.innerHTML = span('Bob');
    hooks['getuserprofile.content']($(document.body));
    await wait();
    expect(document.querySelector('img')!.getAttribute('src')).toBe(avatars.Bob);
  });

  it('asks again after a network error, but not for a user the wiki does not know', async () => {
    jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    avatars.Bob = 'https://static.wikitide.net/bob.png';
    failWith = 'http';
    await show(span('Bob'));
    failWith = null;
    expect(await show(span('Bob'))).toEqual([avatars.Bob]);
    failWith = 'userprofilev2-apierror-invalidusername';
    await show(span('Ghost'));
    await show(span('Ghost'));
    expect(asked).toEqual(['Bob', 'Bob', 'Ghost']);
    jest.restoreAllMocks();
  });

  it('shows an avatar it already knows at once, without the logo first', async () => {
    avatars.Bob = 'https://static.wikitide.net/bob.png';
    await show(span('Bob'));
    document.body.innerHTML = span('Bob');
    fire($(document.body));
    expect(document.querySelector('img')!.getAttribute('src')).toBe(avatars.Bob);
  });
});

describe('discord widget', () => {
  function load(attrs: string) {
    document.body.innerHTML = `<span id="discord-widget" data-width="100%" data-height="250px" ${attrs}>text</span>`;
    g.jQuery = $;
    g.mediaWiki = { hook: () => ({ add: (f: any) => f() }) };
    jest.isolateModules(() => { require('../../src/gadgets/community/discord/discord.ts'); });
    return document.querySelector('iframe')?.getAttribute('src');
  }
  const url = 'https://discord.com/widget?id=1085024965914529833&theme=';

  it.each([['dark', 'dark'], ['light', 'light'], ['', 'dark'], ['light&x=1', 'dark']])('theme %j gives %s', (theme, used) => {
    expect(load(`data-id="1085024965914529833" data-theme="${theme}"`)).toBe(url + used);
  });

  it.each(['', '123', '1085024965914529833&x=1', 'abc'])('draws nothing for the id %j', (id) => {
    expect(load(`data-id="${id}"`)).toBeUndefined();
  });
});

describe('QuickPurge', () => {
  let purged: string[];
  let fail: (code: string, data: unknown) => void;

  // A fresh page for every test: the gadget listens on <body> and loads once per window.
  beforeEach(() => {
    purged = [];
    document.body.replaceWith(document.createElement('body'));
    delete g.quickPurgeLoaded;
    const config: Record<string, unknown> = { wgScript: '/w/index.php', wgArticlePath: '/wiki/$1', wgAction: 'view', wgPageName: 'Main' };
    g.$ = $;
    g.mw = {
      config: { get: (k: string) => config[k] ?? null },
      util: { getUrl: (t: string) => '/wiki/' + t },
      Title: function (t: string) { if (!t) throw new Error('Unable to parse title'); return { namespace: 0, title: t }; },
      // Never succeeds, so the page is not reloaded. mw.Api rejects with two arguments.
      Api: function () { return { post: (p: any) => { purged.push(p.titles); return { then: (_ok: any, no: any) => { fail = no; } }; } }; },
    };
    document.body.addEventListener('click', (e) => e.preventDefault());
    jest.spyOn(console, 'log').mockImplementation(() => { /* the gadget logs each click */ });
    jest.isolateModules(() => { require('../../src/gadgets/core/QuickPurge/QuickPurge.ts'); });
  });
  afterEach(() => { jest.restoreAllMocks(); });

  function click(html: string, selector = 'a') {
    const box = document.createElement('div');
    box.innerHTML = html;
    document.body.append(box);
    box.querySelector<HTMLElement>(selector)!.click();
  }
  const link = (title: string) => `<a href="/w/index.php?title=${title}&action=purge"><i>x</i></a>`;

  it('leaves links to other sites alone', () => {
    click('<a href="https://other.example/w/index.php?title=Foo&action=purge">x</a>');
    expect(purged).toEqual([]);
  });

  it('is not blocked after a link it cannot read', () => {
    const onError = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', onError);
    click('<a href="/wiki/?action=purge">x</a>');
    window.removeEventListener('error', onError);
    click(link('Foo'));
    expect(purged).toEqual(['Foo']);
  });

  it('purges when an icon inside the link is clicked', () => {
    click(link('Foo'), 'i');
    expect(purged).toEqual(['Foo']);
  });

  it('ignores a second click while a purge is running', () => {
    click(link('Foo'));
    click(link('Bar'));
    expect(purged).toEqual(['Foo']);
  });

  it.each([
    ['an API error', { error: { info: 'Rate limited' } }],
    ['a network error', { textStatus: 'error' }],
  ])('can purge again after %s', (_name, data) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => { /* expected */ });
    click(link('Foo'));
    fail('code', data);
    expect(warn).toHaveBeenCalledTimes(1);
    click(link('Bar'));
    expect(purged).toEqual(['Foo', 'Bar']);
  });
});
