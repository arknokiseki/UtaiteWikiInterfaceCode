/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistPaste.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditPanel.ts');
  g.SonglistCRUDApi = { PLACE_FIRST: '__first__', identity: (s: any) => s.title };
});

function setup() {
  document.body.innerHTML = '';
  const m = g.SonglistEditModel.createModel([
    { title: 'A', youtube_id: 'N2oCvXq3rOc', upload_date: '2020-05-05', is_original: false },
    { title: 'B', upload_date: '2020-05-05' },
  ]);
  const calls: any[] = [];
  g.SonglistEditPanel.open({
    model: m, key: 'b0',
    setValue: (k: string, f: string, v: any) => { m.set(k, f, v); calls.push([f, v]); },
    onChange: () => undefined, onRevert: () => undefined, onDelete: () => undefined,
  });
  return { m, calls, panel: document.querySelector('.sle-panel') as HTMLElement };
}

describe('SonglistEditPanel', () => {
  it('shows the song title as text', () => {
    const { panel } = setup();
    expect(panel.querySelector('.sle-panel-head b')!.textContent).toBe('A');
  });

  it('sets a flag from its checkbox', () => {
    const { panel, calls } = setup();
    const cb = panel.querySelector('[data-field="is_original"] input') as HTMLInputElement;
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    expect(calls).toContainEqual(['is_original', true]);
  });

  it('sets sites from the checkboxes', () => {
    const { panel, calls } = setup();
    const yt = panel.querySelector('[data-field="deleted_sites"] input[value="yt"]') as HTMLInputElement;
    yt.checked = true;
    yt.dispatchEvent(new Event('change', { bubbles: true }));
    expect(calls).toContainEqual(['deleted_sites', ['yt']]);
  });

  it('reads a Bilibili URL as its ID', () => {
    const { panel, calls } = setup();
    const input = panel.querySelector('[data-field="bilibili_id"] input') as HTMLInputElement;
    input.value = 'https://www.bilibili.com/video/BV1xx411c7mD/';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(calls).toContainEqual(['bilibili_id', 'BV1xx411c7mD']);
  });

  it('offers same-day songs for placement', () => {
    const { panel, m } = setup();
    const sel = panel.querySelector('[data-field="placement"] select') as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(['Keep the current order', 'First of the day', 'After: B']);
    sel.value = 'B';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.placements()).toEqual({ b0: 'B' });
  });

  it('closes on Escape', () => {
    const { panel } = setup();
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.sle-panel')).toBeNull();
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistEditPanel focus', () => {
  it('starts at the field it was opened for', () => {
    const { m } = setup();
    g.SonglistEditPanel.open({ model: m, key: 'b0', focus: 'deleted_sites', setValue() {}, onChange() {}, onRevert() {}, onDelete() {} });
    expect((document.activeElement as HTMLElement).closest('.sle-field')!.getAttribute('data-field')).toBe('deleted_sites');
  });
});
