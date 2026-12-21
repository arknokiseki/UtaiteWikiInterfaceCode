/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistPaste.ts');
});

const P = () => g.SonglistPaste;

describe('SonglistPaste.extractId', () => {
  it.each([
    ['https://youtu.be/N2oCvXq3rOc', 'youtube_id', 'N2oCvXq3rOc'],
    ['https://www.youtube.com/watch?v=N2oCvXq3rOc&t=3', 'youtube_id', 'N2oCvXq3rOc'],
    ['https://youtube.com/shorts/N2oCvXq3rOc', 'youtube_id', 'N2oCvXq3rOc'],
    ['https://www.nicovideo.jp/watch/sm12345', 'niconico_id', 'sm12345'],
    ['https://www.bilibili.com/video/BV1xx411c7mD/', 'bilibili_id', 'BV1xx411c7mD'],
  ])('reads %s', (url, field, id) => {
    expect(P().extractId(url)).toEqual({ field, id });
  });

  it.each([
    'https://evil.example/watch?v=N2oCvXq3rOc',
    'javascript:alert(1)//youtu.be/N2oCvXq3rOc',
    'https://youtu.be/N2oCvXq3rOc"><img src=x>',
  ])('refuses %s', (url) => {
    expect(P().extractId(url)).toBeNull();
  });
});

describe('SonglistPaste.parse', () => {
  it('reads a header row', () => {
    const p = P().parse('Title\tDate\tYouTube\nKilmer\t2020-05-05\tN2oCvXq3rOc');
    expect(p.hasHeader).toBe(true);
    expect(p.columns).toEqual(['title', 'upload_date', 'youtube_id']);
    expect(p.rows).toEqual([['Kilmer', '2020-05-05', 'N2oCvXq3rOc']]);
  });

  it('guesses columns from content', () => {
    const p = P().parse('Kilmer\t2020-05-05\tN2oCvXq3rOc\nKING\t2020-08-04\tcm3xEe8bWv8');
    expect(p.hasHeader).toBe(false);
    expect(p.columns).toEqual(['title', 'upload_date', 'youtube_id']);
  });

  it('treats a list of URLs as one ID column', () => {
    const p = P().parse('https://youtu.be/N2oCvXq3rOc\nhttps://youtu.be/cm3xEe8bWv8\n');
    expect(p.columns).toEqual(['youtube_id']);
    expect(p.rows).toHaveLength(2);
  });
  it('treats a column of mixed video sites as one link column', () => {
    const p = P().parse('A\thttps://youtu.be/N2oCvXq3rOc\nB\thttps://www.nicovideo.jp/watch/sm12345\n');
    expect(p.columns).toEqual(['title', 'youtube_id']);
  });
});

describe('SonglistPaste.build', () => {
  it('builds rows, normalises dots in dates and splits featured artists', () => {
    const out = P().build([['Kilmer', '2020.05.05', '[[Rui]], [[LAN]]']], ['title', 'upload_date', 'featured_artists'], []);
    expect(out.entries[0]).toMatchObject({ title: 'Kilmer', upload_date: '2020-05-05', featured_artists: ['[[Rui]]', '[[LAN]]'], song_type: 'cover' });
    expect(out.errors).toEqual([]);
  });

  it('flags songs already in the list', () => {
    const out = P().build([['https://youtu.be/N2oCvXq3rOc'], ['https://youtu.be/cm3xEe8bWv8']], ['youtube_id'], [{ youtube_id: 'N2oCvXq3rOc' }]);
    expect(out.duplicates).toEqual([0]);
  });

  it('puts each video URL in its own site field, whatever the column', () => {
    const out = P().build([['A', 'https://www.nicovideo.jp/watch/sm12345'], ['B', 'https://youtu.be/N2oCvXq3rOc']],
      ['title', 'youtube_id'], []);
    expect(out.entries[0]).toMatchObject({ youtube_id: null, niconico_id: 'sm12345' });
    expect(out.entries[1]).toMatchObject({ youtube_id: 'N2oCvXq3rOc', niconico_id: null });
    expect(out.errors).toEqual([]);
  });

  it('does not let a routed URL overwrite a value from its own column', () => {
    const out = P().build([['sm111', 'https://www.nicovideo.jp/watch/sm222']], ['niconico_id', 'youtube_id'], []);
    expect(out.entries[0].niconico_id).toBe('sm111');
    expect(out.errors).toEqual([expect.objectContaining({ row: 0, field: 'youtube_id' })]);
  });

  it('reports a hostile ID as an error', () => {
    const out = P().build([['}}{{evil']], ['youtube_id'], []);
    expect(out.errors).toEqual([expect.objectContaining({ row: 0, field: 'youtube_id' })]);
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistPaste headers', () => {
  it('does not take an object property name for a header', () => {
    const p = P().parse('constructor\ttoString\nKilmer\tKING');
    expect(p.hasHeader).toBe(false);
    expect(p.rows).toHaveLength(2);
  });
});

describe('SonglistPaste duplicates', () => {
  it('does not take an object property name for a known video', () => {
    expect(P().build([['A', 'constructor']], ['title', 'youtube_id'], []).duplicates).toEqual([]);
  });
});

describe('SonglistPaste values', () => {
  it.each([
    ['n.d.', 'n.d.'], ['2021-n.d.', '2021-n.d.'], ['2016.11.n.d.', '2016-11-n.d.'],
    ['2020.05.04', '2020-05-04'], ['2016-11.', '2016-11.'],
  ])('reads the date %s as %s', (raw, date) => {
    const out = P().build([[raw]], ['upload_date'], []);
    expect(out.entries[0].upload_date).toBe(date);
    expect(out.errors).toEqual([]);
  });

  it('reads a YouTube live URL', () => {
    expect(P().extractId('https://www.youtube.com/live/N2oCvXq3rOc?si=x')).toEqual({ field: 'youtube_id', id: 'N2oCvXq3rOc' });
  });
});
