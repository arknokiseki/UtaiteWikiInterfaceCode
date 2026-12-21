/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts');
});

const C = () => g.SonglistEditCommit;
const M = () => g.SonglistEditModel;

const base = () => [
  { title: 'Kilmer', youtube_id: 'N2oCvXq3rOc', upload_date: '2020-05-05' },
  { title: 'Dirty', youtube_id: 'not-an-id', upload_date: '2020-06-01' },
];

describe('SonglistEditCommit checks', () => {
  it('never blocks on untouched old values', () => {
    const m = M().createModel(base());
    expect(C().blockers(m)).toEqual([]);
  });

  it('blocks on an invalid edited field and clears when set back', () => {
    const m = M().createModel(base());
    m.set('b0', 'youtube_id', '}}{{evil');
    C().check(m, 'b0', 'youtube_id');
    expect(C().blockers(m)).toEqual([expect.objectContaining({ key: 'b0', field: 'youtube_id' })]);
    m.set('b0', 'youtube_id', 'N2oCvXq3rOc');
    C().check(m, 'b0', 'youtube_id');
    expect(C().blockers(m)).toEqual([]);
  });

  it('only warns about an odd date', () => {
    const m = M().createModel(base());
    m.set('b0', 'upload_date', 'someday');
    C().check(m, 'b0', 'upload_date');
    expect(m.errorOf('b0', 'upload_date').level).toBe('warning');
    expect(C().blockers(m)).toEqual([]);
  });

  it('checks every field of a new row', () => {
    const m = M().createModel(base());
    m.addRow({ ...g.SonglistSchema.blankEntry(), youtube_id: 'bad' });
    expect(C().blockers(m)).toEqual([expect.objectContaining({ field: 'youtube_id' })]);
  });
});

describe('SonglistEditCommit.run', () => {
  function api(theirs: any[], writes: any[], failFirst = false) {
    let calls = 0;
    return {
      readJson: () => Promise.resolve({ songs: JSON.parse(JSON.stringify(theirs)), timestamp: 't1', curtimestamp: 't2' }),
      writeJson: (_page: string, songs: any[], summary: string, guard: any) => {
        calls++;
        if (failFirst && calls === 1) return Promise.reject('editconflict');
        writes.push({ songs, summary, guard });
        return Promise.resolve({});
      },
      apiErrorMessage: (code: any) => 'failed: ' + code,
      applyPlacement: () => true,
    };
  }

  it('writes the merged, normalised file once with a summary and the guard', async () => {
    const writes: any[] = [];
    g.SonglistCRUDApi = api(base(), writes);
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const res = await C().run({ model: m, jsonPage: 'X/Songs/songs.json', choices: {} });
    expect(res.status).toBe('saved');
    expect(writes).toHaveLength(1);
    expect(writes[0].songs.find((s: any) => s.title === 'Kilmer').niconico_id).toBe('sm1');
    expect(writes[0].summary).toBe('[SonglistCRUD] 1 changed (Kilmer)');
    expect(writes[0].guard).toEqual({ basetimestamp: 't1', starttimestamp: 't2' });
  });

  it('retries after an edit conflict', async () => {
    const writes: any[] = [];
    g.SonglistCRUDApi = api(base(), writes, true);
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    expect((await C().run({ model: m, jsonPage: 'X', choices: {} })).status).toBe('saved');
    expect(writes).toHaveLength(1);
  });

  it('stops on conflicts without writing', async () => {
    const writes: any[] = [];
    const theirs: any[] = base();
    theirs[0].niconico_id = 'sm2';
    g.SonglistCRUDApi = api(theirs, writes);
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    const res = await C().run({ model: m, jsonPage: 'X', choices: {} });
    expect(res.status).toBe('conflicts');
    expect(writes).toHaveLength(0);
  });
});

describe('SonglistEditCommit review body', () => {
  it('shows hostile titles as text', () => {
    const m = M().createModel([{ title: '<img src=x onerror=alert(1)>', upload_date: '2020-01-01' }]);
    m.set('b0', 'version', 'v2');
    const body = C().reviewBody(m, () => undefined);
    expect(body.querySelector('img')).toBeNull();
    expect(body.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistEditCommit site marks', () => {
  const marked = () => M().createModel([{ title: 'A', youtube_id: 'N2oCvXq3rOc', niconico_id: 'sm1', deleted_sites: ['yt'], upload_date: '2020-01-01' }]);

  it('blocks clearing an ID that is still marked deleted, until the mark or the ID is back', () => {
    const m = marked();
    m.set('b0', 'youtube_id', null);
    C().check(m, 'b0', 'youtube_id');
    expect(C().blockers(m)).toEqual([expect.objectContaining({ key: 'b0', field: 'deleted_sites' })]);
    m.set('b0', 'youtube_id', 'N2oCvXq3rOc');
    C().check(m, 'b0', 'youtube_id');
    expect(C().blockers(m)).toEqual([]);
  });

  it('says nothing when another ID is cleared', () => {
    const m = marked();
    m.set('b0', 'niconico_id', null);
    C().check(m, 'b0', 'niconico_id');
    expect(C().blockers(m)).toEqual([]);
  });
});

describe('SonglistEditCommit.run with a real error object', () => {
  it('retries an edit conflict', async () => {
    let calls = 0;
    g.SonglistCRUDApi = {
      readJson: () => Promise.resolve({ songs: base(), timestamp: 't1', curtimestamp: 't2' }),
      writeJson: () => (++calls === 1 ? Promise.reject(Object.assign(new Error('x'), { code: 'editconflict' })) : Promise.resolve({})),
      apiErrorMessage: (e: any) => 'failed: ' + e.code,
    };
    const m = M().createModel(base());
    m.set('b0', 'niconico_id', 'sm1');
    expect((await C().run({ model: m, jsonPage: 'X', choices: {} })).status).toBe('saved');
  });
});
