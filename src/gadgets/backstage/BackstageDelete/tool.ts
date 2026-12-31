/** Delete pages: what speaks against it, the deletion, and bringing pages back. */
import type { Api, Row, RowResult, Titles, Tool } from '../BackstageCore/types.js';
import { fields } from './fields.js';

const NS_FILE = 6;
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

/** The version that would come back on top. Undelete restores everything that was ever deleted. */
async function newestDeleted(title: string, api: Api): Promise<number | null> {
  const { query } = await api.get({ action: 'query', prop: 'deletedrevisions', drvprop: 'ids', drvlimit: 1, titles: [title] });
  const found = query.pages[0].deletedrevisions;
  return found && found[0] ? found[0].revid : null;
}

/** File versions deleted earlier, or null when the wiki would not say */
async function deletedFiles(title: string, api: Api): Promise<number | null> {
  const name = title.slice(title.indexOf(':') + 1);
  try {
    return (await api.getAll({ list: 'filearchive', fafrom: name, fato: name, falimit: 'max' }, 'filearchive')).length;
  } catch (_e) {
    return null;
  }
}

/** The talk pages that exist, by the title of the page they belong to */
async function talkPages(titles: string[], api: Api): Promise<Record<string, string>> {
  const { query } = await api.get({ action: 'query', prop: 'info', inprop: 'talkid|associatedpage', titles });
  const talk: Record<string, string> = Object.create(null);
  query.pages.forEach((p: any) => { if (p.talkid) talk[p.title] = p.associatedpage; });
  return talk;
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
    settings: (form) => ([] as string[]).concat(
      form.talk ? 'Their talk pages are deleted too' : [],
      form.protect ? 'Afterwards only sysops and content moderators can create these pages again' : [],
    ),
    action: (count) => `Delete ${count} ${count === 1 ? 'page' : 'pages'}`,

    async check(inputs, form, api) {
      const rows = await titles.resolveTitles(inputs, api, 'delete');
      const { query } = await api.get({ action: 'query', meta: 'siteinfo', siprop: 'general' });
      rows.forEach((row) => {
        if (row.state === 'blocked' || row.title !== query.general.mainpage) return;
        row.state = 'blocked';
        row.selected = false;
        row.notes = ['This is the main page'];
      });

      const listed: Record<string, boolean> = Object.create(null);
      const live = rows.filter((row) => row.state !== 'blocked');
      live.forEach((row) => { listed[row.title] = true; });

      for (let i = 0; i < live.length; i += BATCH) {
        const batch = live.slice(i, i + BATCH);
        const { pages, all } = await uses(batch.map((row) => row.title), api);
        const talk = form.talk ? await talkPages(batch.map((row) => row.title), api) : {};
        const talkVersions = Object.keys(talk).length ? (await uses(Object.keys(talk).map((title) => talk[title]), api)).pages : {};
        for (const row of batch) {
          const use = pages[row.title];
          const warn = (note: string): void => { row.state = 'warning'; row.notes.push(note); };
          // Pages of this list count too: they may be unticked, fail, or come after Stop
          const others = (list: string[]): number => list.filter((title) => title !== row.title).length;
          const here = (list: string[]): string => {
            const n = list.filter((title) => title !== row.title && listed[title]).length;
            return n ? ` (${n} of them in this list)` : '';
          };
          if (row.data.redirect) row.notes.push('A redirect');
          if (!use || !all) warn('Not everything that links here could be counted');
          if (talk[row.title]) {
            row.notes.push('Its talk page goes too');
            const earlier = talkVersions[talk[row.title]];
            if (earlier && earlier.versions) warn(`Undo would also bring back ${several(earlier.versions, 'version', 'versions')} of the talk page deleted earlier`);
          }
          if (row.data.ns === NS_FILE) {
            const files = await deletedFiles(row.title, api);
            if (files === null) warn('Could not find out whether versions of this file were deleted earlier. Undo would bring them back too');
            else if (files) warn(`Undo would also bring back ${several(files, 'file version', 'file versions')} deleted earlier`);
          }
          if (!use) continue;
          const links = others(use.links);
          const used = others(use.used);
          const shown = others(use.shown);
          if (links) warn(`${several(links, 'page links', 'pages link')} here${here(use.links)}`);
          if (used) warn(`Used as a template on ${several(used, 'page', 'pages')}${here(use.used)}`);
          if (shown) warn(`Shown on ${several(shown, 'page', 'pages')}${here(use.shown)}`);
          if (row.data.ns === NS_CATEGORY && use.members) warn(`${several(use.members, 'page is', 'pages are')} still in this category`);
          if (row.data.ns === NS_MEDIAWIKI) warn('This is a message of the wiki’s interface');
          if (use.versions) warn(`Undo would also bring back ${several(use.versions, 'version', 'versions')} deleted earlier`);
        }
      }
      return rows;
    },

    async run(row, form, api): Promise<RowResult> {
      const { query } = await api.get({ action: 'query', prop: 'info', inprop: 'talkid|associatedpage', titles: [row.title] });
      const now = query.pages[0];
      if (now.missing) return { skipped: true, message: 'Already deleted' };
      if (now.lastrevid !== row.revid) throw new Error('The page changed after the check. Check it again.');

      // Remembered by revision, so that undo knows what this run deleted and what it didn't
      let talk: { title: string; revid: number } | null = null;
      if (form.talk && now.talkid) {
        const answer = await api.get({ action: 'query', prop: 'info', titles: [now.associatedpage] });
        talk = { title: now.associatedpage, revid: answer.query.pages[0].lastrevid };
      }

      const reason = `${String(form.note).trim()} (via Backstage)`;
      const answer = await api.write({ action: 'delete', title: row.title, reason, deletetalk: !!talk });
      if (answer.dryRun) return { message: 'Would be deleted' };
      const result: RowResult = {
        message: answer.delete && answer.delete.scheduled ? 'The wiki deletes it in the background, because it has many versions' : 'Deleted',
        undo: { talk },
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
      const waiting = 'The wiki is still deleting this page in the background. Try again in a few minutes';
      if (query.pages[0].lastrevid === row.revid) throw new Error(waiting);
      if (!query.pages[0].missing) throw new Error('There is a page at this title again, so it has to be restored by hand');
      if (await newestDeleted(row.title, api) !== row.revid) {
        throw new Error('This title was used and deleted again since, so it has to be restored by hand');
      }
      const { talk } = (row.result as RowResult).undo as { talk: { title: string; revid: number } | null };
      let withTalk = false;
      if (talk) {
        const there = await api.get({ action: 'query', prop: 'info', titles: [talk.title] });
        if (there.query.pages[0].lastrevid === talk.revid) throw new Error(waiting);
        withTalk = !!there.query.pages[0].missing && await newestDeleted(talk.title, api) === talk.revid;
      }
      await api.write({ action: 'undelete', title: row.title, undeletetalk: withTalk, reason: 'Undid a deletion (via Backstage)' });
      return { message: 'Restored', partial: talk && !withTalk ? ['Its talk page was used again since, so that was left alone'] : undefined };
    },
  };
}
