/* eslint-disable @typescript-eslint/no-require-imports */
import { $ } from './mini-jquery.js';

const g = globalThis as any;

/** A jQuery-style promise as mw.Api returns it: rejects with (code, result). */
function rejected(code: string, info?: string) {
  const result = { error: { code, info } };
  const p: any = {
    then: (_ok: any, no?: any) => (no ? Promise.resolve().then(() => no(code, result)) : p),
    catch: (no: any) => p.then(null, no),
  };
  return p;
}

let posts: any[];
let answers: Array<() => any>;
let parsed: string;
let clock = Date.now();

beforeAll(() => {
  document.body.innerHTML = '';
  g.jQuery = Object.assign((x: any, y?: any) => $(x, y), { fn: {} });
  g.mediaWiki = {
    config: { get: () => 'Artist/Songs' },
    Api: function () {
      return {
        postWithToken: (_t: string, p: any) => { posts.push(p); return (answers.shift() || (() => Promise.resolve({})))(); },
        post: () => Promise.resolve({}),
        get: (p: any) => (p.action === 'parse' ? Promise.resolve({ parse: { text: { '*': parsed } } }) : (answers.shift() as any)()),
      };
    },
  };
  require('../../src/gadgets/contents/SonglistCRUD/SonglistSchema.ts');
  require('../../src/gadgets/contents/SonglistCRUD/SonglistCRUD.ts');
});
beforeEach(() => {
  posts = [];
  answers = [];
  // The gadget remembers when it last saved, so each test starts later than the one before.
  jest.useFakeTimers({ now: (clock += 3600000) });
});
afterEach(() => { jest.useRealTimers(); });

const Api = () => g.SonglistCRUDApi;
async function settle(p: Promise<any>) {
  const seen = p.then((v: any) => ({ ok: v }), (err: any) => ({ err }));
  await jest.advanceTimersByTimeAsync(60000);
  return seen;
}

describe('songlist saves', () => {
  it('still saves after an earlier save failed', async () => {
    answers = [() => rejected('editconflict')];
    expect(await settle(Api().writeJson('P', [], 's'))).toHaveProperty('err');
    expect(await settle(Api().writeJson('P', [], 's'))).toHaveProperty('ok');
    expect(posts).toHaveLength(2);
  });

  it.each(['ratelimited', 'maxlag'])('tries again when the wiki answers %s', async (code) => {
    answers = [() => rejected(code), () => rejected(code)];
    expect(await settle(Api().writeJson('P', [], 's'))).toHaveProperty('ok');
    expect(posts).toHaveLength(3);
  });

  it('does not try again for other errors', async () => {
    answers = [() => rejected('protectedpage')];
    await settle(Api().writeJson('P', [], 's'));
    expect(posts).toHaveLength(1);
  });

  it("passes the wiki's own message on, for saving and for reading", async () => {
    answers = [() => rejected('abusefilter-disallowed', 'No links please')];
    const saved: any = await settle(Api().writeJson('P', [], 's'));
    expect(Api().apiErrorMessage(saved.err, null, 'Save failed')).toBe('The wiki refused this edit: No links please');
    answers = [() => rejected('internal_api_error', 'Database is asleep')];
    const read: any = await settle(Promise.resolve(Api().readJson('P')));
    expect(Api().apiErrorMessage(read.err, null, 'Load failed')).toBe('Load failed: Database is asleep');
  });
});

describe('songlist refresh', () => {
  const block = (json: string, list: string) => `<div class="songlist-views"><div class="songlist-view-list">${list}</div>
    <div class="songlist-view-table"><table class="songlist-dt" data-json="${json}"></table></div></div>`;

  it('puts the fresh list into the block that was edited, not into the first one', async () => {
    document.body.innerHTML = block('A', 'old A') + block('B', 'old B');
    parsed = block('A', 'new A') + block('B', 'new B');
    Api().refreshTable($(document.querySelectorAll('table')[1]));
    await jest.advanceTimersByTimeAsync(100);
    expect([...document.querySelectorAll('.songlist-view-list')].map((e) => e.textContent)).toEqual(['old A', 'new B']);
  });

  it('updates the hidden phone list of older pages', async () => {
    const old = (t: string) => `<div class="songlist-desktop"><table></table></div><div class="songlist-mobile">${t}</div>`;
    document.body.innerHTML = old('1') + old('2');
    parsed = old('1n') + old('2n');
    Api().refreshTable($(document.querySelectorAll('table')[1]));
    await jest.advanceTimersByTimeAsync(100);
    expect([...document.querySelectorAll('.songlist-mobile')].map((e) => e.textContent)).toEqual(['1', '2n']);
  });

  it('goes to the first page when the last song is gone', () => {
    document.body.innerHTML = '<div class="songlist-desktop"><table></table></div>';
    const pages: any[] = [];
    const page: any = (n?: number) => { if (n === undefined) return 2; pages.push(n); return { draw: () => undefined }; };
    page.info = () => ({ pages: 0 });
    const fn = Object.assign(() => ({ page, ajax: { reload: (done: any) => done() } }), { isDataTable: () => true });
    const table: any = $(document.querySelector('table'));
    table.DataTable = fn;
    (g.jQuery as any).fn = { DataTable: fn };
    Api().refreshTable(table);
    (g.jQuery as any).fn = {};
    expect(pages).toEqual([0]);
  });
});
