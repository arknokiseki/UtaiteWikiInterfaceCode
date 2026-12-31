/* eslint-disable @typescript-eslint/no-require-imports */
// Makes this file a module. Without it, `g` and `wait` clash with those of other test files.
export {};
const g = globalThis as any;
const wait = () => new Promise((r) => setTimeout(r, 10));

let asked: string[];
let answer: (text: string) => Promise<string>;

beforeAll(() => {
  // jsdom has the element but not these two
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  g.mediaWiki = g.mw = {
    Api: function () {
      return { get: (p: any) => { asked.push(p.text); return answer(p.text).then((text) => ({ parse: { text } })); } };
    },
  };
});

// A fresh copy of the gadget each time, without the click handlers of the earlier ones
let handlers: any[] = [];
beforeEach(() => {
  asked = [];
  answer = (text) => Promise.resolve(`<table class="bc-table"><caption>${text}</caption></table>`);
  document.body.innerHTML = '';
  handlers.forEach((h) => document.removeEventListener('click', h));
  const add = jest.spyOn(document, 'addEventListener');
  jest.isolateModules(() => { require('../../src/gadgets/contents/BirthdayCalendar/BirthdayCalendar.ts'); });
  handlers = add.mock.calls.map((c) => c[1]);
  add.mockRestore();
});
afterEach(() => { jest.restoreAllMocks(); });

const at = (iso: string) => jest.spyOn(Date, 'now').mockReturnValue(Date.parse(iso));
const click = async (over: MouseEventInit = {}, cat = 'data-cat="Utaite"') => {
  document.body.innerHTML = `<div class="js-birthday-calendar" ${cat}><a href="#calendar"><i>x</i></a></div>`;
  const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...over });
  document.querySelector('i')!.dispatchEvent(e);
  await wait();
  return e;
};
const dialog = () => document.querySelector('dialog');
const press = async (label: string) => { document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click(); await wait(); };
const body = () => document.querySelector('.bday-dialog-body')!;

it('opens on the current month in Japan', async () => {
  at('2026-12-31T16:00:00Z'); // already January there
  expect((await click()).defaultPrevented).toBe(true);
  expect(dialog()!.open).toBe(true);
  expect(asked).toEqual(['{{Birthday Calendar|month=01|cat=Utaite}}']);
  expect(body().innerHTML).toContain('month=01');
  expect(dialog()!.querySelector('a')!.getAttribute('href')).toMatch(/#calendar$/);
});

it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }])('leaves the link alone for %j', async (over) => {
  expect((await click(over)).defaultPrevented).toBe(false);
  expect(dialog()).toBeNull();
});

it('goes around the year and asks for each month once', async () => {
  at('2026-12-10T00:00:00Z');
  await click();
  await press('Next month');
  await press('Previous month');
  expect(asked.map((t) => t.slice(26, 28))).toEqual(['12', '01']);
  expect(document.querySelector('select')!.value).toBe('11');
  expect(body().innerHTML).toContain('month=12');
});

it('ignores a slow month once another one is picked', async () => {
  at('2026-12-10T00:00:00Z');
  let late: (s: string) => void = () => {};
  answer = (text) => (text.includes('month=12') ? new Promise((r) => { late = r; }) : Promise.resolve('January'));
  await click();
  await press('Next month');
  late('December');
  await wait();
  expect(body().textContent).toBe('January');
  expect(body().hasAttribute('aria-busy')).toBe(false);
});

it('offers a failed month again', async () => {
  answer = () => Promise.reject(new Error('http'));
  await click();
  expect(body().textContent).toContain('could not be loaded');
  answer = () => Promise.resolve('here');
  body().querySelector('button')!.click();
  await wait();
  expect(body().textContent).toBe('here');
});

it.each([['data-cat="Youtaite"', 'Youtaite'], ['', 'Utaite'], ['data-cat="}}{{Evil"', 'Utaite']])('with %s asks for %s', async (attr, cat) => {
  await click({}, attr);
  expect(asked[0]).toContain(`|cat=${cat}}}`);
});

it('is gone from the page once closed', async () => {
  await click();
  await press('Close');
  expect(dialog()).toBeNull();
});
