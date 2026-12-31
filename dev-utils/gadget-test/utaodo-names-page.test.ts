/** The visible part of UtaodoNames: button, pencils, dialog. The rules are in utaodo-names.test.ts. */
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
    Api, notify: jest.fn(), config: { get: () => 'Utaodo_Collection/2026/Autumn' },
    util: { getUrl: (t: string) => `/wiki/${encodeURIComponent(t)}` }, hook: () => ({ add: (f: any) => hooks.push(f) }),
  };
  await import('../../src/gadgets/contents/UtaodoNames/UtaodoNames.ts');
});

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
  expect(JSON.parse(page).singers[5]).toEqual({ article: 'Ado' });
  expect(singer(2)).toBe('<a href="/wiki/Ado">Ado</a><div class="udc-sub" lang="ja">あられ</div>');
});

it('somebody who links by the account has only a title', async () => {
  await start();
  const dialog = await open(3);
  expect(dialog.querySelectorAll('input')).toHaveLength(1);
  await submit(dialog, 'Ghost Rule');
  expect(JSON.parse(page)).toEqual({ singers: {}, videos: { sm3: { title: 'Ghost Rule' } } });
  expect(singer(3)).toContain('Glutamine</a>');
});

it('HTML is only text', async () => {
  await start();
  await submit(await open(1), '<img src=x onerror=alert(1)>');
  expect(row(2).querySelector('img')).toBeNull();
  expect(singer(2)).toContain('&lt;img');
});

it('an edit conflict tries again, another error says so and keeps the dialog', async () => {
  await start();
  failWith = ['editconflict'];
  await submit(await open(1), 'Arare');
  expect(saves).toHaveLength(1);
  failWith = ['protectedpage'];
  const dialog = await open(1);
  await submit(dialog, 'Other');
  expect(dialog.querySelector('.udn-message')!.textContent).toContain('protectedpage');
  expect(dialog.querySelector('input')!.value).toBe('Other');
  expect(JSON.parse(page).singers[5].name).toBe('Arare');
});

it('a captcha is not a success', async () => {
  await start();
  failWith = ['captcha'];
  const dialog = await open(1);
  await submit(dialog, 'Arare');
  expect(dialog.querySelector('.udn-message')!.textContent).toContain('captcha');
  expect(singer(2)).toContain('Old');
});

it('nothing changed: nothing is saved', async () => {
  await start();
  await submit(await open(1));
  expect([saves, document.querySelector('.udn-dialog')]).toEqual([[], null]);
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
