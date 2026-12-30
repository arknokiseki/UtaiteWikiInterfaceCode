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
  let fail: (p: any) => string | null;
  let links: Record<string, string[]>;
  let next: number;

  const ns = (title: string): number => NS[title.split(':')[0]] || 0;
  const put = (title: string, text = title, model = 'wikitext'): void => { wiki[title] = { id: ++next, text, revs: [++next], model }; };
  const target = (p: Page): string | null => { const m = /^#REDIRECT \[\[([^\]#]+)/.exec(p.text); return m && m[1]; };
  const shift = (from: string, to: string, quiet: boolean): any => {
    const there = wiki[to];
    if (there && !(target(there) === from && there.revs.length === 1)) return { from, to, errors: [{ text: `There is a page at ${to}` }] };
    wiki[to] = wiki[from];
    delete wiki[from];
    if (!quiet && wiki[to].model === 'wikitext') put(from, `#REDIRECT [[${to}]]`);
    return { from, to };
  };

  const api: Api = {
    user: 'Mod', dryRun: false, can: (r) => rights.indexOf(r) !== -1, getAll: async () => [],
    get: async (p) => {
      if (p.list === 'allpages') {
        const found = Object.keys(wiki).filter((t) => ns(t) === p.apnamespace && t.slice(t.indexOf(':') + 1).indexOf(p.apprefix as string) === 0);
        return { continue: found.length > (p.aplimit as number) ? {} : undefined, query: { allpages: found.slice(0, p.aplimit as number).map((title) => ({ title })) } };
      }
      return { query: { pages: (p.titles as string[]).map((title) => {
        const q = wiki[title];
        const redirects = Object.keys(wiki).filter((t) => target(wiki[t]) === title).map((t) => ({ title: t }));
        if (!q) return { title, ns: ns(title), missing: true, redirects };
        return {
          title, ns: ns(title), pageid: q.id, contentmodel: q.model, lastrevid: q.revs[q.revs.length - 1], new: q.revs.length === 1, redirect: !!target(q),
          actions: { move: true }, redirects, linkshere: (links[title] || []).map((t) => ({ title: t })),
          revisions: [{ revid: q.revs[q.revs.length - 1], slots: { main: { content: q.text } } }],
        };
      }) } };
    },
    write: async (p: any) => {
      const no = fail(p);
      if (no) throw new Error(no);
      writes.push(p);
      if (p.action === 'edit') {
        const q = wiki[p.title];
        if (p.undo) q.text = q.before as string; else { q.before = q.text; q.text = p.text; }
        q.revs.push(++next);
        return { edit: { result: 'Success', newrevid: next } };
      }
      const quiet = p.noredirect && rights.indexOf('suppressredirect') !== -1;
      const main = shift(p.from, p.to, quiet);
      if (main.errors) throw new Error(main.errors[0].text);
      const answer: any = { from: p.from, to: p.to, redirectcreated: !!wiki[p.from], subpages: [] };
      if (p.movetalk && wiki['Talk:' + p.from]) {
        const talk = shift('Talk:' + p.from, 'Talk:' + p.to, quiet);
        if (talk.errors) answer['talkmove-errors'] = talk.errors; else Object.assign(answer, { talkfrom: talk.from, talkto: talk.to });
      }
      if (p.movesubpages) {
        answer.subpages = Object.keys(wiki).filter((t) => t.indexOf(p.from + '/') === 0)
          .map((t) => shift(t, p.to + t.slice(p.from.length), quiet));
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

  beforeEach(() => { wiki = {}; rights = []; writes = []; links = {}; next = 0; fail = () => null; });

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
    put('A'); put('J', '{}', 'json'); put('A/songs.json', '{}', 'json'); put('A/x');
    links = { A: ['X', 'Y', 'A'] };
    const [a, j] = await pairs('A|B\nJ|K');
    expect(a).toMatchObject({ state: 'warning', selected: true });
    expect(a.notes).toEqual(['→ B', '2 pages link to the old title. The redirect keeps that working', 'With 2 subpages',
      '1 JSON subpage can’t leave a redirect: whatever names the old address stops finding it']);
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
    fail = (p) => (p.action === 'edit' ? 'Protected' : null);
    const [row] = await go('A|B');
    expect(row.result!.partial).toEqual([
      'Talk page: There is a page at Talk:B', 'A/x: There is a page at B/x', 'The redirect Old still points to the old title: Protected',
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
    expect((await tool.undo!(row, api)).partial).toEqual(['The redirect Old still points to B: it was edited since']);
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
