/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  g.mediaWiki = { util: { getUrl: (t: string) => '/wiki/' + String(t).replace(/ /g, '_') }, config: { get: () => 'X' } };
  g.jQuery = () => ({ on: () => undefined });
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistPaste.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditGrid.ts');
});

function setup(songs?: any[]) {
  document.body.innerHTML = '<div id="c"></div>';
  const m = g.SonglistEditModel.createModel(songs || [
    { title: 'Kilmer', youtube_id: 'N2oCvXq3rOc', song_type: 'cover', upload_date: '2020-05-05' },
    { title: 'Your', youtube_id: 'Xq81mPzz0aA', song_type: 'cover', upload_date: '2020-07-26' },
    { title: 'Ori', song_type: 'original', is_original: true, upload_date: '2021-01-01' },
  ]);
  const actions: any[] = [];
  const grid = g.SonglistEditGrid.createGrid(document.getElementById('c'), {
    model: m, years: ['2020', '2021'], names: ['[[Rui]]'],
    blockers: () => g.SonglistEditCommit.blockers(m),
    notify: () => undefined,
    onAction: (a: string, k?: string, f?: string) => actions.push(f ? [a, k, f] : [a, k]),
  });
  return { m, grid, actions, c: document.getElementById('c') as HTMLElement };
}

const cell = (c: HTMLElement, key: string, field: string) =>
  c.querySelector(`tr[data-key="${key}"] td[data-field="${field}"]`) as HTMLElement;

function edit(c: HTMLElement, key: string, field: string, value: string, keyName = 'Enter') {
  (cell(c, key, field).querySelector('.sle-cell') as HTMLElement).focus();
  const input = cell(c, key, field).querySelector('.sle-input') as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true }));
}

describe('SonglistEditGrid', () => {
  it('draws every song', () => {
    const { c } = setup();
    expect(c.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('escapes hostile titles', () => {
    const { c } = setup([{ title: '<img src=x onerror=alert(1)>', upload_date: '2020-01-01' }]);
    expect(c.querySelector('tbody img')).toBeNull();
    expect(cell(c, 'b0', 'title').textContent).toContain('<img');
  });

  it('shows artists as List view does', () => {
    const { c } = setup([{ title: 'A', featured_artists: ['{{feat|Kaen}}', '{{Wp|Chata}}'], upload_date: '2020-01-01' }]);
    const chips = Array.from(cell(c, 'b0', 'featured_artists').querySelectorAll('.sle-chip')).map((x) => x.textContent);
    expect(chips).toEqual(['Kaen', 'Chata']);
  });

  it('opens an input on focus and saves on Enter', () => {
    const { c, m } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    expect(m.get('b0').cur.title).toBe('Kilmer!');
    expect(c.querySelector('tr[data-key="b0"]')!.className).toContain('sle-row--changed');
    expect(cell(c, 'b0', 'title').querySelector('.sle-input')).toBeNull();
  });

  it('restores the cell on Escape', () => {
    const { c, m } = setup();
    edit(c, 'b0', 'title', 'nope', 'Escape');
    expect(m.get('b0').cur.title).toBe('Kilmer');
  });

  it('keeps just the ID when a URL is typed in an ID cell', () => {
    const { c, m } = setup();
    edit(c, 'b1', 'youtube_id', 'https://youtu.be/cm3xEe8bWv8');
    expect(m.get('b1').cur.youtube_id).toBe('cm3xEe8bWv8');
  });

  it('flags an invalid ID', () => {
    const { c } = setup();
    edit(c, 'b1', 'youtube_id', '}}{{evil');
    expect(cell(c, 'b1', 'youtube_id').classList.contains('sle-td--error')).toBe(true);
  });

  it('does not re-sort while editing', () => {
    const { c } = setup();
    (c.querySelector('.sle-sort[data-sort="title"]') as HTMLElement).click();
    const order = () => Array.from(c.querySelectorAll('tbody tr')).map((tr: any) => tr.dataset.key);
    const before = order();
    edit(c, 'b0', 'title', 'AAA first?');
    expect(order()).toEqual(before);
  });

  it('clears the selection when a filter changes', () => {
    const { c } = setup();
    const box = c.querySelector('tr[data-key="b0"] .sle-sel input') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect((c.querySelector('.sle-bulk') as HTMLElement).hidden).toBe(false);
    (c.querySelector('.sltb-chip[data-type="original"]') as HTMLElement).click();
    expect((c.querySelector('.sle-bulk') as HTMLElement).hidden).toBe(true);
  });

  it('counts changes hidden by the filter', () => {
    const { c } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    (c.querySelector('.sltb-chip[data-type="original"]') as HTMLElement).click();
    expect(c.querySelector('.sle-commitbar-text')!.textContent).toContain('1 hidden by the current filter');
  });

  it('says how many songs the filter shows', () => {
    const { c } = setup();
    const count = () => c.querySelector('.sle-count')!.textContent;
    const chip = (type: string) => (c.querySelector(`.sltb-chip[data-type="${type}"]`) as HTMLElement).click();
    expect(count()).toBe('3 songs');
    (c.querySelector('.sle-btn-add') as HTMLElement).click();
    chip('original');   // the new, unsaved row still shows but is not counted
    expect(count()).toBe('1 of 3 songs');
    chip('stream');
    expect(count()).toBe('0 of 3 songs');
    chip('all');
    expect(count()).toBe('3 songs');
  });

  it('says so when no song matches, and clears the filters', () => {
    const { c } = setup();
    const empty = c.querySelector('.sle-empty') as HTMLElement;
    expect(empty.hidden).toBe(true);
    (c.querySelector('.sltb-chip[data-type="stream"]') as HTMLElement).click();
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toContain('No matching songs');
    (empty.querySelector('button') as HTMLElement).click();
    expect(empty.hidden).toBe(true);
    expect(c.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('says when the list has no songs, until one is added', () => {
    const { c } = setup([]);
    const empty = c.querySelector('.sle-empty') as HTMLElement;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toContain('No songs yet');
    expect(empty.querySelector('button')!.hidden).toBe(true);
    (c.querySelector('.sle-btn-add') as HTMLElement).click();
    expect(empty.hidden).toBe(true);
  });

  it('adds a row at the top with today\'s date', () => {
    const { c, m } = setup();
    (c.querySelector('.sle-btn-add') as HTMLElement).click();
    const first = c.querySelector('tbody tr') as HTMLElement;
    expect(m.status(first.dataset.key)).toBe('new');
    expect(m.get(first.dataset.key).cur.upload_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('marks deleted only where the song has that site', () => {
    const { c, m } = setup();
    ['b0', 'b2'].forEach((k) => {
      const box = c.querySelector(`tr[data-key="${k}"] .sle-sel input`) as HTMLInputElement;
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const sel = c.querySelector('.sle-bulk-select[data-action="deleted"]') as HTMLSelectElement;
    sel.value = 'yt';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.get('b0').cur.deleted_sites).toEqual(['yt']);
    expect(m.get('b2').cur.deleted_sites).toBeUndefined();
  });

  it('strikes deleted rows and restores them', () => {
    const { c, m } = setup();
    const box = c.querySelector('tr[data-key="b1"] .sle-sel input') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    (c.querySelector('.sle-bulk .sle-btn--danger') as HTMLElement).click();
    expect(m.status('b1')).toBe('deleted');
    (c.querySelector('tr[data-key="b1"] .sle-restore-btn') as HTMLElement).click();
    expect(m.status('b1')).toBe('same');
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistEditGrid focusCell', () => {
  it('opens the details at a field that has no column', () => {
    const { grid, actions } = setup();
    grid.focusCell('b0', 'deleted_sites', false);
    expect(actions).toEqual([['details', 'b0', 'deleted_sites']]);
  });
});

describe('SonglistEditGrid summary box', () => {
  const box = (c: HTMLElement) => c.querySelector('.sle-summary') as HTMLInputElement;
  const type = (c: HTMLElement, text: string) => {
    box(c).focus();
    box(c).value = text;
    box(c).dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('starts with the default summary and follows the changes', () => {
    const { c } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    expect(box(c).value).toBe('1 changed (Kilmer!)');
    edit(c, 'b2', 'title', 'Ori!');
    expect(box(c).value).toBe('2 changed (Kilmer!, Ori!)');
  });
  it('keeps what the editor typed when more songs change', () => {
    const { c, m } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    type(c, 'typo fixes');
    edit(c, 'b1', 'title', 'Your!');
    expect(box(c).value).toBe('typo fixes');
    expect(m.summary()).toBe('[SonglistCRUD] typo fixes');
  });
  it('stays empty while the editor is in it, then shows the default again', () => {
    const { c, m, grid } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    type(c, '');
    grid.setDraftState(true);
    expect(box(c).value).toBe('');
    box(c).blur();
    expect(box(c).value).toBe('1 changed (Kilmer!)');
    expect(m.summary()).toBe('[SonglistCRUD] 1 changed (Kilmer!)');
  });
  it('updates an untouched default even when the box has the focus', () => {
    const { c, m, grid } = setup();
    edit(c, 'b0', 'title', 'Kilmer!');
    box(c).focus();
    m.set('b1', 'title', 'Your!');
    grid.setDraftState(true);
    expect(box(c).value).toBe('2 changed (Kilmer!, Your!)');
  });
  it('shows a hostile title or text as plain text', () => {
    const { c } = setup();
    edit(c, 'b0', 'title', '"><img src=x onerror=alert(1)>');
    expect(box(c).value).toContain('"><img');
    type(c, '"><script>alert(1)</script>');
    expect(c.querySelector('.sle-commitbar img, .sle-commitbar script')).toBeNull();
  });
  it('has a name for screen readers and a length limit', () => {
    const { c } = setup();
    expect(box(c).getAttribute('aria-label')).toBe('Edit summary');
    expect(box(c).maxLength).toBe(485);
  });
});
