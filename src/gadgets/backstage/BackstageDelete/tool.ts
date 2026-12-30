/** Delete pages: what speaks against it, the deletion, and bringing pages back. */
import type { Api, Row, RowResult, Titles, Tool } from '../BackstageCore/types.js';
import { fields } from './fields.js';

const NS_MEDIAWIKI = 8;
const NS_CATEGORY = 14;
const BATCH = 50;
/** Requests per 50 pages before counting links is given up */
const ROUNDS = 10;

interface Use { links: string[]; used: string[]; shown: string[]; members: number; versions: number }

/** Who needs these pages. `all` is false when the wiki had more than could be read. */
async function uses(titles: string[], api: Api): Promise<{ pages: Record<string, Use>; all: boolean }> {
  const pages: Record<string, Use> = Object.create(null);
  let next: Record<string, unknown> | undefined = {};
  let round = 0;
  for (; next && round < ROUNDS; round++) {
    const answer: any = await api.get(Object.assign({
      action: 'query', prop: 'linkshere|transcludedin|fileusage|categoryinfo|deletedrevisions', titles,
      lhprop: 'title', lhlimit: 'max', tiprop: 'title', tilimit: 'max', fuprop: 'title', fulimit: 'max', drvprop: 'ids', drvlimit: 'max',
    }, next));
    ((answer.query && answer.query.pages) || []).forEach((p: any) => {
      const page = pages[p.title] || (pages[p.title] = { links: [], used: [], shown: [], members: 0, versions: 0 });
      const names = (list: any[] | undefined): string[] => (list || []).map((x) => x.title);
      page.links = page.links.concat(names(p.linkshere));
      page.used = page.used.concat(names(p.transcludedin));
      page.shown = page.shown.concat(names(p.fileusage));
      if (p.categoryinfo) page.members = p.categoryinfo.size;
      page.versions += (p.deletedrevisions || []).length;
    });
    next = answer.continue;
  }
  return { pages, all: !next };
}

const several = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export function createTool(titles: Titles): Tool {
  return {
    id: 'delete',
    label: 'Delete pages',
    needsReason: true,
    warningsSelected: false,
    typedConfirmAbove: 10,
    destructive: true,
    fields,
    newForm: () => ({ talk: false, protect: false, note: '' }),
    needsList: () => true,
    problem: () => null,
    action: (count) => `Delete ${count} ${count === 1 ? 'page' : 'pages'}`,

    async check(inputs, _form, api) {
      const rows = await titles.resolveTitles(inputs, api, 'delete');
      const { query } = await api.get({ action: 'query', meta: 'siteinfo', siprop: 'general' });
      rows.forEach((row) => {
        if (row.state === 'blocked' || row.title !== query.general.mainpage) return;
        row.state = 'blocked';
        row.selected = false;
        row.notes = ['This is the main page'];
      });

      const going: Record<string, boolean> = Object.create(null);
      const live = rows.filter((row) => row.state !== 'blocked');
      live.forEach((row) => { going[row.title] = true; });

      for (let i = 0; i < live.length; i += BATCH) {
        const batch = live.slice(i, i + BATCH);
        const { pages, all } = await uses(batch.map((row) => row.title), api);
        batch.forEach((row) => {
          const use = pages[row.title];
          const warn = (note: string): void => { row.state = 'warning'; row.notes.push(note); };
          // Pages that go as well don't miss anything
          const left = (list: string[]): number => list.filter((title) => !going[title]).length;
          if (row.data.redirect) row.notes.push('A redirect');
          if (!use || !all) warn('Not everything that links here could be counted');
          if (!use) return;
          const links = left(use.links);
          const used = left(use.used);
          const shown = left(use.shown);
          if (links) warn(`${several(links, 'page links', 'pages link')} here`);
          if (used) warn(`Used as a template on ${several(used, 'page', 'pages')}`);
          if (shown) warn(`Shown on ${several(shown, 'page', 'pages')}`);
          if (row.data.ns === NS_CATEGORY && use.members) warn(`${several(use.members, 'page is', 'pages are')} still in this category`);
          if (row.data.ns === NS_MEDIAWIKI) warn('This is a message of the wiki’s interface');
          if (use.versions) warn(`Undo would also bring back ${several(use.versions, 'version', 'versions')} deleted earlier`);
        });
      }
      return rows;
    },

    async run(row, form, api): Promise<RowResult> {
      const { query } = await api.get({ action: 'query', prop: 'info', titles: [row.title] });
      const now = query.pages[0];
      if (now.missing) return { skipped: true, message: 'Already deleted' };
      if (now.lastrevid !== row.revid) throw new Error('The page changed after the check. Check it again.');

      const reason = `${String(form.note).trim()} (Backstage)`;
      const answer = await api.write({ action: 'delete', title: row.title, reason, deletetalk: !!form.talk });
      if (answer.dryRun) return { message: 'Would be deleted' };
      const result: RowResult = {
        message: answer.delete && answer.delete.scheduled ? 'The wiki deletes it in the background, because it has many versions' : 'Deleted',
        undo: { talk: !!form.talk },
      };
      if (form.protect) {
        try {
          await api.write({ action: 'protect', title: row.title, protections: 'create=sysop', expiry: 'infinite', reason });
        } catch (e) {
          // The page is gone, so the row must not look as if nothing had happened
          result.partial = [`Not protected against re-creation: ${(e as Error).message}`];
        }
      }
      return result;
    },

    async undo(row: Row, api) {
      const { query } = await api.get({ action: 'query', prop: 'info', titles: [row.title] });
      if (!query.pages[0].missing) throw new Error('There is a page at this title again, so it has to be restored by hand');
      const undo = (row.result as RowResult).undo as { talk: boolean };
      await api.write({ action: 'undelete', title: row.title, undeletetalk: undo.talk, reason: 'Undid a deletion (Backstage)' });
      return { message: 'Restored' };
    },
  };
}
