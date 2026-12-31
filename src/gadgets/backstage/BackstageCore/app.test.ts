import * as Vue from 'vue';
import { mountPage } from './app.js';
import type { PageOptions } from './app.js';
import { createHistory } from './history.js';
import * as titles from './titles.js';
import type { Row, Tool } from './types.js';

// Plain stand-ins for Codex: same names, props and events
const input = (tag: string) => ({
  inheritAttrs: true, props: ['modelValue'], emits: ['update:modelValue'],
  render(this: any) { return Vue.h(tag, { value: this.modelValue, onInput: (e: any) => this.$emit('update:modelValue', e.target.value) }); },
});
const tick = {
  props: ['modelValue', 'hideLabel'], emits: ['update:modelValue'],
  render(this: any) {
    return Vue.h('label', [Vue.h('input', { type: 'checkbox', checked: this.modelValue, onChange: (e: any) => this.$emit('update:modelValue', e.target.checked) }), this.$slots.default()]);
  },
};
const box = (tag: string, props: string[] = []) => ({ props, render(this: any) { return Vue.h(tag, Object.values(this.$slots).map((s: any) => s())); } });
const Codex = {
  CdxButton: box('button', ['action', 'weight']), CdxCheckbox: tick, CdxToggleSwitch: tick, CdxField: box('div', ['optional', 'optionalFlag']),
  CdxMessage: box('div', ['type']), CdxProgressBar: box('div', ['value', 'max']), CdxTextArea: input('textarea'), CdxTextInput: input('input'),
  CdxSelect: { props: ['selected', 'menuItems'], render() { return Vue.h('select'); } },
};

const settle = async () => { for (let i = 0; i < 30; i++) { await Promise.resolve(); await Vue.nextTick(); } };
const text = () => document.body.textContent!.replace(/\s+/g, ' ');
const button = (name: RegExp) => Array.from(document.querySelectorAll('button')).filter((b) => name.test(b.textContent!.trim()))[0];
const click = async (name: RegExp) => { button(name).click(); await settle(); };
const type = async (selector: string, value: string) => {
  const el = document.querySelector(selector) as HTMLInputElement;
  el.value = value; el.dispatchEvent(new Event('input')); await settle();
};
const submit = async () => { document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };

describe('the page', () => {
  let app: any;
  let ran: string[];
  let undone: string[];
  let dryRuns: boolean[];
  let work: (row: Row) => Promise<any>;
  let copied: string;
  let makeApi: (dryRun: boolean) => Promise<any>;

  const tool = (more: Partial<Tool> = {}): Tool => ({
    id: 't', label: 'Test tool', needsReason: false, warningsSelected: true, gap: () => 0,
    fields: { props: ['form', 'api'], template: '<p>fields</p>' }, newForm: () => ({}), settings: () => ['Words for the settings'], needsList: () => true, problem: () => null,
    action: (n) => `Edit ${n} pages`,
    check: async (inputs) => inputs.map((title, id) => ({
      id, input: title, title, notes: /^Bad/.test(title) ? ['No good'] : [], data: {}, selected: !/^Bad/.test(title),
      state: /^Bad/.test(title) ? 'blocked' : /^Odd/.test(title) ? 'warning' : 'ready',
    }) as Row),
    run: (row) => { ran.push(row.title); return work(row); },
    undo: async (row) => { undone.push(row.title + row.result!.undo!.n); return {}; },
    ...more,
  });

  function open(t: Tool | Tool[], more: Partial<PageOptions> = {}) {
    document.body.innerHTML = '<div id="r"></div>';
    app = mountPage(Vue, Codex, document.getElementById('r')!, {
      tools: Vue.shallowReactive([t].flat()) as Tool[], start: 't', titles, history: createHistory(localStorage, 'Mod'),
      makeApi: (dryRun) => makeApi(dryRun),
      pageUrl: (x) => '/wiki/' + x, copy: async (x) => { copied = x; }, sleep: async () => undefined, ...more,
    });
    return settle();
  }
  const checked = async (list: string, t = tool(), more = {}) => { await open(t, more); await type('textarea', list); await submit(); };

  beforeEach(() => { localStorage.clear(); ran = []; undone = []; dryRuns = []; copied = ''; makeApi = async (dryRun) => { dryRuns.push(dryRun); return { dryRun, user: 'Mod' }; }; work = async () => ({ undo: { n: 1 } }); });

  it('goes from choosing to results, and moves the focus along', async () => {
    await checked('* [[A]]\nBad\nB');
    expect(document.activeElement!.textContent).toBe('Test tool: Check');
    expect(text()).toContain('No good');
    expect(button(/^Edit 2 pages$/)).toBeTruthy();
    await submit();
    expect(ran).toEqual(['A', 'B']);
    expect(document.activeElement!.textContent).toBe('Test tool: Results');
    expect(text()).toContain('2 done.');
  });

  it('says loading while its tool is on the way, and afterwards that it is not there', async () => {
    let arrived: any;
    const coming = new Promise((resolve) => { arrived = resolve; });
    const other = tool({ id: 'x', label: 'Other tool' });
    await open(other, { coming });
    expect(text()).toContain('Setting the stage…');
    expect(text()).not.toContain('Choose a tool');
    arrived();
    await settle();
    expect(text()).toMatch(/You can’t use this tool, or there is none at this address\. Choose a tool:\s*Other tool/);
    // Without a tool in the address there is nothing to refuse
    await open(other, { start: '' });
    expect(text()).not.toContain('can’t use');
    expect(text()).toContain('Choose a tool:');
  });

  it('guards work that would be lost', async () => {
    const leaving = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    const cleared = jest.fn();
    await checked('A');
    await submit();
    await click(/^Start over$/);
    expect(document.querySelector('.bs-recent')).toBeTruthy();
    app.$.appContext.app.unmount();
    let full = false;
    await open(tool({ newForm: () => ({ files: full }), holds: (form) => form.files, clear: cleared }));
    expect([leaving(), !!document.querySelector('.bs-recent')]).toEqual([false, true]);
    app.form.files = full = true;
    await settle();
    // One click on an old run would replace everything typed
    expect([leaving(), !!document.querySelector('.bs-recent')]).toEqual([true, false]);
    await type('textarea', 'B');
    await submit();
    await submit();
    expect(text()).toContain('1 done.');
    expect(leaving()).toBe(false);
    full = false;
    await click(/^Start over$/);
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(leaving()).toBe(false);
  });

  it('can speak of files, tick warnings row by row and show pictures at Check only', async () => {
    const check = async () => ['A', 'Odd B', 'Odd C'].map((title, id) => ({
      id, input: title, title, notes: [], selected: true, state: id ? 'warning' : 'ready', data: { ok: id === 2, pictures: [{ src: 'blob:p' + id, label: 'New' }] },
    }) as Row);
    await open(tool({ noun: 'file', check, needsList: () => false, warningsSelected: (row) => row.data.ok, action: (n, rows) => `Send ${n}: ${rows.map((r) => r.title).join('+')}` }));
    await submit();
    expect(text()).toContain('2 files selected.');
    expect(text()).toContain('Select all without a warning');
    expect(document.querySelectorAll('figure img')).toHaveLength(3);
    expect(button(/^Send 2: A\+Odd C$/)).toBeTruthy();
    await submit();
    expect(ran).toEqual(['A', 'Odd C']);
    expect(document.querySelector('figure')).toBeNull();
    expect(localStorage.getItem('backstage-history:Mod')).not.toContain('blob:');
  });

  it('has nothing to edit during a run, warns before leaving, and stops', async () => {
    let finish: any;
    work = () => new Promise((resolve) => { finish = resolve; });
    await checked('A\nB');
    await submit();
    expect(document.querySelectorAll('textarea, input')).toHaveLength(0);
    const leaving = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(leaving()).toBe(true);
    await click(/^Stop$/);
    finish({}); await settle();
    expect(ran).toEqual(['A']);
    expect(text()).toContain('You stopped it. 1 done, 1 not started.');
    expect(leaving()).toBe(false);
  });

  it('asks for the number above the limit, and for a reason when the tool wants one', async () => {
    await checked('A\nB', tool({ typedConfirmAbove: 1, needsReason: true }));
    expect(text()).toContain('Give a reason first');
    await submit();
    expect(ran).toEqual([]);
    const fields = () => Array.from(document.querySelectorAll('.bs-form input:not([type])')) as HTMLInputElement[];
    const put = async (i: number, v: string) => { fields()[i].value = v; fields()[i].dispatchEvent(new Event('input')); await settle(); };
    await put(0, 'why');
    // Enter in the reason must not start anything
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    fields()[0].dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(button(/^Edit 2/).disabled).toBe(true);
    await put(1, '3'); await submit();
    expect(ran).toEqual([]);
    await put(1, '2'); await submit();
    expect(ran).toEqual(['A', 'B']);
  });

  it('a dry run says so, and can be done for real afterwards', async () => {
    await checked('A');
    app.dry = true; await settle();
    expect(button(/^Dry run: Edit 1 pages$/)).toBeTruthy();
    await submit();
    expect(dryRuns).toEqual([false, true]);
    expect(text()).toContain('Test tool: Dry run: results');
    expect(button(/^Undo/)).toBeUndefined();
    await click(/^Copy report$/);
    expect(copied.split('\n')[0]).toBe('Dry run: nothing was changed');
    await click(/^Back to do it for real$/);
    await submit();
    expect(dryRuns).toEqual([false, true, false]);
    expect(ran).toEqual(['A', 'A']);
  });

  it('checks only unfinished pages again', async () => {
    work = async (row) => { if (row.title === 'B') throw new Error('No'); return {}; };
    await checked('A\nB');
    await submit();
    expect(text()).toContain('1 done, 1 failed');
    await click(/^Check 1 unfinished page again$/);
    expect(text()).toContain('Test tool: Check');
    expect(app.rows.map((r: Row) => r.title)).toEqual(['B']);
  });

  it('undoes backwards, with what each row needs', async () => {
    await checked('A\nB');
    await submit();
    await click(/^Undo 2 pages$/);
    expect(undone).toEqual(['B1', 'A1']);
    expect(text()).toContain('Undo: results');
    expect(button(/^Undo/)).toBeUndefined();
    await click(/^Start over$/);
    await click(/2 done/);
    expect(button(/^Undo/)).toBeUndefined();
  });

  it('never says undone when the undo could not start', async () => {
    let free = true;
    const locks = { request: async (_n: string, _o: object, f: any) => f(free ? {} : null) };
    await checked('A\nB', tool(), { locks });
    await submit();
    free = false;
    await click(/^Undo 2 pages$/);
    expect(undone).toEqual([]);
    expect(text()).toContain('Another tab is running a job');
    expect(text()).not.toContain('Undo: results');
    free = true;
    await click(/^Undo 2 pages$/);
    expect(undone).toEqual(['B1', 'A1']);
  });

  it('runs what was checked, not what the fields say by then', async () => {
    const used: any[] = [];
    let answer: any;
    const t = tool({ newForm: () => ({ what: 'Old' }), run: async (_r, f) => { used.push(f.what); return {}; } });
    const quick = t.check;
    t.check = (i, f, a) => new Promise((resolve) => { answer = () => resolve(quick(i, f, a)); });
    await checked('A', t);
    app.form.what = 'Good';
    answer(); await settle();
    await submit();
    expect(used).toEqual(['Old']);
  });

  it('can’t be started twice by a double click', async () => {
    let ready: any;
    await checked('A\nB', tool());
    const api = { dryRun: false, user: 'Mod' };
    const slow = new Promise((resolve) => { ready = () => resolve(api); });
    makeApi = () => slow as any;
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(button(/^Edit 2/).disabled).toBe(true);
    ready(); await settle();
    expect(ran).toEqual(['A', 'B']);
    expect(text()).not.toContain('Another tab');
  });

  it('can’t hide a run behind a check that was started too late', async () => {
    let ready: any;
    await checked('A\nB');
    makeApi = () => new Promise((resolve) => { ready = () => resolve({ dryRun: false, user: 'Mod' }); });
    let finish: any;
    work = () => new Promise((resolve) => { finish = resolve; });
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    app.step = 'choose'; await settle();   // as "Back to the list" did
    await app.check();
    ready(); await settle();
    expect(button(/^Stop$/)).toBeTruthy();
    expect(document.querySelector('fieldset')).toBeNull();
    await click(/^Stop$/);
    finish({}); await settle();
    expect(ran).toEqual(['A']);
  });

  it('locks the results while an undo is starting', async () => {
    await checked('A');
    await submit();
    let ready: any;
    makeApi = () => new Promise((resolve) => { ready = () => resolve({ dryRun: false, user: 'Mod' }); });
    button(/^Undo 1 page$/).click(); await settle();
    app.fresh(); await settle();
    expect(app.step).toBe('results');
    expect((document.querySelector('.backstage fieldset') as HTMLFieldSetElement).disabled).toBe(true);
    ready(); await settle();
    expect(text()).toContain('Undo: results');
  });

  it('selects only what it shows', async () => {
    await checked(Array.from({ length: 250 }, (_, i) => 'P' + i).join('\n'));
    const all = Array.from(document.querySelectorAll('label')).filter((l) => /^Select all/.test(l.textContent!))[0].querySelector('input')!;
    all.checked = false; all.dispatchEvent(new Event('change')); await settle();
    expect(app.picked).toHaveLength(50);
    expect(document.querySelectorAll('tbody tr')).toHaveLength(200);
  });

  it('forgets the typed number when other pages are ticked', async () => {
    await checked('A\nB\nC', tool({ typedConfirmAbove: 1 }));
    app.rows[2].selected = false; await settle();
    app.typed = '2'; await settle();
    expect(app.confirmProblem).toBe('');
    app.rows[0].selected = false; app.rows[2].selected = true; await settle();
    expect(app.confirmProblem).toBe('Type 2 to confirm');
  });

  it('shows the settings next to the button, and what went only partly', async () => {
    work = async () => ({ partial: ['Not protected'] });
    await checked('A');
    expect(text()).toContain('Words for the settings');
    await submit();
    expect(text()).toContain('1 done. 1 of them only partly');
    await click(/^Copy report$/);
    expect(copied).toBe('Done\tA\tNot protected');
  });

  it('does not load a list while it checks, so no second check can start', async () => {
    let answer: any;
    const loads: string[] = [];
    const t = tool({ check: () => new Promise((resolve) => { answer = () => resolve([]); }) });
    await checked('A', t, { titles: Object.assign({}, titles, { loadCategory: async (n: string) => { loads.push(n); return []; } }) });
    app.sourceText = 'X';
    await app.load();
    expect(loads).toEqual([]);
    expect(app.busy).toBe('Checking…');
    answer(); await settle();
  });

  it('does not tick pages again that were left out on purpose', async () => {
    // A tool that finds its pages itself, as a rename does
    const t = tool({ needsList: () => false, check: async () => ['A', 'X', 'F'].map((title, id) => ({ id, input: title, title, state: 'ready', notes: [], data: {}, selected: true }) as Row) });
    work = async (row) => { if (row.title === 'F') throw new Error('No'); return {}; };
    await open(t);
    await submit();
    app.rows[1].selected = false; await settle();
    await submit();
    await click(/^Check 1 unfinished page again$/);
    expect(app.picked.map((r: Row) => r.title)).toEqual(['F']);
  });

  it('keeps what an undo could not finish, so that it can be tried again', async () => {
    let first = true;
    const t = tool({ undo: async (row) => {
      undone.push(row.title + row.result!.undo!.n);
      if (first) { first = false; return { partial: ['one subpage'], undo: { n: 2 } }; }
      return {};
    } });
    await checked('A', t);
    await submit();
    await click(/^Undo 1 page$/);
    await click(/^Start over$/);
    await click(/1 done/);
    expect(text()).toContain('Undone only partly');
    await click(/^Undo 1 page$/);
    expect(undone).toEqual(['A1', 'A2']);
    await click(/^Start over$/);
    await click(/1 done/);
    expect(button(/^Undo/)).toBeUndefined();
  });

  it('counts down for a wait inside a row, and Stop ends it', async () => {
    const seen: number[] = [];
    let answer: any;
    const t = tool({ run: async (_row, _form, api) => { answer = await api.pause(60); return {}; } });
    await checked('A', t, { sleep: async () => { seen.push(app.wait); if (app.wait === 58) app.stop(); } });
    await submit();
    expect(seen).toEqual([60, 59, 58]);
    expect(answer).toBe(false);
    expect(app.wait).toBe(0);
  });

  it('leaves warnings unticked when the tool says so', async () => {
    await checked('Odd\nA', tool({ warningsSelected: false }));
    expect(app.picked.map((r: Row) => r.title)).toEqual(['A']);
    // Ticking all does not tick them either
    const all = Array.from(document.querySelectorAll('label')).filter((l) => /^Select all/.test(l.textContent!))[0].querySelector('input')!;
    for (const on of [false, true]) { all.checked = on; all.dispatchEvent(new Event('change')); await settle(); }
    expect(app.picked.map((r: Row) => r.title)).toEqual(['A']);
  });

  it('gets all warnings ticked in two clicks, but only once they are shown alone', async () => {
    await checked('Odd\nA\nOdd 2', tool({ warningsSelected: false }));
    expect(app.picked.map((r: Row) => r.title)).toEqual(['A']);
    await click(/^Show the 2 with a warning$/);
    expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(button(/^Show the 2 with a warning$/)).toBeFalsy();
    const all = Array.from(document.querySelectorAll('label')).filter((l) => /^Select all shown/.test(l.textContent!))[0].querySelector('input')!;
    all.checked = true; all.dispatchEvent(new Event('change')); await settle();
    expect(app.picked.map((r: Row) => r.title)).toEqual(['Odd', 'A', 'Odd 2']);
  });

  it('shows HTML from a list or an error as text', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    work = async () => { throw new Error(evil); };
    await checked(evil);
    await submit();
    expect(document.querySelector('img')).toBeNull();
    expect(text().split(evil).length - 1).toBe(2);
  });

  it('copies one line per page', async () => {
    work = async (row) => { if (row.title === 'B') throw new Error('No'); return {}; };
    await checked('A\nB');
    await submit();
    await click(/^Copy report$/);
    expect(copied).toBe('Done\tA\nFailed\tB\tNo');
  });

  it('announces every tenth of the way', async () => {
    const said = new Set<string>();
    await checked(Array.from({ length: 100 }, (_, i) => 'P' + i).join('\n'));
    app.$watch('spoken', (s: string) => said.add(s), { flush: 'sync' });
    await submit(); await settle(); await settle(); await settle(); await settle(); await settle(); await settle(); await settle(); await settle();
    expect(ran).toHaveLength(100);
    expect(said.size).toBeLessThan(15);
  });

  it('does not start while another tab runs', async () => {
    await checked('A', tool(), { locks: { request: (_n: string, _o: object, f: any) => f(null) } });
    await submit();
    expect(ran).toEqual([]);
    expect(text()).toContain('Another tab is running a job');
  });

  it('closes a broken tool and still lists the others', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try { await open([tool({ fields: { setup() { throw new Error('oops'); }, template: '<p/>' } }), tool({ id: 'u', label: 'Other' })]); } catch (_e) { /* Vue passes it on in tests */ }
    await settle();
    expect(text()).toContain('This tool ran into a problem and was closed: oops');
    expect(text()).toContain('Other');
    warn.mockRestore(); error.mockRestore();
  });

  it('goes on with a run that was cut off', async () => {
    createHistory(localStorage, 'Mod').save({ id: 'x', tool: 't', started: new Date().toISOString(), dryRun: false, rows: [
      { id: 0, input: 'A', title: 'A', state: 'done', notes: [], selected: true, data: {} },
      { id: 1, input: 'B', title: 'B', state: 'running', notes: [], selected: true, data: {} },
    ] });
    await open(tool());
    await click(/1 done, 1 unknown/);
    await click(/^Check 1 unfinished page again$/);
    expect(app.rows.map((r: Row) => r.title)).toEqual(['B']);
  });
});
