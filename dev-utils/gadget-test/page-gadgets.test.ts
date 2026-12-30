/* eslint-disable @typescript-eslint/no-require-imports */
import { $ } from './mini-jquery.js';

const g = globalThis as any;
let content: Array<(c: any) => void>;
let config: Record<string, unknown>;
let loaded: string[];

beforeEach(() => {
  content = [];
  loaded = [];
  config = {};
  document.body.replaceWith(document.createElement('body'));
  g.jQuery = g.$ = $;
  g.mediaWiki = g.mw = {
    hook: (name: string) => ({ add: (f: any) => { if (name === 'wikipage.content') content.push(f); } }),
    config: { get: (k: string) => config[k] ?? null },
    loader: { load: (m: string) => { loaded.push(m); }, using: () => Promise.resolve() },
    html: { escape: (s: string) => s },
  };
});
const show = (html: string) => { document.body.innerHTML = html; content.forEach((f) => f($(document.body))); };
const load = (path: string) => jest.isolateModules(() => { require('../../src/gadgets/' + path); });
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('spoiler', () => {
  const HIDDEN = '<span class="spoiler"><span>The <a href="#x">end</a></span></span>';
  beforeEach(() => { load('contents/spoiler/spoiler.ts'); show('<a id="spoilerbtn"></a>' + HIDDEN); });
  const box = () => document.querySelector('.spoiler')!;
  const open = () => box().classList.contains('off');

  it('opens and closes on click, also in content that arrives later', () => {
    show(HIDDEN);
    (box() as HTMLElement).click();
    expect(open()).toBe(true);
    (box() as HTMLElement).click();
    expect(open()).toBe(false);
  });

  it('opens from the keyboard and hides its text from screen readers until then', () => {
    expect(box().getAttribute('tabindex')).toBe('0');
    expect(box().getAttribute('aria-label')).toBe('Spoiler, press to show');
    key(box(), 'Enter');
    expect(open()).toBe(true);
    expect(box().hasAttribute('aria-label')).toBe(false);
    key(box(), ' ');
    expect(open()).toBe(false);
  });

  it('follows a link only once it can be read, and does not close on it', () => {
    const click = () => { const e = new MouseEvent('click', { bubbles: true, cancelable: true }); document.querySelector('.spoiler a')!.dispatchEvent(e); return !e.defaultPrevented; };
    expect(click()).toBe(false);
    expect(open()).toBe(true);
    expect(click()).toBe(true);
    expect(open()).toBe(true);
  });

  it('shows and hides all from the button, and leaves message boxes alone', () => {
    show('<a id="spoilerbtn"></a>' + HIDDEN + '<div class="mbox spoiler">Spoilers ahead</div>');
    const btn = document.getElementById('spoilerbtn')!;
    expect(btn.textContent).toBe('Show all spoilers');
    btn.click();
    expect(btn.textContent).toBe('Hide all spoilers');
    expect(box().classList.contains('showall')).toBe(true);
    expect(document.querySelector('.mbox')!.hasAttribute('tabindex')).toBe(false);
  });
});

describe('Countdown', () => {
  const item = (date: string) => `<li><span class="countdown" data-end="toggle" style="display:none">Ends in <b><span class="countdowndate">${date}</span></b></span><span class="nocountdown">Ends on</span><span class="post-countdown" style="display:none">Voting has ended.</span></li>`;
  beforeEach(() => { jest.useFakeTimers({ now: new Date('2026-12-21T00:00:00Z') }); load('utility/Countdown/Countdown.ts'); });
  afterEach(() => { jest.useRealTimers(); });
  const visible = (s: string) => [...document.querySelectorAll<HTMLElement>(s)].map((e) => e.style.display !== 'none');

  it('shows the time at once', () => {
    show(`<ul>${item('December 23, 2026 03:00:00 +0000')}</ul>`);
    expect(document.querySelector('.countdown')!.innerHTML).toBe('<b>Ends in 2 days, 3 hours</b>');
    expect(visible('.countdown, .nocountdown, .post-countdown')).toEqual([true, false, false]);
  });

  it('keeps two countdowns in one box apart', () => {
    show(`<div><ul>${item('December 21, 2026 00:00:02 +0000')}${item('December 25, 2026 00:00:00 +0000')}</ul></div>`);
    jest.advanceTimersByTime(3000);
    expect(visible('.countdown')).toEqual([false, true]);
    expect(visible('.post-countdown')).toEqual([true, false]);
  });

  it('stops when it leaves the page', () => {
    show(`<ul>${item('December 25, 2026 00:00:00 +0000')}</ul>`);
    expect(jest.getTimerCount()).toBe(1);
    document.body.innerHTML = '';
    jest.advanceTimersByTime(1000);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('ModalBuilder', () => {
  it('leaves nothing behind when a tool is opened again', async () => {
    config.wgUserGroups = ['sysop'];
    delete g.ModalBuilder;
    load('core/ModalBuilder/ModalBuilder.ts');
    const closed: string[] = [];
    const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const make = (n: string) => g.createToolModal({ toolId: 't', title: n, contentHtml: '', onClose: () => closed.push(n) });
    make('first').open();
    await frame();
    const second = make('second');
    expect(document.body.style.overflow).toBe('');
    second.open();
    await frame();
    key(document.body, 'Escape');
    await new Promise((r) => setTimeout(r, 170));
    expect(closed).toEqual(['second']);
    expect(document.querySelectorAll('.tm-overlay')).toHaveLength(1);
  });
});

describe('UserLinks', () => {
  it('asks once whether the blog exists, however many links there are', async () => {
    const asked: any[] = [];
    config.wgUserName = 'Bob';
    g.mw.util = { getUrl: (t: string) => '/wiki/' + t };
    g.mw.Api = function () { return { get: (p: any) => { asked.push(p); const d: any = { done: (f: any) => { f({ query: { pages: [{}] } }); return d; }, fail: () => d, then: (f: any) => Promise.resolve(f({ query: { pages: [{}] } })) }; return d; } }; };
    document.body.innerHTML = '<i class="username-blog"></i><i class="username-blog"></i><i class="username-blog-full"></i>';
    load('core/userlinks/UserLinks.ts');
    await new Promise((r) => setTimeout(r, 20));
    expect(asked).toHaveLength(1);
    expect([...document.querySelectorAll('i')].map((e) => e.textContent)).toEqual(['Blog', 'Blog', 'Bob Blog']);
    document.body.insertAdjacentHTML('beforeend', '<i class="username-plain"></i>');
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelector('.username-plain')!.textContent).toBe('Bob');
  });
});

describe('OnDemand', () => {
  let wide: boolean, link: HTMLElement | null;
  beforeEach(() => {
    wide = true;
    link = null;
    g.matchMedia = () => ({ matches: wide });
    g.mw.util = { addPortletLink: () => (link = document.createElement('li')) };
  });
  afterEach(() => { delete g.matchMedia; });
  const run = (page: string, over: Record<string, unknown> = {}, html = '') => {
    config = { wgPageName: page, wgAction: 'view', wgUserName: 'Bob', wgUserGroups: ['user'], ...over };
    load('core/OnDemand/OnDemand.ts');
    show(html);
    return loaded.map((m) => m.replace('ext.gadget.', ''));
  };

  it('loads nothing on an ordinary page', () => { expect(run('Ado')).toEqual([]); });
  it.each(['Sandbox', 'Utaite_Wiki:Tutorial', 'Utaite_Wiki:Tutorial/Links'])('loads the sandbox on %s', (page) => { expect(run(page)).toEqual(['sandbox']); });
  it.each([['Sandbox', { wgUserName: null }], ['Sandbox', { wgAction: 'edit' }], ['Sandbox/Other', {}]])('no sandbox on %s with %j', (page, over) => { expect(run(page, over)).toEqual([]); });

  describe('template docs', () => {
    let opened: number, used: string[];
    beforeEach(() => {
      opened = 0;
      used = [];
      g.mw.loader.using = (m: string) => { used.push(m); g.openDocsBrowser = () => { opened++; }; return Promise.resolve(); };
    });
    afterEach(() => { delete g.openDocsBrowser; });
    const shortcut = () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', ctrlKey: true, shiftKey: true, cancelable: true }));
    const settle = () => new Promise((r) => setTimeout(r, 0));

    it('has a link for everybody signed in, and fetches the code on the first click', async () => {
      expect(run('Ado')).toEqual([]);
      await settle();
      expect(used).toEqual([]);
      link!.click();
      await settle();
      expect(used).toEqual(['ext.gadget.docsbrowser']);
      expect(opened).toBe(1);
    });
    it('has no link for readers who are not signed in', async () => { run('Ado', { wgUserName: null, wgUserGroups: [] }); await settle(); expect(link).toBeNull(); });
    it('has no link on small screens', async () => { wide = false; run('Ado'); await settle(); expect(link).toBeNull(); });
    it('leaves Ctrl+Shift+D to the browser unless the user is staff', async () => {
      run('Ado');
      expect(shortcut()).toBe(true);
      run('Ado', { wgUserGroups: ['user', 'content-moderator'] });
      expect(shortcut()).toBe(false);
      await settle();
      expect(opened).toBe(1);
    });
  });
  describe('the container of Special:Backstage', () => {
    const settle = () => new Promise((r) => setTimeout(r, 0));
    const state = async (having: string[], attr = '', works = true) => {
      g.mw.loader.getState = (m: string) => (having.indexOf(m) !== -1 ? 'loading' : 'registered');
      g.mw.loader.using = () => (works ? Promise.resolve() : Promise.reject(new Error('x')));
      document.body.innerHTML = `<div id="backstage-root"${attr}></div>`;
      config = { wgPageName: 'Special:Backstage', wgUserName: null };
      load('core/OnDemand/OnDemand.ts');
      await settle();
      return document.getElementById('backstage-root')!.className;
    };
    it('goes on saying loading when a tool is coming', async () => { expect(await state(['ext.gadget.BackstageUpload'])).toBe(''); });
    it('says no access when none is', async () => { expect(await state([])).toBe('bs-is-denied'); });
    it('asks about the one tool of Special:BatchUpload', async () => { expect(await state(['ext.gadget.BackstageDelete'], ' data-tool="upload"')).toBe('bs-is-denied'); });
    it('says when the tools failed to load', async () => { expect(await state(['ext.gadget.BackstageMove'], '', false)).toBe('bs-is-failed'); });
  });
  it.each([['registered', 'none'], [null, 'none'], ['loading', '']])('Special:CustomIcon, with its editor %s: the button is "%s"', async (state, display) => {
    g.mw.loader.getState = () => state;
    document.body.innerHTML = '<button class="id-edit-icons-btn"></button>';
    config = { wgPageName: 'Special:Customicon', wgUserName: null };
    load('core/OnDemand/OnDemand.ts');
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelector<HTMLElement>('.id-edit-icons-btn')!.style.display).toBe(display);
  });
  it('loads the song list code when the content has a song list', () => {
    expect(run('Ado/Songs', {}, '<div class="songlist-views"></div>')).toEqual(['SonglistCRUD']);
  });
  it('loads the birthday calendar where there is a link to open it', () => {
    expect(run('Utaite_Wiki', {}, '<div class="js-birthday-calendar"><a href="/wiki/Birthday_Calendar">x</a></div>')).toEqual(['BirthdayCalendar']);
  });
});
