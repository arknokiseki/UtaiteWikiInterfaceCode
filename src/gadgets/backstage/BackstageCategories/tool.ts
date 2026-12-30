/** Edit categories: what is checked, what is saved, and how it is undone. */
import type { Api, Form, Row, RowResult, Titles, Tool } from '../BackstageCore/types.js';
import { applyChanges, cleanName, diffLines, isValidName } from './category-text.js';
import type { CategoryChange } from './category-text.js';
import { fields } from './fields.js';

const NS_MEDIAWIKI = 8;
const NS_TEMPLATE = 10;
const NS_BLOG = 3000;
const BATCH = 50;

const link = (name: string): string => `[[:Category:${name}]]`;

/** The changes as the user meant them, with names cleaned up. */
export function changesOf(form: Form): CategoryChange[] {
  if (form.what === 'rename') return [{ mode: 'replace', name: cleanName(form.from), to: cleanName(form.to) }];
  return form.changes
    .map((c: CategoryChange) => {
      const change: CategoryChange = { mode: c.mode, name: cleanName(c.name || '') };
      if (c.mode === 'replace') change.to = cleanName(c.to || '');
      return change;
    });
}

function summary(done: CategoryChange[], note: string): string {
  const parts = done.map((c) => (c.mode === 'add' ? `added ${link(c.name)}`
    : c.mode === 'remove' ? `removed ${link(c.name)}` : `changed ${link(c.name)} to ${link(c.to as string)}`));
  return `Backstage: ${parts.join(', ')}${note ? ` (${note})` : ''}`;
}

interface Read { revid: number; text: string; categories: string[] }

/** Text and categories of up to 50 pages. The wiki may hand them out in several parts. */
async function read(titles: string[], api: Api): Promise<Record<string, Read>> {
  const pages: Record<string, Read> = Object.create(null);
  let next: Record<string, unknown> | undefined = {};
  while (next) {
    const answer: any = await api.get(Object.assign({
      action: 'query', prop: 'revisions|categories', rvprop: 'ids|content', rvslots: 'main', cllimit: 'max', titles,
    }, next));
    ((answer.query && answer.query.pages) || []).forEach((p: any) => {
      const page = pages[p.title] || (pages[p.title] = { revid: 0, text: '', categories: [] });
      const rev = p.revisions && p.revisions[0];
      if (rev) { page.revid = rev.revid; page.text = rev.slots.main.content; }
      (p.categories || []).forEach((c: any) => page.categories.push(cleanName(c.title)));
    });
    next = answer.continue;
  }
  return pages;
}

function warn(row: Row, note: string): void {
  row.state = 'warning';
  row.notes.push(note);
}

function look(row: Row, page: Read | undefined, changes: CategoryChange[]): void {
  if (!page || !page.revid) {
    row.state = 'blocked';
    row.selected = false;
    row.notes = ['The wiki did not hand out this page’s text'];
    return;
  }
  row.revid = page.revid;
  const { text, done, missing, open } = applyChanges(page.text, changes, { template: row.data.ns === NS_TEMPLATE });
  if (open && changes.some((c) => c.mode === 'add')) {
    row.state = 'blocked';
    row.selected = false;
    row.notes = ['A comment or tag on this page is never closed, so a category added at the end may not work'];
    return;
  }
  const fromTemplate = missing.filter((c) => page.categories.indexOf(c.name) !== -1);
  const why = fromTemplate.map((c) => `${c.name} comes from a template, so it can’t be changed on this page`);
  if (!done.length || text === page.text) {
    row.state = 'skipped';
    row.selected = false;
    row.notes = why.length ? why : ['Nothing to change'];
    return;
  }
  // The wiki drops line ends at the end of a page, so they are no change
  row.data.diff = diffLines(page.text, text.replace(/\s+$/, ''));
  why.forEach((note) => warn(row, note));
  if (row.data.ns === NS_TEMPLATE && done.some((c) => c.mode !== 'add')) warn(row, 'A template: this can change the categories of every page that uses it');
  if (row.data.redirect) warn(row, 'This page is a redirect');
  if (row.data.ns === NS_MEDIAWIKI) warn(row, 'This is a message of the wiki’s interface');
  if (row.data.ns === NS_BLOG) warn(row, 'A blog: a filter may refuse edits to other people’s blogs');
}

export function createTool(titles: Titles): Tool {
  /** The category's own page comes first: if it can't move, its members must stay. */
  async function moveRow(from: string, to: string, api: Api): Promise<Row> {
    const [row] = await titles.resolveTitles(['Category:' + from], api, 'move');
    const { query } = await api.get({ action: 'query', titles: ['Category:' + to] });
    const target = query.pages[0];
    row.data.kind = 'move';
    row.data.to = 'Category:' + to;
    row.haltOnFail = true;
    const skip = (note: string): Row => { row.state = 'skipped'; row.selected = false; row.notes = [note]; return row; };
    if (row.state === 'blocked') {
      if (row.notes[0] === 'This page does not exist') return skip('This category has no page of its own, so only its members change');
      throw new Error(`${row.title}: ${row.notes[0]}`);
    }
    if (!target.missing) return skip(`${target.title} already exists, so this page stays and only the members change`);
    row.notes = [`Moves to ${row.data.to}`];
    return row;
  }

  return {
    id: 'categories',
    label: 'Edit categories',
    needsReason: false,
    warningsSelected: true,
    fields,
    newForm: () => ({ what: 'change', changes: [{ mode: 'add', name: '', to: '' }], from: '', to: '', redirect: true, note: '' }),
    needsList: (form) => form.what !== 'rename',
    settings(form) {
      const changes = changesOf(form);
      if (form.what === 'rename') return [`Rename “${changes[0].name}” to “${changes[0].to}”`];
      return changes.map((c) => (c.mode === 'add' ? `Add “${c.name}”` : c.mode === 'remove' ? `Remove “${c.name}”` : `Replace “${c.name}” with “${c.to}”`));
    },
    action: (count) => `Edit ${count} ${count === 1 ? 'page' : 'pages'}`,

    problem(form, api) {
      const changes = changesOf(form);
      if (form.what === 'rename' && !api.can('move-categorypages')) return 'Only people who can move category pages can rename one';
      if (!changes.length) return 'Add at least one change';
      const names: Record<string, boolean> = Object.create(null);
      for (const c of changes) {
        const used = c.mode === 'replace' ? [c.name, c.to as string] : [c.name];
        if (used.indexOf('') !== -1) return 'Fill in every category name';
        const bad = used.filter((name) => !isValidName(name))[0];
        if (bad) return `“${bad}” is not a valid category name`;
        if (used[0] === used[1]) return 'The old and the new category are the same';
        for (const name of used) {
          if (names[name]) return `“${name}” is in more than one change`;
          names[name] = true;
        }
      }
      return null;
    },

    async check(inputs, form, api) {
      const changes = changesOf(form);
      const rename = form.what === 'rename';
      const first = rename ? await moveRow(changes[0].name, changes[0].to as string, api) : null;
      const list = rename ? await titles.loadCategory(changes[0].name, api) : inputs;
      const rows = await titles.resolveTitles(list, api);

      const readable = rows.filter((row) => row.state !== 'blocked').filter((row) => {
        if (row.data.model === 'wikitext') return true;
        row.state = 'blocked';
        row.selected = false;
        row.notes = [`Not a wikitext page (${row.data.model})`];
        return false;
      });
      for (let i = 0; i < readable.length; i += BATCH) {
        const batch = readable.slice(i, i + BATCH);
        const pages = await read(batch.map((row) => row.title), api);
        batch.forEach((row) => look(row, pages[row.title], changes));
      }
      const all = first ? [first].concat(rows) : rows;
      all.forEach((row, id) => { row.id = id; });
      return all;
    },

    async run(row, form, api): Promise<RowResult> {
      const note = String(form.note || '').trim();
      if (row.data.kind === 'move') {
        const answer = await api.write({
          action: 'move', from: row.title, to: row.data.to, movetalk: true,
          noredirect: !form.redirect && api.can('suppressredirect'),
          reason: `Backstage: renamed the category${note ? ` (${note})` : ''}`,
        });
        if (answer.dryRun) return { message: `Would move to ${row.data.to}` };
        const talk = answer.move && answer.move['talkmove-errors'];
        return {
          message: `Moved to ${row.data.to}`,
          partial: talk ? talk.map((e: any) => `Talk page: ${e.text || e.code}`) : undefined,
          undo: { kind: 'move' },
        };
      }

      const page = (await read([row.title], api))[row.title];
      if (!page || page.revid !== row.revid) throw new Error('The page changed after the check. Check it again.');
      const { text, done } = applyChanges(page.text, changesOf(form), { template: row.data.ns === NS_TEMPLATE });
      const { dryRun, edit } = await api.write({
        action: 'edit', title: row.title, text, baserevid: page.revid, nocreate: true, minor: true,
        watchlist: 'nochange', summary: summary(done, note),
      });
      if (dryRun) return { message: 'Would be saved' };
      if (!edit || edit.result !== 'Success') throw new Error('The wiki did not save this edit');
      return edit.nochange ? { skipped: true, message: 'Nothing to change' } : { undo: { kind: 'edit', revid: edit.newrevid } };
    },

    async undo(row, api) {
      if (row.data.kind === 'move') {
        const quiet = api.can('suppressredirect');
        await api.write({
          action: 'move', from: row.data.to, to: row.title, movetalk: true, noredirect: quiet, reason: 'Backstage: undid a rename',
        });
        return { message: `Moved back${quiet ? '' : `. A redirect stays at ${row.data.to}`}` };
      }
      const revid = (row.result as RowResult).undo!.revid as number;
      const { query } = await api.get({ action: 'query', prop: 'info', titles: [row.title] });
      if (query.pages[0].lastrevid !== revid) throw new Error('Edited again since, so it has to be undone by hand');
      const { edit } = await api.write({
        action: 'edit', title: row.title, undo: revid, baserevid: revid, nocreate: true, minor: true,
        watchlist: 'nochange', summary: `Backstage: undid revision ${revid}`,
      });
      if (!edit || edit.result !== 'Success') throw new Error('The wiki did not save this edit');
      return { message: 'Undone' };
    },
  };
}
