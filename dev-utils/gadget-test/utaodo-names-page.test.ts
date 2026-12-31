/** The visible part of UtaodoNames: button, pencils, dialog, bar. The rules are in utaodo-names.test.ts. */
import { $ } from './mini-jquery.ts';

const g = globalThis as any;
const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => { setTimeout(r, 0); }); };
let page: string;
let mayEdit: boolean;
let saves: any[];
let failWith: string[];
let hooks: ((content: any) => void)[];

const ROWS = `<div class="js-utaodo-names"></div><table class="udc-table"><tbody>
  <tr data-video="sm1" data-user="5"><td>1</td><td class="udc-singer">あられ</td><td class="udc-video"><a href="#">T1</a></td></tr>
  <tr data-video="sm2" data-user="5"><td>2</td><td class="udc-singer">あられ<div class="udc-sub">Old</div></td><td class="udc-video"><a href="#">T2</a></td></tr>
  <tr data-video="sm3" data-user="7"><td>3</td><td class="udc-singer"><a href="/wiki/Glutamine">Glutamine</a><div class="udc-sub" lang="ja">ぐるたみん</div></td><td class="udc-video">T3</td></tr>
  <tr data-video="sm4"><td>4</td><td class="udc-singer">だれか</td><td class="udc-video">T4</td></tr>
  <tr data-video="sm5"><td>5</td><td class="udc-singer">だれか</td><td class="udc-video">T5</td></tr>
</tbody></table>`;

beforeEach(async () => {
  jest.resetModules();
  page = '{"singers":{},"videos":{}}';
  mayEdit = true;
  saves = [];
  failWith = [];
  hooks = [];
  document.documentElement.className = '';
  localStorage.clear();
  g.confirm = window.confirm = jest.fn(() => true);
  document.body.innerHTML = ROWS;
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event('close')); };
  class Api {
    async get(q: any): Promise<any> {
      if (q.action === 'bucket') return { bucket: [{ place: 1 }, { place: 9 }, {}] };
      if (q.prop === 'info') return { query: { pages: [{ actions: { edit: mayEdit } }] } };
      if (q.prop === 'revisions') return { query: { pages: [{ revisions: [{ revid: 100 + saves.length, slots: { main: { content: page } } }] }] } };
      return { query: { pages: [q.titles === 'ado' ? { title: 'Ado' } : { title: q.titles, missing: true }] } };
    }
    async post(): Promise<any> { return {}; }
    async postWithToken(_type: string, q: any): Promise<any> {
      const problem = failWith.shift();
      if (problem === 'captcha') return { edit: { result: 'Failure', captcha: { id: 1 } } };
      if (problem) throw problem;
      saves.push(q);
      page = q.text;
      return { edit: { result: 'Success' } };
    }
  }
  g.jQuery = Object.assign((x: any) => (x === document ? { on: () => {} } : $(x)), { fn: {} });
  g.mediaWiki = {
    Api, notify: jest.fn(), config: { get: (k: string) => (k === 'wgUserName' ? 'Tester' : 'Utaodo_Collection/2026/Autumn') },
    util: { getUrl: (t: string) => `/wiki/${encodeURIComponent(t)}` }, hook: () => ({ add: (f: any) => hooks.push(f) }),
  };
  await import('../../src/gadgets/contents/UtaodoNames/UtaodoNames.ts');
});

// Each test loads the gadget again; the window stays, so its listeners have to go
const listen = window.addEventListener.bind(window);
let listeners: [string, any][] = [];
window.addEventListener = ((type: string, f: any) => { listeners.push([type, f]); listen(type, f); }) as any;
afterEach(() => { listeners.forEach(([type, f]) => window.removeEventListener(type, f)); listeners = []; });

const start = async (): Promise<void> => { hooks.forEach((f) => f($(document.body))); await settle(); };
const row = (n: number): HTMLElement => document.querySelectorAll<HTMLElement>('.udc-table tr')[n - 1];
const open = async (n: number): Promise<HTMLDialogElement> => {
  document.querySelector<HTMLElement>('.udn-toggle[aria-pressed="false"]')?.click();
  row(n).querySelector<HTMLElement>('.udn-pencil')!.click();
  await settle();
  return document.querySelector<HTMLDialogElement>('.udn-dialog')!;
};
const submit = async (dialog: HTMLElement, ...values: string[]): Promise<void> => {
  dialog.querySelectorAll('input').forEach((input, i) => { if (values[i] !== undefined) input.value = values[i]; });
  dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
};
const bar = (): HTMLElement | null => document.querySelector<HTMLElement>('.udn-bar');
const commit = async (): Promise<void> => { bar()!.querySelector<HTMLElement>('.udn-button--primary')!.click(); await settle(); };
const leave = (): boolean => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
const singer = (n: number): string => row(n).querySelector('.udc-singer')!.innerHTML.replace(/<button.*/, '');

it('no button for somebody who may not edit', async () => {
  mayEdit = false;
  await start();
  expect(document.querySelector('.udn-toggle')).toBeNull();
});

it('a name shows in every row of the account, and only there', async () => {
  await start();
  const dialog = await open(1);
  expect(dialog.querySelector('.udn-title')!.textContent).toBe('あられ · 2 places');
  await submit(dialog, 'Arare', '', 'Song');
  await commit();
  expect(JSON.parse(page)).toEqual({ singers: { 5: { name: 'Arare' } }, videos: { sm1: { title: 'Song' } } });
  expect(saves[0]).toMatchObject({ baserevid: 100, nocreate: true, assert: 'user' });
  expect([singer(1), singer(2)]).toEqual(Array(2).fill('あられ<div class="udc-sub">Arare</div>'));
  expect(singer(4)).toBe('だれか');
  expect(row(1).querySelector('.udc-video .udc-sub')!.textContent).toBe('Song');
  expect(row(2).querySelector('.udc-video .udc-sub')).toBeNull();
  expect(document.querySelector('.udn-dialog')).toBeNull();
});

it('two people with the same name and no account stay apart', async () => {
  await start();
  await submit(await open(4), 'Dareka');
  await commit();
  expect(JSON.parse(page)).toEqual({ singers: {}, videos: { sm4: { name: 'Dareka' } } });
  expect([singer(4), singer(5)]).toEqual(['だれか<div class="udc-sub">Dareka</div>', 'だれか']);
});

it('an article: its real name, or a message', async () => {
  await start();
  const dialog = await open(1);
  await submit(dialog, '', 'Nobody');
  expect(dialog.querySelector('.udn-message')!.textContent).toBe('There is no page "Nobody".');
  expect(saves).toEqual([]);
  await submit(dialog, '', 'ado');
  await commit();
  expect(JSON.parse(page).singers[5]).toEqual({ article: 'Ado' });
  expect(singer(2)).toBe('<a href="/wiki/Ado">Ado</a><div class="udc-sub" lang="ja">あられ</div>');
});

it('somebody who links by the account has only a title', async () => {
  await start();
  const dialog = await open(3);
  expect(dialog.querySelectorAll('input')).toHaveLength(1);
  await submit(dialog, 'Ghost Rule');
  await commit();
  expect(JSON.parse(page)).toEqual({ singers: {}, videos: { sm3: { title: 'Ghost Rule' } } });
  expect(singer(3)).toContain('Glutamine</a>');
});

it('HTML is only text', async () => {
  await start();
  await submit(await open(1), '<img src=x onerror=alert(1)>');
  expect(row(2).querySelector('img')).toBeNull();
  expect(singer(2)).toContain('&lt;img');
});

it('many changes are one edit', async () => {
  await start();
  await submit(await open(1), 'Arare', '', 'Song');
  await submit(await open(4), 'Dareka');
  await submit(await open(3), 'Ghost Rule');
  expect(saves).toEqual([]);
  expect(singer(2)).toContain('Arare');
  expect(row(2).querySelector('.udc-singer')!.classList.contains('udn-unsaved')).toBe(true);
  expect(bar()!.querySelector('.udn-button--primary')!.textContent).toBe('Save 4 changes');
  await commit();
  expect(saves).toHaveLength(1);
  expect(JSON.parse(page)).toEqual({ singers: { 5: { name: 'Arare' } }, videos: { sm1: { title: 'Song' }, sm3: { title: 'Ghost Rule' }, sm4: { name: 'Dareka' } } });
  expect([bar(), document.querySelector('.udn-unsaved'), localStorage.length]).toEqual([null, null, 0]);
});

it('leaving asks as long as something is not saved', async () => {
  await start();
  expect(leave()).toBe(false);
  const dialog = await open(1);
  expect(leave()).toBe(false);
  dialog.querySelector('input')!.value = 'Arare';
  expect(leave()).toBe(true);
  await submit(dialog);
  expect(leave()).toBe(true);
  await commit();
  expect(leave()).toBe(false);
});

it('Cancel asks if something was typed', async () => {
  await start();
  const dialog = await open(1);
  const cancel = dialog.querySelector<HTMLElement>('.udn-button:not(.udn-button--primary)')!;
  dialog.querySelector('input')!.value = 'Arare';
  (window.confirm as jest.Mock).mockReturnValueOnce(false);
  cancel.click();
  expect(dialog.isConnected).toBe(true);
  cancel.click();
  expect([dialog.isConnected, bar(), leave()]).toEqual([false, null, false]);
});

it('comes back after leaving, and can be removed or discarded', async () => {
  localStorage.setItem('utaodo-names:Tester', JSON.stringify([
    { list: 'singers', id: '5', key: 'name', before: '', after: 'Arare', who: 'あられ', page: 'Other' },
    { list: 'videos', id: 'sm3', key: 'title', before: '', after: 'T', who: 'ぐるたみん', page: 'Other' },
  ]));
  await start();
  expect(singer(1)).toContain('Arare');
  bar()!.querySelector<HTMLElement>('.udn-remove')!.click();
  expect(singer(1)).toBe('あられ');
  expect(bar()!.querySelectorAll('li')).toHaveLength(1);
  bar()!.querySelector<HTMLElement>('.udn-button:not(.udn-button--primary)')!.click();
  expect([bar(), row(3).querySelector('.udc-video .udc-sub'), localStorage.length, saves.length]).toEqual([null, null, 0, 0]);
});

it('somebody else changed one: nothing is saved until the second try', async () => {
  await start();
  await submit(await open(1), 'Mine', '', 'Song');
  page = '{"singers":{"5":{"name":"Theirs"}},"videos":{"sm9":{"title":"Kept"}}}';
  await commit();
  expect(saves).toEqual([]);
  expect(bar()!.textContent).toContain('Now saved by somebody else: Theirs');
  await commit();
  expect(JSON.parse(page)).toEqual({ singers: { 5: { name: 'Mine' } }, videos: { sm1: { title: 'Song' }, sm9: { title: 'Kept' } } });
});

it('an edit conflict tries again, another error says so and keeps the changes', async () => {
  await start();
  failWith = ['editconflict'];
  await submit(await open(1), 'Arare');
  await commit();
  expect(saves).toHaveLength(1);
  failWith = ['protectedpage'];
  await submit(await open(1), 'Other');
  await commit();
  expect(bar()!.querySelector('.udn-message')!.textContent).toContain('protectedpage');
  expect(JSON.parse(page).singers[5].name).toBe('Arare');
  await commit();
  expect(JSON.parse(page).singers[5].name).toBe('Other');
});

it('a captcha is not a success', async () => {
  await start();
  failWith = ['captcha'];
  await submit(await open(1), 'Arare');
  await commit();
  expect(bar()!.querySelector('.udn-message')!.textContent).toContain('captcha');
  expect(localStorage.length).toBe(1);
});

it('nothing changed: nothing to save', async () => {
  await start();
  await submit(await open(1));
  expect([saves, document.querySelector('.udn-dialog'), bar()]).toEqual([[], null, null]);
});

it('a broken names page is never overwritten', async () => {
  await start();
  page = '{"singers":';
  document.querySelector<HTMLElement>('.udn-toggle')!.click();
  row(1).querySelector<HTMLElement>('.udn-pencil')!.click();
  await settle();
  expect(document.querySelector('.udn-dialog')).toBeNull();
  expect(g.mediaWiki.notify).toHaveBeenCalled();
});
