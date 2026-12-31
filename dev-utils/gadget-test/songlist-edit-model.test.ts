/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
});

const M = () => g.SonglistEditModel;

function base() {
  return [
    { title: 'Kilmer', youtube_id: 'N2oCvXq3rOc', upload_date: '2020-05-05', featured_artists: [] },
    { title: 'Your', youtube_id: 'Xq81mPzz0aA', upload_date: '2020-07-26', featured_artists: ['[[Rui]]'] },
    { title: 'KING', youtube_id: 'cm3xEe8bWv8', upload_date: '2020-08-04', featured_artists: [] },
  ];
}

describe('SonglistEditModel state', () => {
  it('starts clean', () => {
    const m = M().createModel(base());
    expect(m.isDirty()).toBe(false);
    expect(m.status('b0')).toBe('same');
  });

  it('marks a changed field and clears it when set back', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    expect(m.status('b1')).toBe('changed');
    expect(m.changedFields('b1')).toEqual(['featured_artists']);
    m.set('b1', 'featured_artists', ['[[Rui]]']);
    expect(m.status('b1')).toBe('same');
  });

  it('puts new rows first and drops them entirely when removed', () => {
    const m = M().createModel(base());
    const k = m.addRow({ title: 'New' });
    expect(m.list()[0].key).toBe(k);
    expect(m.status(k)).toBe('new');
    m.remove(k);
    expect(m.get(k)).toBeNull();
    expect(m.isDirty()).toBe(false);
  });

  it('strikes through a removed song until restored', () => {
    const m = M().createModel(base());
    m.remove('b2');
    expect(m.status('b2')).toBe('deleted');
    m.restore('b2');
    expect(m.status('b2')).toBe('same');
  });

  it('reverts a row', () => {
    const m = M().createModel(base());
    m.set('b0', 'title', 'Kilmerr');
    m.setPlacement('b0', '__first__');
    m.revertRow('b0');
    expect(m.status('b0')).toBe('same');
    expect(m.placements()).toEqual({});
  });

  it('counts a placement-only change as changed', () => {
    const m = M().createModel(base());
    m.setPlacement('b0', '__first__');
    expect(m.status('b0')).toBe('changed');
  });

  it('keeps cell errors with their level', () => {
    const m = M().createModel(base());
    m.setError('b0', 'youtube_id', 'bad', 'error');
    m.setError('b0', 'upload_date', 'odd', 'warning');
    expect(m.errorOf('b0', 'youtube_id')).toEqual({ message: 'bad', level: 'error' });
    expect(m.allErrors()).toHaveLength(2);
    m.setError('b0', 'youtube_id', null);
    expect(m.errorOf('b0', 'youtube_id')).toBeNull();
  });

  it('builds the edit summary', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    m.addRow({ title: 'New' });
    m.remove('b2');
    expect(m.summary()).toBe('[SonglistCRUD] 1 added, 1 changed, 1 deleted (New, Your, KING)');
  });

  it('marks a title cut short in the summary', () => {
    const m = M().createModel(base());
    m.addRow({ title: 'Watashi ga Ashita Shinu nara/Kitani Tatsuya' });
    expect(m.summary()).toBe('[SonglistCRUD] 1 added (Watashi ga Ashita Shinu nara/Kitani Tat…)');
  });

  it('notifies listeners on changes', () => {
    const m = M().createModel(base());
    const fn = jest.fn();
    const off = m.on(fn);
    m.set('b0', 'title', 'x');
    off();
    m.set('b0', 'title', 'y');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('SonglistEditModel drafts', () => {
  it('round-trips through a draft onto a fresh model', () => {
    const m = M().createModel(base());
    m.set('b1', 'title', 'Your (re)');
    m.remove('b2');
    m.addRow({ title: 'A' });
    m.addRow({ title: 'B' });
    const d = JSON.parse(JSON.stringify(m.toDraft('2026-12-17T00:00:00Z')));
    const m2 = M().createModel(base());
    expect(m2.applyDraft(d)).toEqual([]);
    expect(m2.get('b1').cur.title).toBe('Your (re)');
    expect(m2.status('b2')).toBe('deleted');
    expect(m2.list().slice(0, 2).map((r: any) => r.cur.title)).toEqual(['B', 'A']);
  });

  it('finds songs by fingerprint when the file was reordered', () => {
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const d = m.toDraft(null);
    const reordered = base().reverse().map((s: any) => ({ ...s, extra: 1 }));
    const m2 = M().createModel(reordered);
    expect(m2.applyDraft(d)).toEqual([]);
    expect(m2.get('b2').cur.niconico_id).toBe('sm1');
  });

  it('reports songs it cannot find', () => {
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const d = m.toDraft(null);
    const m2 = M().createModel(base().slice(1));
    expect(m2.applyDraft(d)).toHaveLength(1);
  });
});

describe('SonglistEditModel merge', () => {
  const merge = (m: any, theirs: any[], res: any = {}, place?: any) => M().merge(m, theirs, res, place);

  it('does not add a new row that is already on the wiki', () => {
    const m = M().createModel(base());
    m.addRow({ title: 'New', youtube_id: 'aaaaaaaaaaa', upload_date: '2021-01-01' });
    // Saved rows gain sort_index, and order when placed; key order can differ.
    const theirs = [...base(), { sort_index: 9, order: 1, upload_date: '2021-01-01', title: 'New', youtube_id: 'aaaaaaaaaaa' }];
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([]);
    expect(out.songs).toEqual(theirs);
  });

  it('still adds a row that differs in any field, and each of two equal new rows', () => {
    const m = M().createModel(base());
    m.addRow({ title: 'New', version: 'v2' });
    expect(merge(m, [...base(), { title: 'New', version: null }]).songs).toHaveLength(5);
    const m2 = M().createModel(base());
    m2.addRow({ title: 'New' });
    m2.addRow({ title: 'New' });
    expect(merge(m2, [...base(), { title: 'New' }]).songs).toHaveLength(5);
  });

  it('merges changes to different songs', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    const theirs = base();
    theirs[2].title = 'KING!';
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([]);
    expect(out.songs[1].featured_artists).toEqual(['[[Rui]]', '[[Hima72]]']);
    expect(out.songs[2].title).toBe('KING!');
  });

  it('keeps their change to another field of the same song', () => {
    const m = M().createModel(base());
    m.set('b1', 'niconico_id', 'sm9');
    const theirs = base();
    theirs[1].featured_artists = ['[[Rui]]', '[[LAN]]'];
    theirs[1].title = 'Your';
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([]);
    expect(out.songs[1]).toMatchObject({ niconico_id: 'sm9', featured_artists: ['[[Rui]]', '[[LAN]]'] });
  });

  it('flags the same field changed on both sides', () => {
    const m = M().createModel(base());
    m.set('b1', 'featured_artists', ['[[Rui]]', '[[Hima72]]']);
    const theirs = base();
    theirs[1].featured_artists = ['[[Rui]]', '[[LAN]]'];
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([expect.objectContaining({ id: 'b1:featured_artists', kind: 'field' })]);
    expect(merge(m, theirs, { 'b1:featured_artists': 'mine' }).songs[1].featured_artists)
      .toEqual(['[[Rui]]', '[[Hima72]]']);
    expect(merge(m, theirs, { 'b1:featured_artists': 'theirs' }).songs[1].featured_artists)
      .toEqual(['[[Rui]]', '[[LAN]]']);
  });

  it('does not flag the same change made on both sides', () => {
    const m = M().createModel(base());
    m.set('b1', 'title', 'Yours');
    const theirs = base();
    theirs[1].title = 'Yours';
    expect(merge(m, theirs).conflicts).toEqual([]);
  });

  it('flags a song they removed that I changed', () => {
    const m = M().createModel(base());
    m.set('b1', 'title', 'Yours');
    const theirs = [base()[0], base()[2]];
    expect(merge(m, theirs).conflicts).toEqual([expect.objectContaining({ id: 'b1:gone' })]);
    const kept = merge(m, theirs, { 'b1:gone': 'mine' }).songs;
    expect(kept.map((s: any) => s.title)).toEqual(['Kilmer', 'KING', 'Yours']);
  });

  it('deletes an untouched song and flags a song they changed', () => {
    const m = M().createModel(base());
    m.remove('b0');
    m.remove('b2');
    const theirs = base();
    // A field outside the fingerprint, so the song is still recognised.
    theirs[2].featured_artists = ['[[LAN]]'];
    const out = merge(m, theirs);
    expect(out.conflicts).toEqual([expect.objectContaining({ id: 'b2:deleted' })]);
    const res = merge(m, theirs, { 'b2:deleted': 'theirs' });
    expect(res.songs.map((s: any) => s.title)).toEqual(['Your', 'KING']);
  });

  it('appends new rows and applies placements through the callback', () => {
    const m = M().createModel(base());
    const k = m.addRow({ title: 'New', upload_date: '2020-05-05' });
    m.setPlacement(k, '__first__');
    const place = jest.fn(() => true);
    const out = merge(m, base(), {}, place);
    expect(out.songs[3].title).toBe('New');
    expect(place).toHaveBeenCalledWith(out.songs, out.songs[3], '__first__');
  });

  it('reports a placement whose target is gone', () => {
    const m = M().createModel(base());
    m.setPlacement('b0', 'x');
    const out = merge(m, base(), {}, () => false);
    expect(out.lostPlacements).toEqual(['b0']);
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistEditModel custom summary', () => {
  const summaryOf = (text: string) => {
    const m = M().createModel([{ title: 'Kilmer' }]);
    m.set('b0', 'version', 'acoustic');
    m.setSummary(text);
    return m.summary();
  };
  const DEFAULT = '[SonglistCRUD] 1 changed (Kilmer)';

  it('uses the text, always behind the tool tag', () => {
    expect(summaryOf('fix the VW link')).toBe('[SonglistCRUD] fix the VW link');
  });
  it.each(['', '   ', '\n\t', '\u202E'])('falls back to the default for %j', (text) => {
    expect(summaryOf(text)).toBe(DEFAULT);
  });
  it('gives the default without the tag, for the text box', () => {
    const m = M().createModel([{ title: 'Kilmer' }]);
    m.set('b0', 'version', 'acoustic');
    m.setSummary('mine');
    expect(m.defaultSummary()).toBe('1 changed (Kilmer)');
  });
  it('turns line breaks and control characters into one space', () => {
    expect(summaryOf('a\r\nb\u0000c\u2028d')).toBe('[SonglistCRUD] a b c d');
  });
  it('drops the marks that turn text around', () => {
    expect(summaryOf('ab\u202Ecd\u2066e')).toBe('[SonglistCRUD] abcde');
  });
  it('drops half an emoji, which could not be sent', () => {
    expect(summaryOf('ok \uD83D')).toBe('[SonglistCRUD] ok');
  });
  it('stays within the 500 characters the wiki stores', () => {
    const out = summaryOf('🎵'.repeat(600));
    expect(Array.from(out)).toHaveLength(500);
    expect(() => encodeURIComponent(out)).not.toThrow();
  });
  it('leaves HTML as it was typed: it is only ever shown as text', () => {
    expect(summaryOf('<img src=x onerror=alert(1)>')).toBe('[SonglistCRUD] <img src=x onerror=alert(1)>');
  });
});
