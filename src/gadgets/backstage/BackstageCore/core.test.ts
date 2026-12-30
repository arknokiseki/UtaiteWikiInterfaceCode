import { createApi, kindOf } from './api.js';
import { createHistory } from './history.js';
import { runQueue } from './queue.js';
import { loadCategory, loadPrefix, parseLines, resolveTitles } from './titles.js';
import type { Api, Row } from './types.js';

const row = (id: number, more: Partial<Row> = {}): Row =>
  ({ id, input: 'P' + id, title: 'P' + id, state: 'ready', notes: [], selected: true, data: {}, ...more });

describe('titles', () => {
  it('reads a list copied from a wiki page', () => {
    expect(parseLines('\uFEFF* [[Page A]]\r\n#\t[[:File:B.png|b]]\r\n\r\n  C  ')).toEqual(['Page A', 'File:B.png', 'C']);
    expect(parseLines('*[[Ado]]\n#[[B]]')).toEqual(['Ado', 'B']);
    // A loaded title that starts like a list must not turn into another page
    expect(parseLines('*Luna\n* Luna\n歌い手')).toEqual(['*Luna', '* Luna', '歌い手']);
  });

  const pages: Record<string, any> = {
    '<b>': { title: '<b>', invalid: true },
    Gone: { title: 'Gone', missing: true },
    'Page A': { title: 'Page A', lastrevid: 7, ns: 0, contentmodel: 'wikitext', actions: { edit: true } },
    Locked: { title: 'Locked', lastrevid: 8, ns: 0, contentmodel: 'wikitext', actions: { edit: false } },
  };
  const gets: any[] = [];
  const api = {
    get: async (p: any) => {
      gets.push(p);
      const answer: any = { pages: [], normalized: [], interwiki: [] };
      p.titles.forEach((t: string) => {
        if (/^mw:/.test(t)) { answer.interwiki.push({ title: t, iw: 'mw' }); return; }
        const to = t[0].toUpperCase() + t.slice(1).replace(/_/g, ' ');
        if (to !== t) answer.normalized.push({ fromencoded: false, from: t, to });
        answer.pages.push(pages[to] || { title: to, lastrevid: 1, ns: 0, contentmodel: 'wikitext', actions: { edit: true } });
      });
      return { query: answer };
    },
  } as unknown as Api;

  it('blocks what does not name exactly one page here', async () => {
    const rows = await resolveTitles(['Utaite Wiki#History', '<b>', 'mw:Help', 'Gone', 'page_A', 'Page A', 'Locked', 'A|B'], api);
    expect(rows.map((r) => [r.state, r.notes[0]])).toEqual([
      ['blocked', 'Remove the # part: it points to a section, not a page'],
      ['blocked', 'Not a valid title'],
      ['blocked', 'This is a page on another wiki'],
      ['blocked', 'This page does not exist'],
      ['ready', undefined],
      ['blocked', 'Already in the list'],
      ['blocked', 'You can’t edit this page'],
      ['blocked', 'Not a valid title'],
    ]);
    expect(rows[4]).toMatchObject({ title: 'Page A', revid: 7, selected: true });
    expect(rows.filter((r) => r.selected)).toHaveLength(1);
  });

  it('asks for 120 titles in 3 requests and keeps their order', async () => {
    gets.length = 0;
    const names = Array.from({ length: 120 }, (_, i) => 'T' + i);
    expect((await resolveTitles(names, api)).map((r) => r.title)).toEqual(names);
    expect(gets).toHaveLength(3);
  });
});

describe('api', () => {
  const thenable = (ok: any, bad?: any[]) => ({ then: (y: any, n: any) => { if (bad) n(...bad); else y(ok); } });
  function wiki(o: { rights?: string[]; tags?: any[]; answers?: any[]; fail?: any[] } = {}) {
    const posts: any[] = [];
    const answers = (o.answers || []).slice();
    const mw = {
      config: { get: () => 'Mod' },
      user: { getRights: async () => o.rights || [] },
      Api: function (this: any) {
        this.get = (p: any) => thenable(p.list === 'tags' ? { query: { tags: o.tags || [] } } : answers.shift());
        this.postWithToken = (type: string, p: any) => { posts.push([type, p]); return thenable({ ok: 1 }, o.fail); };
      },
    };
    return { mw, posts };
  }

  it.each([['ratelimited', 'wait'], ['maxlag', 'wait'], ['assertuserfailed', 'halt'], ['assertnameduserfailed', 'halt'],
    ['blocked', 'halt'], ['readonly', 'halt'], ['badtoken', 'halt'], ['http', 'halt'], ['protectedpage', 'row'],
    ['editconflict', 'row'], ['partiallyblocked', 'row']])('%s is %s', (code, kind) => expect(kindOf(code)).toBe(kind));

  it('sends the user name, and the tag only when it can be used', async () => {
    const tag = [{ name: 'backstage', active: true }];
    const cases: [any, string | undefined][] = [
      [{ rights: ['applychangetags'], tags: tag }, 'backstage'],
      [{ rights: ['applychangetags'], tags: [{ name: 'backstage', active: false }] }, undefined],
      [{ rights: [], tags: tag }, undefined],
    ];
    for (const [setup, tags] of cases) {
      const w = wiki(setup);
      await (await createApi(w.mw, { dryRun: false })).write({ action: 'edit' });
      expect(w.posts).toEqual([['csrf', { action: 'edit', assertuser: 'Mod', ...(tags ? { tags } : {}) }]]);
    }
  });

  it('sends files with the same login check and tag, and reports the wiki’s warnings as an answer', async () => {
    const w = wiki({ rights: ['applychangetags'], tags: [{ name: 'backstage', active: true }] });
    const file = new Blob(['x']);
    expect(await (await createApi(w.mw, { dryRun: false })).upload(file, { filename: 'A.png', text: 't' })).toEqual({ ok: 1 });
    expect(w.posts).toEqual([['csrf', { action: 'upload', filename: 'A.png', text: 't', file, assertuser: 'Mod', tags: 'backstage' }]]);
    await (await createApi(w.mw, { dryRun: true })).upload(file, { filename: 'A.png' });
    expect(w.posts).toHaveLength(1);
  });

  it('knows a file the server found too big from a lost connection', async () => {
    const w = wiki({ fail: ['http', { xhr: { status: 413 }, textStatus: 'error' }] });
    await expect((await createApi(w.mw, { dryRun: false })).upload(new Blob(['x']), {})).rejects.toMatchObject({ kind: 'row', unsure: false, message: expect.stringMatching(/too big/) });
  });

  it('never writes in a dry run', async () => {
    const w = wiki();
    await (await createApi(w.mw, { dryRun: true })).write({ action: 'delete', title: 'A' });
    expect(w.posts).toEqual([]);
  });

  it('hands errors on as plain text, and knows when the outcome is unsure', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    const w = wiki({ fail: ['abusefilter-disallowed', { errors: [{ code: 'abusefilter-disallowed', text: evil }] }] });
    await expect((await createApi(w.mw, { dryRun: false })).write({})).rejects.toMatchObject({ message: evil, kind: 'row', unsure: false });
    const lost = wiki({ fail: ['http', { textStatus: 'error' }] });
    await expect((await createApi(lost.mw, { dryRun: false })).write({})).rejects.toMatchObject({ kind: 'halt', unsure: true });
  });

  it('loads a category of 1,200 pages completely', async () => {
    const part = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ title: 'P' + (from + i) }));
    const w = wiki({ answers: [
      { query: { categorymembers: part(500, 0) }, continue: { cmcontinue: 'a' } },
      { query: { categorymembers: part(500, 500) }, continue: { cmcontinue: 'b' } },
      { query: { categorymembers: part(200, 1000) } },
    ] });
    const counts: number[] = [];
    expect(await loadCategory('category: X', await createApi(w.mw, { dryRun: false }), (n) => counts.push(n))).toHaveLength(1200);
    expect(counts).toEqual([500, 1000, 1200]);
  });

  it('asks for many long titles in the body, and still changes nothing', async () => {
    const w: any = wiki();
    const asked: string[] = [];
    const Api = w.mw.Api;
    w.mw.Api = function (this: any) {
      Api.call(this);
      this.get = () => { asked.push('get'); return thenable({}); };
      this.post = () => { asked.push('post'); return thenable({}); };
    };
    const api = await createApi(w.mw, { dryRun: true });
    await api.get({ titles: ['Ado'] });
    await api.get({ titles: Array.from({ length: 50 }, (_, i) => '千本桜を歌ってみた' + i) });
    expect(asked).toEqual(['get', 'post']);
    expect(w.posts).toEqual([]);
  });

  it('looks for a prefix inside its namespace', async () => {
    const asked: any[] = [];
    const api = { get: async () => ({ query: { pages: [{ ns: 10, title: 'Template:Foox' }] } }), getAll: async (p: any) => { asked.push(p); return []; } };
    await loadPrefix('template:foo', api as any);
    expect(asked[0]).toMatchObject({ apprefix: 'Foo', apnamespace: 10 });
    await expect(loadPrefix('Foo#', api as any)).rejects.toThrow('#');
    expect(asked).toHaveLength(1);
  });
});

describe('queue', () => {
  const fail = (code: string, kind: string, unsure = false) => Object.assign(new Error(code), { code, kind, unsure });
  function start(rows: Row[], run: (r: Row, n: number) => any, more: any = {}) {
    const log: string[] = [];
    const seen = { slept: 0, asked: [] as string[], halted: [] as string[], busy: 0, most: 0 };
    let n = 0;
    const job = runQueue({
      rows, gap: () => 1000, changed: () => undefined, waiting: () => undefined,
      before: (r) => { if (r.state === 'running') log.push('save ' + r.id); },
      asking: (m) => seen.asked.push(m), halted: (m) => seen.halted.push(m),
      sleep: async (ms) => { seen.slept += ms; await Promise.resolve(); },
      run: async (r) => {
        log.push('run ' + r.id);
        seen.busy++; seen.most = Math.max(seen.most, seen.busy);
        try { await Promise.resolve(); return (await run(r, n++)) || {}; } finally { seen.busy--; }
      },
      ...more,
    });
    return { job, log, seen };
  }
  const states = (rows: Row[]) => rows.map((r) => r.state);
  const three = () => [row(1), row(2), row(3)];

  it('runs selected rows once, in order, one at a time, saving before each request', async () => {
    const rows = [row(1), row(2, { selected: false }), row(3), row(4, { state: 'blocked' })];
    const { job, log, seen } = start(rows, () => ({}));
    expect(await job.end).toBe('finished');
    expect(log).toEqual(['save 1', 'run 1', 'save 3', 'run 3']);
    expect(seen.most).toBe(1);
  });

  it('is not affected by changes to the list while running', async () => {
    const rows = three();
    const { job, log } = start(rows, () => { rows.length = 0; });
    await job.end;
    expect(log.filter((l) => /^run/.test(l))).toEqual(['run 1', 'run 2', 'run 3']);
  });

  it('stop finishes the current row and starts no other', async () => {
    const rows = three();
    const s: any = start(rows, () => { s.job.stop(); });
    expect(await s.job.end).toBe('stopped');
    expect(states(rows)).toEqual(['done', 'not-started', 'not-started']);
  });

  it('keeps a failed row with its message and goes on', async () => {
    const rows = three();
    const { job } = start(rows, (r) => { if (r.id === 2) throw fail('protectedpage', 'row'); });
    expect(await job.end).toBe('finished');
    expect(states(rows)).toEqual(['done', 'failed', 'done']);
    expect(rows[1].result).toEqual({ message: 'protectedpage' });
  });

  it('waits and repeats the same row when rate limited, five times at most', async () => {
    const rows = [row(1)];
    const ok = start(rows, (_r, n) => { if (n < 2) throw fail('ratelimited', 'wait'); });
    await ok.job.end;
    expect(states(rows)).toEqual(['done']);
    expect(ok.seen.slept).toBe(120000);
    const never = start(rows, () => { throw fail('ratelimited', 'wait'); });
    await never.job.end;
    expect(states(rows)).toEqual(['failed']);
    expect(never.log.filter((l) => l === 'run 1')).toHaveLength(6);
  });

  it('stop works during a wait', async () => {
    const rows = three();
    const s: any = start(rows, () => { throw fail('ratelimited', 'wait'); }, { waiting: (left: number) => { if (left === 50) s.job.stop(); } });
    expect(await s.job.end).toBe('stopped');
    expect(states(rows)).toEqual(['not-started', 'not-started', 'not-started']);
  });

  it('halts when logged out, and keeps what was done', async () => {
    const rows = three();
    const { job, seen } = start(rows, (r) => { if (r.id === 2) throw fail('assertuserfailed', 'halt'); });
    expect(await job.end).toBe('halted');
    expect(states(rows)).toEqual(['done', 'not-started', 'not-started']);
    expect(seen.halted).toEqual(['assertuserfailed']);
  });

  it('marks a row unknown when the connection is lost, and never repeats it', async () => {
    const rows = three();
    const { job, log } = start(rows, (r) => { if (r.id === 1) throw fail('http', 'halt', true); });
    expect(await job.end).toBe('halted');
    expect(states(rows)).toEqual(['unknown', 'not-started', 'not-started']);
    expect(log.filter((l) => l === 'run 1')).toHaveLength(1);
  });

  it('asks after the same error three times in a row, and carries on', async () => {
    const rows = [1, 2, 3, 4].map((i) => row(i));
    const s: any = start(rows, (r) => { if (r.id < 4) throw fail('protectedpage', 'row'); },
      { asking: () => setTimeout(() => s.job.resume(), 0) });
    expect(await s.job.end).toBe('finished');
    expect(states(rows)).toEqual(['failed', 'failed', 'failed', 'done']);
  });

  it('halts when a row the others depend on fails', async () => {
    const rows = [row(1, { haltOnFail: true }), row(2)];
    const { job } = start(rows, () => { throw fail('articleexists', 'row'); });
    expect(await job.end).toBe('halted');
    expect(states(rows)).toEqual(['failed', 'not-started']);
  });
});

describe('history', () => {
  beforeEach(() => localStorage.clear());
  const run = (id: number, rows: Row[] = []) => ({ id: String(id), tool: 't', started: '', dryRun: false, rows });

  it('keeps the ten newest runs of each user apart', () => {
    const mod = createHistory(localStorage, 'Mod');
    for (let i = 0; i < 12; i++) mod.save(run(i));
    expect(mod.all().map((r) => r.id)).toEqual(['11', '10', '9', '8', '7', '6', '5', '4', '3', '2']);
    expect(createHistory(localStorage, 'Other').all()).toEqual([]);
  });

  it('brings a row back as unknown when the tab closed during its request', () => {
    const h = createHistory(localStorage, 'Mod');
    h.save(run(1, [row(1, { state: 'done' }), row(2, { state: 'running' }), row(3, { state: 'not-started' })]));
    expect(h.all()[0].rows.map((r) => r.state)).toEqual(['done', 'unknown', 'not-started']);
  });

  it('makes room with old runs of the same tool only', () => {
    let kept = '[]';
    const small = { getItem: () => kept, setItem: (_k: string, v: string) => { if (JSON.parse(v).length > 3) throw new Error('QuotaExceededError'); kept = v; } } as unknown as Storage;
    const h = createHistory(small, 'Mod');
    [run(1), { ...run(2), tool: 'delete' }, run(3)].forEach((r) => h.save(r));
    expect(h.save(run(4))).toBe(true);
    expect(h.all().map((r) => r.id)).toEqual(['4', '3', '2']);
    expect(h.save({ ...run(5), tool: 'move' })).toBe(false);
    expect(h.all().map((r) => r.id)).toEqual(['4', '3', '2']);
  });

  it('survives full, blocked and damaged storage', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } } as unknown as Storage;
    expect(createHistory(full, 'Mod').save(run(1))).toBe(false);
    expect(createHistory(undefined, 'Mod').save(run(1))).toBe(false);
    expect(createHistory(undefined, 'Mod').all()).toEqual([]);
    localStorage.setItem('backstage-history:Mod', '{oops');
    expect(createHistory(localStorage, 'Mod').all()).toEqual([]);
  });
});
