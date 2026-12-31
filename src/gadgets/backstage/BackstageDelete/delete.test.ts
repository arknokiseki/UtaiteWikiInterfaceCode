import * as titles from '../BackstageCore/titles.js';
import type { Api, Row } from '../BackstageCore/types.js';
import { createTool } from './tool.js';

const tool = createTool(titles);

describe('Delete pages', () => {
  let pages: Record<string, any>;
  let writes: any[];
  let fail: Record<string, string>;
  let more: number;
  /** Deleted versions by title, newest first */
  let history: Record<string, number[]>;
  let files: number | null;
  const named = (list?: string[]) => (list || []).map((title) => ({ title }));
  const api: Api = {
    upload: async () => ({}), user: 'Mod', dryRun: false, pause: async () => false, can: () => true,
    getAll: async () => { if (files === null) throw new Error('No'); return Array.from({ length: files }, () => ({})); },
    get: async (p) => {
      if (p.meta === 'siteinfo') return { query: { general: { mainpage: 'Utaite Wiki' } } };
      const goesOn = String(p.prop).indexOf('linkshere') !== -1 && more-- > 0;
      return {
        continue: goesOn ? { lhcontinue: 'x' } : undefined,
        query: { pages: (p.titles as string[]).map((title) => {
          const q = pages[title];
          const old = (history[title] || []).map((revid) => ({ revid }));
          if (!q) return { title, missing: true, deletedrevisions: old.length ? old : undefined };
          const talk = title.replace(/^/, 'Talk:');
          return {
            title, ns: q.ns || 0, contentmodel: 'wikitext', lastrevid: q.rev || 10, redirect: q.redirect, actions: { delete: q.can !== false },
            linkshere: named(q.links), transcludedin: named(q.used), fileusage: named(q.shown), categoryinfo: q.members ? { size: q.members } : undefined,
            deletedrevisions: old.length ? old : undefined, talkid: pages[talk] ? 5 : undefined, associatedpage: talk,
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

  beforeEach(() => { pages = {}; writes = []; fail = {}; more = 0; history = {}; files = 0; });

  it('says what speaks against a deletion', async () => {
    pages = {
      Lonely: {}, Linked: { links: ['X', 'Y'] }, 'Template:T': { ns: 10, used: ['X'] }, 'File:F.png': { ns: 6, shown: ['X'] },
      'Category:C': { ns: 14, members: 3 }, 'MediaWiki:M': { ns: 8 }, Back: {}, 'Utaite Wiki': {}, Locked: { can: false }, R: { redirect: true },
    };
    history = { Back: [2, 1] };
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

  it('counts pages of the same list too, since they may stay after all, but not a page itself', async () => {
    pages = { 'Template:T': { ns: 10, used: ['Article'] }, Article: { links: ['X', 'Template:T'] }, Self: { links: ['Self'] } };
    const rows = await check('Template:T', 'Article', 'Self');
    expect(rows.map((r) => [r.state, r.notes[0]])).toEqual([
      ['warning', 'Used as a template on 1 page (1 of them in this list)'],
      ['warning', '2 pages link here (1 of them in this list)'],
      ['ready', undefined],
    ]);
  });

  it('names what undo would bring back with files and talk pages', async () => {
    pages = { 'File:F.png': { ns: 6 }, A: {}, 'Talk:A': {} };
    files = 2;
    history = { 'Talk:A': [3] };
    const rows = await tool.check(['File:F.png', 'A'], form({ talk: true }), api);
    expect(rows[0].notes).toEqual(['Undo would also bring back 2 file versions deleted earlier']);
    expect(rows[1]).toMatchObject({ state: 'warning', notes: ['Its talk page goes too', 'Undo would also bring back 1 version of the talk page deleted earlier'] });
    files = null;
    expect((await check('File:F.png'))[0]).toMatchObject({ state: 'warning' });
  });

  it('says in words what else will happen', () => {
    expect(tool.settings(form())).toEqual([]);
    expect(tool.settings(form({ talk: true, protect: true }))).toHaveLength(2);
  });

  it('never says "no links" when it could not count them', async () => {
    pages = { A: {} };
    more = 99;
    expect((await check('A'))[0]).toMatchObject({ state: 'warning', notes: ['Not everything that links here could be counted'] });
  });

  it('deletes with the reason, and the talk page only when asked', async () => {
    pages = { A: {}, 'Talk:A': { rev: 21 } };
    expect(await tool.run(row(), form(), api)).toEqual({ message: 'Deleted', undo: { talk: null } });
    expect(await tool.run(row(), form({ talk: true }), api)).toEqual({ message: 'Deleted', undo: { talk: { title: 'Talk:A', revid: 21 } } });
    expect(writes).toEqual([
      { action: 'delete', title: 'A', reason: 'spam (via Backstage)', deletetalk: false },
      { action: 'delete', title: 'A', reason: 'spam (via Backstage)', deletetalk: true },
    ]);
  });

  it('remembers no talk page when there was none', async () => {
    pages = { A: {} };
    expect((await tool.run(row(), form({ talk: true }), api)).undo).toEqual({ talk: null });
    expect(writes[0].deletetalk).toBe(false);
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
      message: 'Deleted', undo: { talk: null }, partial: ['Not protected against re-creation: No'],
    });
  });

  it('protects against re-creation as part of the row', async () => {
    pages = { A: {} };
    await tool.run(row(), form({ protect: true }), api);
    expect(writes[1]).toMatchObject({ action: 'protect', title: 'A', protections: 'create=sysop', expiry: 'infinite' });
  });

  it('restores what it deleted, but not over a new page', async () => {
    const gone = row({ result: { undo: { talk: { title: 'Talk:A', revid: 21 } } } });
    history = { A: [10, 4], 'Talk:A': [21] };
    await tool.undo!(gone, api);
    expect(writes).toEqual([{ action: 'undelete', title: 'A', undeletetalk: true, reason: 'Undid a deletion (via Backstage)' }]);
    pages = { A: { rev: 50 } };
    await expect(tool.undo!(gone, api)).rejects.toThrow('by hand');
    // The very same version: a big page is deleted in the background
    pages = { A: { rev: 10 } };
    await expect(tool.undo!(gone, api)).rejects.toThrow('still deleting');
    pages = { 'Talk:A': { rev: 21 } };
    await expect(tool.undo!(gone, api)).rejects.toThrow('still deleting');
    expect(writes).toHaveLength(1);
  });

  it('does not restore when somebody else’s version would come back on top', async () => {
    history = { A: [99, 10] };
    await expect(tool.undo!(row({ result: { undo: { talk: null } } }), api)).rejects.toThrow('used and deleted again');
    expect(writes).toEqual([]);
  });

  it('leaves a talk page alone that was used again', async () => {
    const gone = row({ result: { undo: { talk: { title: 'Talk:A', revid: 21 } } } });
    history = { A: [10], 'Talk:A': [21] };
    pages = { 'Talk:A': {} };
    expect((await tool.undo!(gone, api)).partial).toHaveLength(1);
    pages = {};
    history['Talk:A'] = [30, 21];
    expect((await tool.undo!(gone, api)).partial).toHaveLength(1);
    expect(writes.map((w) => w.undeletetalk)).toEqual([false, false]);
  });
});
