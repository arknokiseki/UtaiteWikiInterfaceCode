/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  g.jQuery = () => ({ on: () => undefined });
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts');
});

const T = () => g.SonglistToolbar;

describe('SonglistToolbar type filter', () => {
  const cover = { title: 'A' };
  const original = { is_original: true };
  const selfCover = { is_self_cover: true };
  const stream = { song_type: 'stream' };
  const deleted = { deleted_sites: ['yt'] };
  const privated = { status: 'private' };

  it('lets everything through on All', () => {
    [cover, original, stream, deleted].forEach((r) => expect(T().matchesType(r, 'all')).toBe(true));
  });
  it('Covered means none of the other kinds', () => {
    expect(T().matchesType(cover, 'covered')).toBe(true);
    [original, selfCover, stream, deleted, privated].forEach((r) =>
      expect(T().matchesType(r, 'covered')).toBe(false));
  });
  it.each([
    ['original', original], ['self-cover', selfCover], ['stream', stream],
    ['deleted', deleted], ['privated', privated],
  ])('%s matches its own kind', (type, row) => {
    expect(T().matchesType(row, type)).toBe(true);
    expect(T().matchesType(cover, type)).toBe(false);
  });
  it('has the seven chips in order', () => {
    expect(T().TYPES.map((t: string[]) => t[0]))
      .toEqual(['all', 'covered', 'original', 'self-cover', 'stream', 'privated', 'deleted']);
  });
});

describe('SonglistToolbar years', () => {
  it('files a song under the year of its sort key', () => {
    expect(T().yearOf({ upload_date: 'nnd-2012-10-10, yt-2021-12-13' })).toBe('2012');
  });
  it('files unknown dates under Unknown', () => {
    expect(T().yearOf({ upload_date: 'N/A' })).toBe('Unknown');
  });
  it('lists years in data order without repeats', () => {
    const rows = [{ upload_date: '2020-01-01' }, { upload_date: '2020-02-01' }, { upload_date: '2021-01-01' }];
    expect(T().yearsOf(rows)).toEqual(['2020', '2021']);
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};
