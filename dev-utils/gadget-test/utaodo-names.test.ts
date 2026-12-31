import { Changed, clean, fieldsOf, parseNames, toText, withChange, type Fields, type Names } from '../../src/gadgets/contents/UtaodoNames/names.ts';

const names: Names = {
  singers: { 5: { name: 'Arare', article: 'Sou' }, 12: { name: 'Nah' } },
  videos: { sm9: { title: 'Song' }, sm10: { name: 'Gone', title: 'Old' } },
};
const row = { video: 'sm9', user: '5' };
const at = (r = row): Fields => fieldsOf(names, r);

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
    const theirs = withChange(names, row, at(), { ...at(), name: 'Theirs' });
    expect(() => withChange(theirs, row, at(), { ...at(), name: 'Mine' })).toThrow(Changed);
    try { withChange(theirs, row, at(), { ...at(), name: 'Mine' }); } catch (e) { expect((e as Changed).theirs.name).toBe('Theirs'); }
  });
  it('somebody else changed another field, or to the same value', () => {
    const theirs = withChange(names, row, at(), { ...at(), name: 'Theirs' });
    expect(withChange(theirs, row, at(), { ...at(), title: 'Mine' })).toMatchObject({ singers: { 5: { name: 'Theirs' } }, videos: { sm9: { title: 'Mine' } } });
    expect(withChange(theirs, row, at(), { ...at(), name: 'Theirs' }).singers[5].name).toBe('Theirs');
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
