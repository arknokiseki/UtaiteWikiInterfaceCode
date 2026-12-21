/* eslint-disable @typescript-eslint/no-require-imports */
const g = globalThis as any;

beforeAll(() => {
  g.mediaWiki = { util: { getUrl: (t: string) => '/wiki/' + t }, config: { get: () => 'X' } };
  g.jQuery = () => ({ on: () => undefined });
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistRenderer.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistToolbar.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditModel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDraft.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistPaste.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditDialog.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditCommit.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditPanel.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEditGrid.ts');
  require('../../src/gadgets/contents/SonglistEdit/SonglistEdit.ts');
});

const PAGE = 'X/Songs/songs.json';
const tick = () => new Promise((r) => setTimeout(r, 0));

// A wiki whose saves land at once but whose replies wait for reply().
async function setup() {
  localStorage.clear();
  document.body.innerHTML = '<div id="b"></div>';
  const block = document.getElementById('b') as HTMLElement;
  const wiki = {
    songs: [{ title: 'Kilmer', youtube_id: 'N2oCvXq3rOc', song_type: 'cover', upload_date: '2020-05-05', sort_index: 1 }] as any[],
    writes: 0,
    failNext: false,
    toasts: [] as string[],
    replies: [] as Array<() => void>,
  };
  g.SonglistCRUDApi = {
    readJson: () => Promise.resolve({ songs: JSON.parse(JSON.stringify(wiki.songs)), timestamp: 't1', curtimestamp: 't2' }),
    writeJson: (_p: string, songs: any[]) => {
      wiki.writes++;
      wiki.songs = JSON.parse(JSON.stringify(songs));
      const fail = wiki.failNext;
      wiki.failNext = false;
      return new Promise((res, rej) => wiki.replies.push(() => (fail ? rej('http') : res({}))));
    },
    apiErrorMessage: (c: any) => 'failed: ' + c,
    applyPlacement: () => true,
    toast: (m: string) => wiki.toasts.push(m),
    refreshTable: () => undefined,
    identity: (s: any) => s.title,
    PLACE_FIRST: '__first__',
  };
  await g.SonglistEdit.open(block, { jsonPage: PAGE });
  const button = (label: string) =>
    Array.from(block.querySelectorAll('button')).find((b) => b.textContent === label) as HTMLButtonElement;
  const type = (field: string, value: string) => {
    const td = block.querySelector(`tr[data-key="n1"] td[data-field="${field}"]`) as HTMLElement;
    (td.querySelector('.sle-cell') as HTMLElement).focus();
    const input = td.querySelector('.sle-input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  };
  button('+ Add row').click();
  type('title', 'Igaku');
  type('youtube_id', 'Xq81mPzz0aA');
  const reply = async () => { wiki.replies.splice(0).forEach((f) => f()); await tick(); await tick(); };
  const titles = () => wiki.songs.map((s) => s.title).sort();
  return { block, wiki, button, reply, titles };
}

describe('SonglistEdit while a commit is saving', () => {
  it('saves once when Commit is clicked again before the wiki answers', async () => {
    const { wiki, button, reply, titles } = await setup();
    const commit = button('Commit');
    commit.click();
    await tick();
    commit.click();
    await tick();
    await reply();
    await reply();
    expect(wiki.writes).toBe(1);
    expect(titles()).toEqual(['Igaku', 'Kilmer']);
  });

  it('locks the grid and says so, then opens the saved list', async () => {
    const { block, button, reply } = await setup();
    button('Commit').click();
    const view = block.querySelector('.songlist-view-edit') as HTMLElement;
    expect(view.hasAttribute('inert')).toBe(true);
    expect(button('Saving…').disabled).toBe(true);
    await tick();
    await reply();
    const after = block.querySelector('.songlist-view-edit') as HTMLElement;
    expect(after.hasAttribute('inert')).toBe(false);
    expect(after.querySelectorAll('tbody tr')).toHaveLength(2);
    expect((block.querySelector('.sle-commitbar') as HTMLElement).hidden).toBe(true);
  });

  it('stays in Edit mode when asked to leave mid-save', async () => {
    const { block, wiki, button, reply } = await setup();
    button('Commit').click();
    await tick();
    expect(await g.SonglistEdit.requestExit(block)).toBe(false);
    expect(document.querySelector('.sle-dialog')).toBeNull();
    await reply();
    expect(wiki.writes).toBe(1);
  });

  it('unlocks after an error, and a retry does not add the rows twice', async () => {
    const { block, wiki, button, reply, titles } = await setup();
    wiki.failNext = true;   // saved, but the reply was lost
    button('Commit').click();
    await tick();
    await reply();
    expect(wiki.toasts).toContain('failed: http');
    expect((block.querySelector('.songlist-view-edit') as HTMLElement).hasAttribute('inert')).toBe(false);
    button('Commit').click();
    await tick();
    await reply();
    expect(titles()).toEqual(['Igaku', 'Kilmer']);
  });

  it('unlocks when the commit itself throws', async () => {
    const { block, wiki, button } = await setup();
    const real = g.SonglistEditModel.merge;
    g.SonglistEditModel.merge = () => { throw new Error('boom'); };
    button('Commit').click();
    await tick();
    await tick();
    g.SonglistEditModel.merge = real;
    expect((block.querySelector('.songlist-view-edit') as HTMLElement).hasAttribute('inert')).toBe(false);
    expect(wiki.toasts.length).toBe(1);
  });
});

// Makes this file a module, so its top-level names stay out of the other tests.
export {};

describe('SonglistEdit left while it is still loading', () => {
  it('does not mount after the reader has gone back to the list', async () => {
    const { block } = await setup();
    localStorage.clear();
    expect(document.querySelector('.sle-dialog')).toBeNull();
    const other = document.createElement('div');
    document.body.appendChild(other);
    let answer: any;
    const read = g.SonglistCRUDApi.readJson;
    g.SonglistCRUDApi.readJson = () => new Promise((r) => { answer = () => read().then(r); });
    const opening = g.SonglistEdit.open(other, { jsonPage: 'Y/Songs/songs.json' });
    expect(await g.SonglistEdit.requestExit(other)).toBe(true);
    answer();
    await opening;
    expect(other.querySelector('.songlist-view-edit')).toBeNull();
    g.SonglistCRUDApi.readJson = read;
    await g.SonglistEdit.open(other, { jsonPage: 'Y/Songs/songs.json' });
    expect(other.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(block).toBeTruthy();
  });

  it('can be left while the draft question is open', async () => {
    const { block, button } = await setup();
    expect(button('Commit').disabled).toBe(false);
    window.dispatchEvent(new Event('beforeunload'));
    const leaving = g.SonglistEdit.requestExit(block);
    (document.querySelector('.sle-dialog [data-id="keep"]') as HTMLElement).click();
    expect(await leaving).toBe(true);
    const opening = g.SonglistEdit.open(block, { jsonPage: PAGE });
    await tick();
    expect(document.querySelector('.sle-dialog')!.textContent).toContain('Unsaved draft');
    expect(await g.SonglistEdit.requestExit(block)).toBe(true);
    await opening;
    expect(document.querySelector('.sle-dialog')).toBeNull();
    expect(block.querySelector('.songlist-view-edit')).toBeNull();
    expect(Object.keys(localStorage)).toHaveLength(1);
  });
});
