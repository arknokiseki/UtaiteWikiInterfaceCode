import * as titles from '../BackstageCore/titles.js';
import type { Api, Row } from '../BackstageCore/types.js';
import { changeTitle, parsePairs, repointed } from './titles-of.js';
import { createTool } from './tool.js';

const tool = createTool(titles);

describe('titles', () => {
  it('reads pairs with |, tabs and links', () => {
    expect(parsePairs('A | B\r\n* [[C|c]] | [[D]]\nE\tF\nno pair\nG|', titles.parseLines)).toEqual([
      { from: 'A', to: 'B' }, { from: 'C', to: 'D' }, { from: 'E', to: 'F' }, { from: 'no pair', to: '' }, { from: 'G|', to: '' },
    ]);
  });

  it('changes plain text, never the namespace', () => {
    expect(changeTitle('User:User x/User', 2, 'User', 'A$&')).toBe('User:A$& x/A$&');
    expect(changeTitle('Ado (utaite)', 0, ' (utaite)', '')).toBe('Ado');
    expect(changeTitle('Ado', 0, 'ado', 'x')).toBe('Ado');
  });

  it('points a redirect elsewhere and keeps the rest of it', () => {
    expect(repointed('#REDIRECT [[old_name#Songs]]\n[[Category:R]]', 'Old name', 'New')).toBe('#REDIRECT [[New#Songs]]\n[[Category:R]]');
    expect(repointed('#redirect: [[:File:A.png|x]]', 'File:A.png', 'File:B.png')).toBe('#redirect: [[:File:B.png|x]]');
    expect(repointed('#REDIRECT [[template:old]]', 'Template:Old', 'Template:New')).toBe('#REDIRECT [[Template:New]]');
    expect(repointed('#REDIRECT [[Other]]', 'Old name', 'New')).toBeNull();
    expect(repointed('Text [[Old name]]', 'Old name', 'New')).toBeNull();
  });
});

describe('Move pages', () => {
  interface Page { id: number; text: string; revs: number[]; model: string; before?: string }
  const NS: Record<string, number> = { User: 2, File: 6, Category: 14, Talk: 1 };
  let wiki: Record<string, Page>;
  let rights: string[];
  let writes: any[];
  let fail: (p: any) => any;
  let links: Record<string, string[]>;
  let pauses: number;
  let next: number;

  const ns = (title: string): number => NS[title.split(':')[0]] || 0;
  const put = (title: string, text = title, model = 'wikitext'): void => { wiki[title] = { id: ++next, text, revs: [++next], model }; };
  const target = (p: Page): string | null => { const m = /^#REDIRECT \[\[([^\]#]+)/.exec(p.text); return m && m[1]; };
  const error = (code: string, kind = 'row', unsure = false) => Object.assign(new Error(code), { code, kind, unsure });
  const shift = (from: string, to: string, quiet: boolean): any => {
    const there = wiki[to];
    if (there && !(target(there) === from && there.revs.length === 1)) return { from, to, errors: [{ text: `There is a page at ${to}` }] };
    wiki[to] = wiki[from];
    wiki[to].revs.push(++next);            // a move adds a version
    delete wiki[from];
    if (!quiet && wiki[to].model === 'wikitext') put(from, `#REDIRECT [[${to}]]`);
    return { from, to };
  };
  const under = (root: string): string[] => Object.keys(wiki).filter((t) => t.indexOf(root + '/') === 0);
  const redirectsTo = (title: string) => Object.keys(wiki).filter((t) => target(wiki[t]) === title).map((t) => ({ title: t, pageid: wiki[t].id }));
  const info = (title: string): any => {
    const q = wiki[title];
    const about = { title, ns: ns(title), associatedpage: ns(title) === 0 ? 'Talk:' + title : undefined, redirects: redirectsTo(title) };
    if (!q) return { ...about, missing: true };
    return {
      ...about, pageid: q.id, contentmodel: q.model, lastrevid: q.revs[q.revs.length - 1], new: q.revs.length === 1, redirect: !!target(q),
      actions: { move: true }, linkshere: (links[title] || []).map((t) => ({ title: t })),
      revisions: [{ revid: q.revs[q.revs.length - 1], slots: { main: { content: q.text } } }],
    };
  };

  const api: Api = {
    upload: async () => ({}), user: 'Mod', dryRun: false, can: (r) => rights.indexOf(r) !== -1, getAll: async () => [], pause: async (seconds) => { if (seconds >= 60) pauses++; return true; },
    get: async (p) => {
      if (p.list === 'allpages') {
        const found = Object.keys(wiki).filter((t) => ns(t) === p.apnamespace && t.slice(ns(t) ? t.indexOf(':') + 1 : 0).indexOf(p.apprefix as string) === 0);
        return { continue: found.length > (p.aplimit as number) ? {} : undefined, query: { allpages: found.slice(0, p.aplimit as number).map((title) => ({ title })) } };
      }
      const byId = (id: number) => { const t = Object.keys(wiki).filter((x) => wiki[x].id === id)[0]; return t ? info(t) : { pageid: id, missing: true }; };
      return { query: { pages: p.pageids ? (p.pageids as number[]).map(byId) : (p.titles as string[]).map(info) } };
    },
    write: async (p: any) => {
      const no = fail(p);
      if (no && !no.after) throw no;
      writes.push(p);
      if (p.action === 'edit') {
        const q = wiki[Object.keys(wiki).filter((t) => wiki[t].id === p.pageid)[0]];
        q.text = p.text;
        q.revs.push(++next);
        if (no) throw no.after;
        return { edit: { result: 'Success', newrevid: next } };
      }
      const quiet = p.noredirect && rights.indexOf('suppressredirect') !== -1;
      const main = shift(p.from, p.to, quiet);
      if (main.errors) throw new Error(main.errors[0].text);
      const answer: any = { from: p.from, to: p.to, redirectcreated: !!wiki[p.from] };
      const talk = ns(p.from) === 0 && p.movetalk;
      if (talk && wiki['Talk:' + p.from]) {
        const t = shift('Talk:' + p.from, 'Talk:' + p.to, quiet);
        if (t.errors) answer['talkmove-errors'] = t.errors; else Object.assign(answer, { talkfrom: t.from, talkto: t.to });
      }
      if (p.movesubpages) {
        if (ns(p.from) === 6) return { move: Object.assign(answer, { subpages: { errors: [{ text: 'Namespace "File" does not allow subpages.' }] } }) };
        const all = (from: string, to: string) => under(from).map((t) => shift(t, to + t.slice(from.length), quiet));
        answer.subpages = all(p.from, p.to);
        if (talk) answer['subpages-talk'] = all('Talk:' + p.from, 'Talk:' + p.to);
      }
      return { move: answer };
    },
  };

  const form = (o: any = {}) => Object.assign(tool.newForm(), { how: 'pairs', note: 'tidy' }, o);
  const pairs = (text: string, o: any = {}) => tool.check([], form(Object.assign({ pairs: text }, o)), api);
  /** Everything as text, without the ids */
  const state = () => Object.fromEntries(Object.keys(wiki).sort().map((t) => [t, wiki[t].text]));
  const go = async (text: string, o: any = {}) => {
    const rows = await pairs(text, o);
    for (const row of rows) if (row.selected && row.state !== 'blocked') row.result = await tool.run(row, form(o), api);
    return rows;
  };

  beforeEach(() => { wiki = {}; rights = []; writes = []; links = {}; next = 0; pauses = 0; fail = () => null; });

  it('blocks every move that can’t or shouldn’t happen', async () => {
    ['A', 'B', 'C', 'D', 'E', 'Busy', 'Category:X', 'File:F.png', 'G'].forEach((t) => put(t));
    const rows = await pairs('A|Busy\nB|Same\nC|Same\nD|E\nE|E2\nCategory:X|Category:Y\nFile:F.png|File:F.jpg\nG|Category:G\nGone|Z\nG2');
    expect(rows.map((r) => [r.title, r.state, r.notes[0]])).toEqual([
      ['A', 'blocked', 'There is a page at “Busy” already'],
      ['B', 'blocked', 'Several pages would become “Same”'],
      ['C', 'blocked', 'Several pages would become “Same”'],
      ['D', 'blocked', '“E” is in this list itself. Move that page first'],
      ['E', 'ready', '→ E2'],
      ['Category:X', 'blocked', 'Rename categories with Edit categories, so that their pages come along'],
      ['File:F.png', 'blocked', 'A file has to keep its type at the end of the title'],
      ['G', 'blocked', 'A page can’t become a category'],
      ['Gone', 'blocked', 'This page does not exist'],
      ['G2', 'blocked', 'Write it as: Old title | New title'],
    ]);
    expect(writes).toEqual([]);
  });

  it('changes part of the title on a list', async () => {
    ['Ado (utaite)', 'Eve'].forEach((t) => put(t));
    const rows = await tool.check(['Ado (utaite)', 'Eve'], form({ how: 'replace', find: ' (utaite)', put: '' }), api);
    expect(rows.map((r) => [r.state, r.data.to])).toEqual([['ready', 'Ado'], ['skipped', undefined]]);
  });

  it('says what links to the old title, and warns when that would break', async () => {
    put('A'); put('J', '{}', 'json'); put('A/songs.json', '{}', 'json'); put('A/x'); put('R', '#REDIRECT [[A/x]]');
    links = { A: ['X', 'Y', 'A'], 'A/x': ['Z'] };
    const [a, j] = await pairs('A|B\nJ|K');
    expect(a).toMatchObject({ state: 'warning', selected: true });
    expect(a.notes).toEqual(['→ B', '2 pages link to the old title. The redirect keeps that working', 'With 2 subpages',
      '1 JSON subpage can’t leave a redirect: whatever names the old address stops finding it',
      '1 page links to its subpages. The redirect keeps that working', '1 redirect is pointed at the new titles']);
    expect(j.notes[1]).toContain('can’t leave a redirect');
    expect((await pairs('A|B', { subpages: false }))[0].notes).toContain('Its 2 subpages stay at the old title');
    // Without the right, MediaWiki leaves a redirect whatever is asked
    expect((await pairs('A|B', { redirect: false }))[0].notes[1]).toContain('The redirect keeps that working');
    rights = ['suppressredirect'];
    expect((await pairs('A|B', { redirect: false }))[0].notes[1]).toContain('no redirect is left there');
  });

  it('moves a page with all that belongs to it, and puts everything back', async () => {
    put('A'); put('Talk:A', 'talk'); put('A/x'); put('Old', '#REDIRECT [[A#Songs]]'); put('B/other');
    const before = state();
    const [row] = await go('A|B');
    expect(row.result).toMatchObject({ message: 'Moved to B' });
    expect(row.result!.partial).toBeUndefined();
    expect(state()).toMatchObject({ B: 'A', A: '#REDIRECT [[B]]', 'Talk:B': 'talk', 'B/x': 'A/x', Old: '#REDIRECT [[B#Songs]]' });

    const undone = await tool.undo!(row, api);
    expect(undone).toEqual({ message: 'Moved back. A redirect stays at B', partial: undefined });
    expect(state()).toMatchObject(before);
    expect(wiki['B/other'].text).toBe('B/other');   // was there before, so it stays
  });

  it('does not let one row carry off the page of another', async () => {
    ['A', 'A/x', 'A/y', 'C', 'Talk:A', 'D'].forEach((t) => put(t));
    const rows = await pairs('A|B\nA/x|C2\nA/y|B/y\nC|A/new\nTalk:A|E\nD|D2');
    expect(rows.map((r) => [r.title, r.state])).toEqual([
      ['A', 'blocked'], ['A/x', 'ready'], ['A/y', 'ready'], ['C', 'ready'], ['Talk:A', 'ready'], ['D', 'ready'],
    ]);
    expect(rows[0].notes[0]).toContain('“A/x” would move along, but this list wants it somewhere else');
    expect((await pairs('A|B\nA/x'))[0].notes[0]).toContain('its own row can’t');
    // Also when that row can't move itself
    put('Busy');
    expect((await pairs('A|B\nA/x|Busy')).map((r) => r.state)).toEqual(['blocked', 'blocked']);
    expect((await pairs('A|B\nA/x|B/x\nTalk:A|Talk:B\nC|A/new')).map((r) => [r.state, r.notes[0]])).toEqual([
      ['ready', '→ B'], ['skipped', 'Moves along with “A”'], ['skipped', 'Moves along with “A”'],
      ['blocked', '“A/new” would move on with “A”. Move it in a run of its own'],
    ]);
    // A can't move, so nothing moves along with it
    put('B');
    expect((await pairs('A|B\nA/x|B/x')).map((r) => r.state)).toEqual(['blocked', 'ready']);
    delete wiki.B;
    // Nothing travels along, so the rows can't get in each other's way
    expect((await pairs('A|B\nA/x|C2', { subpages: false, talk: false })).map((r) => r.selected)).toEqual([true, true]);
  });

  it('undo takes back subpages of the talk page too, and leaves those that were there', async () => {
    ['A', 'A/x', 'Talk:A', 'Talk:A/arch', 'Talk:B/archive'].forEach((t) => put(t));
    const before = state();
    const [row] = await go('A|B');
    expect(wiki['Talk:B/arch'].text).toBe('Talk:A/arch');
    expect((await tool.undo!(row, api)).partial).toBeUndefined();
    expect(state()).toMatchObject(before);
    expect(target(wiki['Talk:B/archive'])).toBeNull();
  });

  it('undo never moves pages that took the place of ours', async () => {
    ['A', 'A/x', 'Talk:A'].forEach((t) => put(t));
    const [row] = await go('A|B');
    ['Talk:B', 'B/x'].forEach((t) => { shift(t, t + ' moved on', true); put(t, 'somebody else’s ' + t); });
    const undone = await tool.undo!(row, api);
    expect(undone.partial).toEqual(['Talk:B was moved or deleted since, so it was left alone', 'B/x was moved or deleted since, so it was left alone']);
    expect([wiki['Talk:B'].text, wiki['B/x'].text]).toEqual(['somebody else’s Talk:B', 'somebody else’s B/x']);
    expect(wiki.A.text).toBe('A');
  });

  it('undo waits at the limit, and can be tried again when it had to give up', async () => {
    put('A'); for (let i = 0; i < 4; i++) put('A/' + i);
    const [row] = await go('A|B');
    let refused = 2;
    fail = (p) => (p.action === 'move' && p.from === 'B/2' && refused-- > 0 ? error('ratelimited', 'wait') : null);
    expect((await tool.undo!(row, api)).partial).toBeUndefined();
    expect(pauses).toBe(2);

    wiki = {}; put('A'); put('A/1'); put('A/2'); put('Old', '#REDIRECT [[A]]');
    fail = () => null;
    const [again] = await go('A|B');
    fail = (p) => (p.from === 'B/1' ? error('assertuserfailed', 'halt') : null);
    const undone = await tool.undo!(again, api);
    expect(undone.partial).toHaveLength(3);
    fail = () => null;
    const rest = await tool.undo!(Object.assign({}, again, { result: undone }), api);
    expect(rest).toMatchObject({ partial: undefined, undo: undefined });
    expect([wiki.A.text, wiki['A/1'].text, wiki['A/2'].text, wiki.Old.text]).toEqual(['A', 'A/1', 'A/2', '#REDIRECT [[A]]']);
  });

  it('points redirects to moved subpages as well, and ones that moved themselves', async () => {
    put('A'); put('A/x'); put('A/1', '#REDIRECT [[A]]'); put('R', '#REDIRECT [[A/x]]');
    const [row] = await go('A|B');
    expect(row.result!.partial).toBeUndefined();
    expect([wiki.R.text, wiki['B/1'].text]).toEqual(['#REDIRECT [[B/x]]', '#REDIRECT [[B]]']);
    await tool.undo!(row, api);
    expect([wiki.R.text, wiki['A/1'].text]).toEqual(['#REDIRECT [[A/x]]', '#REDIRECT [[A]]']);
  });

  it('tries a move again after a database error, but never one that went through', async () => {
    put('A'); put('A/1'); put('A/2');
    const [row] = await go('A|B');
    let errors = 2;
    fail = (p) => (p.from === 'B/1' && errors-- > 0 ? error('internal_api_error_DBQueryError', 'row', true) : null);
    writes = [];
    expect((await tool.undo!(row, api)).partial).toBeUndefined();
    expect(writes.map((w) => w.from)).toEqual(['B', 'B/1', 'B/2']);

    fail = (p) => (p.from === 'B/2' ? error('internal_api_error_DBQueryError', 'row', true) : null);
    const [stuck] = await go('A|C');
    fail = (p) => (p.from === 'C/2' ? error('internal_api_error_DBQueryError', 'row', true) : null);
    const undone = await tool.undo!(stuck, api);
    expect(undone.partial).toEqual([
      'C/2 was not moved back: internal_api_error_DBQueryError', 'The redirect B/2 still points to C/2, because that page did not move back',
    ]);
    expect(undone.undo).toBeTruthy();
  });

  it('brings back the redirect whose place it took', async () => {
    rights = ['suppressredirect'];
    put('A'); put('B', '#REDIRECT [[A]]');
    const [row] = await go('A|B', { redirect: false });
    await tool.undo!(row, api);
    expect(state()).toEqual({ A: 'A', B: '#REDIRECT [[A]]' });
  });

  it('brings back redirects at the titles of subpages and the talk page as well', async () => {
    rights = ['suppressredirect'];
    put('A'); put('A/x'); put('Talk:A'); put('B/x', '#REDIRECT [[A/x]]'); put('Talk:B', '#REDIRECT [[Talk:A]]');
    const before = state();
    const [row] = await go('A|B', { redirect: false });
    expect(row.result!.partial).toBeUndefined();
    await tool.undo!(row, api);
    expect(state()).toEqual(before);
  });

  it('names what undo leaves behind when the ids could not be read after the move', async () => {
    put('A'); put('A/x'); put('Talk:A');
    const [row] = await pairs('A|B');
    const get = api.get;
    api.get = (p) => (wiki.B && String(p.titles).indexOf('B/x') !== -1 ? Promise.reject(error('http', 'halt', true)) : get(p));
    try { row.result = await tool.run(row, form(), api); } finally { api.get = get; }
    expect(row.result.partial![0]).toContain('undo may leave it behind');
    const undone = await tool.undo!(row, api);
    expect(undone.partial).toHaveLength(2);
    expect(undone.undo).toBeTruthy();
    expect(wiki.A.text).toBe('A');
  });

  it('does not point a redirect at a page that took the old title', async () => {
    rights = ['suppressredirect'];
    put('A'); put('A/x'); put('R', '#REDIRECT [[A/x]]');
    const [row] = await go('A|B', { redirect: false });
    put('A/x', 'somebody else');
    expect((await tool.undo!(row, api)).partial).toEqual([
      'B/x was not moved back: There is a page at A/x', 'The redirect R still points to B/x, because that page did not move back',
    ]);
    expect(wiki.R.text).toBe('#REDIRECT [[B/x]]');
  });

  it('does not call a redirect unchanged when only the answer was lost', async () => {
    put('A'); put('Old', '#REDIRECT [[A]]');
    fail = (p) => (p.action === 'edit' ? { after: error('http', 'halt', true) } : null);
    const [row] = await go('A|B');
    expect(row.result!.partial).toBeUndefined();
    expect((row.result!.undo as any).redirects).toHaveLength(1);
  });

  it('moves files without asking for subpages, and says when a page is a redirect', async () => {
    put('File:F.png'); put('R', '#REDIRECT [[Z]]');
    const rows = await go('File:F.png|File:G.png\nR|S');
    expect(rows[0].result!.partial).toBeUndefined();
    expect(rows[1].notes).toContain('This page is a redirect: only the redirect moves, not the page it points to');
  });

  it('leaves no trace when undone by somebody who may leave none', async () => {
    rights = ['suppressredirect'];
    put('A'); put('A/x');
    const before = state();
    const [row] = await go('A|B', { redirect: false });
    expect(wiki.A).toBeUndefined();
    await tool.undo!(row, api);
    expect(state()).toEqual(before);
  });

  it('moves over a redirect to the page itself, but not over one with a history', async () => {
    put('A'); put('B', '#REDIRECT [[A]]');
    expect((await pairs('A|B'))[0].notes).toEqual(['→ B', 'Takes the place of a redirect to it']);
    wiki.B.revs.push(99);
    expect((await pairs('A|B'))[0].state).toBe('blocked');
  });

  it('names everything that did not come along', async () => {
    put('A'); put('Talk:A'); put('Talk:B'); put('A/x'); put('B/x'); put('Old', '#REDIRECT [[A]]');
    fail = (p) => (p.action === 'edit' ? error('Protected') : null);
    const [row] = await go('A|B');
    expect(row.result!.partial).toEqual([
      'Talk page: There is a page at Talk:B', 'A/x: There is a page at B/x', 'The redirect Old was not pointed to B: Protected',
    ]);
    await tool.undo!(row, api);
    expect(wiki['Talk:B'].text).toBe('Talk:B');     // never ours to move
    expect(wiki.A.text).toBe('A');
  });

  it('moves nothing when another page is at the old title by then', async () => {
    put('A');
    const [row] = await pairs('A|B');
    delete wiki.A; put('A', 'a different page');
    await expect(tool.run(row, form(), api)).rejects.toThrow('no longer at the old title');
    expect(writes).toEqual([]);
  });

  it('an ordinary edit in between does not matter', async () => {
    put('A');
    const [row] = await pairs('A|B');
    wiki.A.revs.push(77);
    expect((await tool.run(row, form(), api)).message).toBe('Moved to B');
  });

  it('refuses to undo when another page took the new title', async () => {
    put('A');
    const [row] = await go('A|B');
    delete wiki.B; put('B', 'someone else');
    writes = [];
    await expect(tool.undo!(row as Row, api)).rejects.toThrow('by hand');
    expect(writes).toEqual([]);
  });

  it('leaves a redirect alone that was edited since, and says so', async () => {
    put('A'); put('Old', '#REDIRECT [[A]]');
    const [row] = await go('A|B');
    wiki.Old.text = 'an article now'; wiki.Old.revs.push(500);
    expect((await tool.undo!(row, api)).partial).toEqual(['The redirect Old was not pointed to A: its text is unusual or was changed']);
    expect(wiki.Old.text).toBe('an article now');
  });

  it('keeps to 8 moves a minute without noratelimit', () => {
    expect(60000 / tool.gap!(api)).toBeLessThan(8);
    rights = ['noratelimit'];
    expect(tool.gap!(api)).toBe(1000);
  });

  it('says what is wrong with the form', () => {
    expect(tool.problem(form({ pairs: ' ' }), api)).toBe('Add at least one pair of titles');
    expect(tool.problem(form({ how: 'replace' }), api)).toBe('Fill in the text to find');
    expect(tool.problem(form({ how: 'replace', find: 'a', put: 'a' }), api)).toBe('The old and the new text are the same');
    expect(tool.problem(form({ how: 'replace', find: 'a' }), api)).toBeNull();
  });
});
