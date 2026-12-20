/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

// Loaded at module scope: the it.each table below calls draft() while the
// describe block is collected, which is before any beforeAll runs.
require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
require('../../src/gadgets/contents/SonglistEdit/SonglistEditDraft.ts');

const D = () => g.SonglistEditDraft;
const S = () => g.SonglistSchema;
const PAGE = 'Rinu/Songs/songs.json';

const draft = () => ({
  v: 1,
  baseTimestamp: '2026-12-17T00:00:00Z',
  changed: [{ base: { title: 'Your', youtube_id: 'Xq81mPzz0aA' }, fields: { title: 'Yours' }, deleted: false, place: null }],
  added: [{ row: { ...S().blankEntry(), title: 'New' }, place: null }],
});

beforeEach(() => localStorage.clear());

describe('SonglistEditDraft', () => {
  it('round-trips a draft', () => {
    expect(D().save(PAGE, draft())).toBe(true);
    const out = D().load(PAGE, S());
    expect(out.bad).toBe(false);
    expect(out.draft.changed[0].fields.title).toBe('Yours');
    expect(out.draft.added[0].row.title).toBe('New');
  });

  it('removes the key for an empty draft', () => {
    D().save(PAGE, draft());
    D().save(PAGE, { v: 1, baseTimestamp: null, changed: [], added: [] });
    expect(localStorage.getItem('songlist-draft:' + PAGE)).toBeNull();
  });

  it('keeps hostile strings as plain strings', () => {
    const d = draft();
    d.changed[0].fields.title = '<img src=x onerror=alert(1)>';
    D().save(PAGE, d);
    expect(D().load(PAGE, S()).draft.changed[0].fields.title).toBe('<img src=x onerror=alert(1)>');
  });

  it.each([
    ['malformed JSON', '{oops'],
    ['wrong version', JSON.stringify({ ...draft(), v: 2 })],
    ['unknown field', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { evil: 1 } }] })],
    ['read-only field', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { sort_index: 3 } }] })],
    ['object where a string belongs', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { title: { x: 1 } } }] })],
    ['non-array list', JSON.stringify({ ...draft(), changed: [{ base: {}, fields: { featured_artists: 'Rui' } }] })],
  ])('drops a draft with %s', (_name, text) => {
    localStorage.setItem('songlist-draft:' + PAGE, text);
    expect(D().load(PAGE, S())).toEqual({ draft: null, bad: true });
  });

  it('reports a failed save', () => {
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(D().save(PAGE, draft())).toBe(false);
    spy.mockRestore();
  });

  it('debounces saves', () => {
    jest.useFakeTimers();
    const results: boolean[] = [];
    const get = jest.fn(() => draft());
    const saver = D().createSaver(PAGE, get, (ok: boolean) => results.push(ok), 500);
    saver.schedule(); saver.schedule(); saver.schedule();
    jest.advanceTimersByTime(499);
    expect(get).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(results).toEqual([true]);
    jest.useRealTimers();
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};
