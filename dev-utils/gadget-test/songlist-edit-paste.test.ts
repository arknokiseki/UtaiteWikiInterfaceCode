/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistWikitext.ts');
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

describe('song lines from the old lists', () => {
  // Only the fields that say something
  const read = (line: string): any => {
    const { entries, errors } = P().build([], [], [], P().parse(line).songs);
    expect(errors).toEqual([]);
    return Object.fromEntries(Object.entries(entries[0])
      .filter(([k, v]) => v && !(Array.isArray(v) && !v.length) && !(k === 'song_type' && v === 'cover')));
  };

  it('reads the usual line', () => {
    expect(read('# "Song Title" {{yt|N2oCvXq3rOc}}{{nnd|sm12345}} {{feat|[[utaite1]]}}{{feat|[[utaite2]]}} (2020.05.05) {{Orikyoku}}')).toEqual({
      title: 'Song Title', youtube_id: 'N2oCvXq3rOc', niconico_id: 'sm12345', upload_date: '2020-05-05',
      featured_artists: ['[[utaite1]]', '[[utaite2]]'], is_original: true, song_type: 'original',
    });
  });

  it('tells translation, version and notes apart', () => {
    expect(read('# "Unravel" {{yt|N2oCvXq3rOc}} (Coming Undone) (Tokyo Ghoul OP) -English ver.- (2014.07.25)')).toEqual({
      title: 'Unravel', youtube_id: 'N2oCvXq3rOc', upload_date: '2014-07-25', title_translation: 'Coming Undone', version: 'English', notes: ['Tokyo Ghoul OP'],
    });
    expect(read('# "Shadowlord" {{yt|N2oCvXq3rOc}} -FalKKonE remix- (2024.11.15)')).toMatchObject({ title_note: '-FalKKonE remix-' });
  });

  it('reads written-out artists, also when a template stands for the name', () => {
    expect(read("# \"A\" {{yt|N2oCvXq3rOc}} feat. ehmz, [[K-chan]] and {{VW|Hatsune Miku|Miku}} {{UT|90's Anison Tour|2010}} (2011.10.17)")).toMatchObject({
      featured_artists: ['ehmz', '[[K-chan]]', 'Miku'], notes: ["{{UT|90's Anison Tour|2010}}"],
    });
    expect(read('# "A" {{yt|N2oCvXq3rOc}} {{Orikyoku|with=orange & {{VW|Chom-P|TakeponG}}}} (2008.11.30)').orikyoku_with).toEqual(['orange', 'TakeponG']);
  });

  it('reads songs inside a stream', () => {
    expect(read('# "[https://youtu.be/jRGuu18AYJ4?t=6551 {{Color|red|Sweet}}]" (2026.11.01 Singing Stream {{yt|jRGuu18AYJ4}})')).toEqual({
      title: 'Sweet', youtube_id: 'jRGuu18AYJ4', youtube_timestamp: 6551, upload_date: '2026-11-01', notes: ['Singing Stream {{yt|jRGuu18AYJ4}}'],
    });
  });

  it('reads what became of a video', () => {
    expect(read('# "A" {{nnd|sm9}} (2014.04.01) {{Deleted media}}')).toMatchObject({ status: 'deleted' });
    expect(read('# "A" {{yt|N2oCvXq3rOc}}{{nnd|sm9}} (2014.04.01) {{Deleted media|site=nnd}}')).toMatchObject({ deleted_sites: ['nnd'] });
    expect(read('# "A" {{yt|N2oCvXq3rOc}} (2014.04.01) {{Deleted media|site=nnd}}')).toMatchObject({ notes: ['{{Deleted media|site=nnd}}'] });
    expect(read("# \"A\" {{nnd|sm9}} (2014.04.01) '''(Community only)'''")).toMatchObject({ status: 'community_only' });
  });

  it('keeps the date when a dash is missing, and album dates', () => {
    expect(read('# "KING" {{yt|N2oCvXq3rOc}} -English ver. (2021.07.24)')).toMatchObject({ upload_date: '2021-07-24' });
    expect(read('# "A" {{yt|N2oCvXq3rOc}} (Album Release Date: 2017.05.31; MV Release Date: 2017.6.1)').upload_date)
      .toBe('Album Release Date: 2017-05-31, MV Release Date: 2017-06-01');
  });

  it('takes a whole old list, and says what it left out', () => {
    const p = P().parse('== 2013 ==\n{{Scrollbox|\n# "A" {{nnd|sm1}} (2013.01.01)\n# "B" {{nnd|sm2}} (2013.02.01)\nHe also sang {{nnd|sm3}} once.\n}}');
    expect(p.songs.map((s: any) => s.title)).toEqual(['A', 'B']);
    expect(p.skipped).toEqual(['He also sang {{nnd|sm3}} once.']);
    expect(P().build([], [], [{ niconico_id: 'sm2' }], p.songs).duplicates).toEqual([1]);
  });

  it('leaves spreadsheets and links to the columns', () => {
    expect(P().parse('"A"\thttps://youtu.be/N2oCvXq3rOc\t2020.05.05').songs).toBeUndefined();
    expect(P().parse('https://youtu.be/N2oCvXq3rOc').songs).toBeUndefined();
  });
});
