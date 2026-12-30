import * as titles from '../BackstageCore/titles.js';
import type { Api, Row } from '../BackstageCore/types.js';
import { createTool } from './tool.js';

const tool = createTool(titles);

describe('Delete pages', () => {
  let pages: Record<string, any>;
  let writes: any[];
  let fail: Record<string, string>;
  let more: number;
  const named = (list?: string[]) => (list || []).map((title) => ({ title }));
  const api: Api = {
    user: 'Mod', dryRun: false, can: () => true, getAll: async () => [],
    get: async (p) => {
      if (p.meta === 'siteinfo') return { query: { general: { mainpage: 'Utaite Wiki' } } };
      const goesOn = String(p.prop).indexOf('linkshere') !== -1 && more-- > 0;
      return {
        continue: goesOn ? { lhcontinue: 'x' } : undefined,
        query: { pages: (p.titles as string[]).map((title) => {
          const q = pages[title];
          if (!q) return { title, missing: true };
          return {
            title, ns: q.ns || 0, contentmodel: 'wikitext', lastrevid: q.rev || 10, redirect: q.redirect, actions: { delete: q.can !== false },
            linkshere: named(q.links), transcludedin: named(q.used), fileusage: named(q.shown), categoryinfo: q.members ? { size: q.members } : undefined,
            deletedrevisions: q.old ? Array.from({ length: q.old }, () => ({})) : undefined,
          };
        }) },
      };
    },
    write: async (p) => {
      if (fail[p.action as string]) throw new Error(fail[p.action as string]);
      writes.push(p);
      return { [p.action as string]: { title: p.title } };
    },
  };
  const form = (o: any = {}) => Object.assign(tool.newForm(), { note: 'spam' }, o);
  const check = (...list: string[]) => tool.check(list, form(), api);
  const row = (o: any = {}): Row => Object.assign({ id: 0, input: 'A', title: 'A', state: 'ready', notes: [], selected: true, revid: 10, data: {} }, o);

  beforeEach(() => { pages = {}; writes = []; fail = {}; more = 0; });

  it('says what speaks against a deletion', async () => {
    pages = {
      Lonely: {}, Linked: { links: ['X', 'Y'] }, 'Template:T': { ns: 10, used: ['X'] }, 'File:F.png': { ns: 6, shown: ['X'] },
      'Category:C': { ns: 14, members: 3 }, 'MediaWiki:M': { ns: 8 }, Back: { old: 2 }, 'Utaite Wiki': {}, Locked: { can: false }, R: { redirect: true },
    };
    const rows = await check(...Object.keys(pages), 'Gone');
    expect(rows.map((r) => [r.title, r.state, r.notes[0]])).toEqual([
      ['Lonely', 'ready', undefined],
      ['Linked', 'warning', '2 pages link here'],
      ['Template:T', 'warning', 'Used as a template on 1 page'],
      ['File:F.png', 'warning', 'Shown on 1 page'],
      ['Category:C', 'warning', '3 pages are still in this category'],
      ['MediaWiki:M', 'warning', 'This is a message of the wiki’s interface'],
      ['Back', 'warning', 'Undo would also bring back 2 versions deleted earlier'],
      ['Utaite Wiki', 'blocked', 'This is the main page'],
      ['Locked', 'blocked', 'You can’t delete this page'],
      ['R', 'ready', 'A redirect'],
      ['Gone', 'blocked', 'This page does not exist'],
    ]);
    expect(tool.warningsSelected).toBe(false);
    expect(writes).toEqual([]);
  });

  it('does not count links from pages that go too', async () => {
    pages = { A: { links: ['B'] }, B: { links: ['A', 'B'] } };
    expect((await check('A', 'B')).map((r) => r.state)).toEqual(['ready', 'ready']);
  });

  it('never says "no links" when it could not count them', async () => {
    pages = { A: {} };
    more = 99;
    expect((await check('A'))[0]).toMatchObject({ state: 'warning', notes: ['Not everything that links here could be counted'] });
  });

  it('deletes with the reason, and the talk page only when asked', async () => {
    pages = { A: {} };
    expect(await tool.run(row(), form(), api)).toEqual({ message: 'Deleted', undo: { talk: false } });
    await tool.run(row(), form({ talk: true }), api);
    expect(writes).toEqual([
      { action: 'delete', title: 'A', reason: 'spam (Backstage)', deletetalk: false },
      { action: 'delete', title: 'A', reason: 'spam (Backstage)', deletetalk: true },
    ]);
  });

  it('leaves a page alone that changed after the check, and skips one that is gone', async () => {
    pages = { A: { rev: 11 } };
    await expect(tool.run(row(), form(), api)).rejects.toThrow('changed after the check');
    pages = {};
    expect(await tool.run(row(), form(), api)).toEqual({ skipped: true, message: 'Already deleted' });
    expect(writes).toEqual([]);
  });

  it('a page that could not be protected still counts as deleted, and can be undone', async () => {
    pages = { A: {} };
    fail.protect = 'No';
    expect(await tool.run(row(), form({ protect: true }), api)).toEqual({
      message: 'Deleted', undo: { talk: false }, partial: ['Not protected against re-creation: No'],
    });
  });

  it('protects against re-creation as part of the row', async () => {
    pages = { A: {} };
    await tool.run(row(), form({ protect: true }), api);
    expect(writes[1]).toMatchObject({ action: 'protect', title: 'A', protections: 'create=sysop', expiry: 'infinite' });
  });

  it('restores what it deleted, but not over a new page', async () => {
    const gone = row({ result: { undo: { talk: true } } });
    await tool.undo!(gone, api);
    expect(writes).toEqual([{ action: 'undelete', title: 'A', undeletetalk: true, reason: 'Undid a deletion (Backstage)' }]);
    pages = { A: {} };
    await expect(tool.undo!(gone, api)).rejects.toThrow('by hand');
    expect(writes).toHaveLength(1);
  });
});
