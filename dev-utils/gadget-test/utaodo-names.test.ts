import {
  addChanges, afterSaving, clean, conflicts, fieldsOf, parseChanges, parseNames, summaryOf, toText, withChanges, type Change, type Fields, type Names,
} from '../../src/gadgets/contents/UtaodoNames/names.ts';

const names: Names = {
  singers: { 5: { name: 'Arare', article: 'Sou' }, 12: { name: 'Nah' } },
  videos: { sm9: { title: 'Song' }, sm10: { name: 'Gone', title: 'Old' } },
};
const row = { video: 'sm9', user: '5' };
const at = (r = row): Fields => fieldsOf(names, r);
const add = (after: Fields, r = row, old: Change[] = []): Change[] => addChanges(old, r, fieldsOf(withChanges(names, old), r), after, 'あられ', 'Page');
const withChange = (n: Names, r: typeof row, _before: Fields, after: Fields): Names => withChanges(n, add(after, r));

describe('reading', () => {
  it('names by account, titles by video', () => {
    expect(at()).toEqual({ name: 'Arare', article: 'Sou', title: 'Song' });
    expect(at({ video: 'sm1', user: '12' })).toEqual({ name: 'Nah', article: '', title: '' });
  });
  it('a row without an account: everything by video', () => expect(at({ video: 'sm10', user: '' })).toEqual({ name: 'Gone', article: '', title: 'Old' }));
  it('a video entry never names somebody with an account', () => expect(at({ video: 'sm10', user: '99' }).name).toBe(''));
  it('no surprises from object internals', () => expect(at({ video: 'constructor', user: '__proto__' })).toEqual({ name: '', article: '', title: '' }));
  it('empty lists as MediaWiki may write them', () => expect(parseNames('{"singers":[],"videos":{}}')).toEqual({ singers: {}, videos: {} }));
  it.each(['', '[]', 'null', '{"singers":'])('refuses %j instead of starting anew', (text) => expect(() => parseNames(text)).toThrow());
});

describe('changing', () => {
  it('touches only what was changed', () => {
    const out = withChange(names, row, at(), { ...at(), title: 'New' });
    expect(out.videos.sm9).toEqual({ title: 'New' });
    expect(out.singers).toBe(names.singers);
    expect(names.videos.sm9.title).toBe('Song');
  });
  it('empty removes, and an empty entry goes', () => {
    expect(withChange(names, row, at(), { name: 'Arare', article: '', title: '' })).toMatchObject({ singers: { 5: { name: 'Arare' } } });
    expect(withChange(names, row, at(), { name: '', article: '', title: '' })).toEqual({ singers: { 12: { name: 'Nah' } }, videos: { sm10: names.videos.sm10 } });
  });
  it('without an account the name goes to the video, next to its title', () => {
    const r = { video: 'sm10', user: '' };
    expect(withChange(names, r, at(r), { name: 'New', article: '', title: 'T' }).videos.sm10).toEqual({ name: 'New', title: 'T' });
  });
  it('somebody else changed the same field', () => {
    const theirs = withChanges(names, add({ ...at(), name: 'Theirs' }));
    const mine = add({ ...at(), name: 'Mine', title: 'Mine' });
    const clash = conflicts(theirs, mine);
    expect(clash).toEqual([expect.objectContaining({ id: '5', key: 'name', before: 'Theirs', after: 'Mine' })]);
    expect(conflicts(theirs, [clash[0], mine[1]])).toEqual([]);
  });
  it('somebody else changed another field, or to the same value', () => {
    const theirs = withChanges(names, add({ ...at(), name: 'Theirs' }));
    const title = add({ ...at(), title: 'Mine' });
    expect(conflicts(theirs, title)).toEqual([]);
    expect(withChanges(theirs, title)).toMatchObject({ singers: { 5: { name: 'Theirs' } }, videos: { sm9: { title: 'Mine' } } });
    expect(conflicts(theirs, add({ ...at(), name: 'Theirs' }))).toEqual([]);
  });
});

describe('collecting', () => {
  it('several rows, one change for each value', () => {
    let all = add({ ...at(), name: 'A' });
    all = add({ name: 'B', article: 'Sou', title: 'T' }, row, all);
    all = add({ name: 'Na', article: '', title: '' }, { video: 'sm1', user: '12' }, all);
    expect(all.map((c) => [c.id, c.key, c.before, c.after])).toEqual([['5', 'name', 'Arare', 'B'], ['sm9', 'title', 'Song', 'T'], ['12', 'name', 'Nah', 'Na']]);
    expect(withChanges(names, all).singers).toEqual({ 5: { name: 'B', article: 'Sou' }, 12: { name: 'Na' } });
  });
  it('back to the saved value is no change', () => expect(add(at(), row, add({ ...at(), name: 'A' }))).toEqual([]));
  it('changed again while saving: that is still to save', () => {
    const done = add({ ...at(), name: 'A', title: 'T' });
    const now = add({ ...at(), name: 'B', title: 'T' }, row, done);
    expect(afterSaving(now, done).map((c) => [c.key, c.before, c.after])).toEqual([['name', 'A', 'B']]);
  });
  it('kept in the browser: only what looks right comes back', () => {
    const all = add({ ...at(), name: 'A', title: 'T' });
    expect(parseChanges(JSON.stringify(all))).toEqual(all);
    const [change] = all;
    expect(parseChanges(JSON.stringify([null, { ...change, id: '__proto__' }, { ...change, list: 'x' }, { ...change, key: 'title' }, { ...change, after: 1 }]))).toEqual([]);
    expect([null, '{', '{}'].map(parseChanges)).toEqual([[], [], []]);
  });
  it('the summary names what fits', () => {
    const all = add({ ...at(), name: 'A', title: '' });
    expect(summaryOf(all)).toBe('Utaodo Collection, あられ: name "A"; あられ: title of sm9 removed');
    const many = Array.from({ length: 80 }, (_, i) => ({ ...all[0], id: String(i) }));
    expect(summaryOf(many).length).toBeLessThan(480);
    expect(summaryOf(many)).toMatch(/; and \d+ more$/);
    expect(summaryOf([{ ...all[0], after: 'x'.repeat(500) }])).toBe('Utaodo Collection, 1 change');
  });
});

describe('writing', () => {
  it('comes back the same, sorted by number, unknown parts kept', () => {
    const text = toText({ ...names, note: 'x' } as any);
    expect(parseNames(text)).toEqual({ ...names, note: 'x' });
    expect(text.indexOf('"sm9"')).toBeLessThan(text.indexOf('"sm10"'));
    expect(toText({ singers: {}, videos: {} })).toBe('{\n\t"singers": {},\n\t"videos": {}\n}');
  });
  it('one line, no control characters', () => expect(clean(' か\u3099\n x\u0007\u200b ')).toBe('が x'));
});
