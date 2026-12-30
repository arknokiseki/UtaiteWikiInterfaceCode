/** Move pages: where each page can go, the move with everything that belongs to it, and the way back. */
import type { Api, Form, Row, RowResult, Titles, Tool } from '../BackstageCore/types.js';
import { fields } from './fields.js';
import { changeTitle, parsePairs, repointed } from './titles-of.js';

const NS_FILE = 6;
const NS_CATEGORY = 14;
const BATCH = 50;
const ROUNDS = 10;
/** MediaWiki moves at most this many subpages along */
const SUBPAGES = 100;
/** Content models that can hold a redirect */
const CAN_REDIRECT = ['wikitext', 'css', 'javascript', 'Scribunto'];
/** 8 moves a minute, with a little room */
const SLOW = 7600;

interface Target { title: string; ns: number; exists: boolean; single: boolean; refused?: string }
interface Moved { from: string; to: string }
interface Undo { kind: 'move'; to: string; pageid: number; talk: boolean; subpages: Moved[]; redirects: { title: string; revid: number }[] }

const several = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const block = (row: Row, why: string): void => { row.state = 'blocked'; row.selected = false; row.notes = [why]; };
const extension = (title: string): string => (/\.([^.]+)$/.exec(title) || ['', ''])[1].toLowerCase();
const words = (errors: any): string => [].concat(errors || []).map((e: any) => e.text || e.html || e.code || String(e)).join(' ');

async function targets(wanted: string[], api: Api): Promise<Record<string, Target>> {
  const found: Record<string, Target> = Object.create(null);
  const refuse = (input: string, refused: string): void => { found[input] = { title: input, ns: 0, exists: false, single: false, refused }; };
  const ask = wanted.filter((input, i) => {
    if (wanted.indexOf(input) !== i) return false;
    if (input.indexOf('#') !== -1) { refuse(input, 'can’t contain #'); return false; }
    if (input.indexOf('|') !== -1) { refuse(input, 'is not a valid title'); return false; }
    return true;
  });
  for (let i = 0; i < ask.length; i += BATCH) {
    const batch = ask.slice(i, i + BATCH);
    const { query = {} } = await api.get({ action: 'query', prop: 'info', titles: batch });
    const now: Record<string, string> = Object.create(null);
    (query.normalized || []).forEach((n: any) => { now[n.fromencoded ? decodeURIComponent(n.from) : n.from] = n.to; });
    const pages: Record<string, any> = Object.create(null);
    (query.pages || []).forEach((p: any) => { pages[p.title] = p; });
    const elsewhere = (query.interwiki || []).map((iw: any) => iw.title);
    batch.forEach((input) => {
      const title = now[input] || input;
      const page = pages[title];
      if (elsewhere.indexOf(title) !== -1 || elsewhere.indexOf(input) !== -1) refuse(input, 'is on another wiki');
      else if (!page || page.invalid || page.special) refuse(input, 'is not a valid title');
      else found[input] = { title: page.title, ns: page.ns, exists: !page.missing, single: !!page.new };
    });
  }
  return found;
}

interface Around { links: number; redirects: string[] }

/** What points at these pages. `all` is false when the wiki had more than could be read. */
async function around(titles: string[], api: Api): Promise<{ pages: Record<string, Around>; all: boolean }> {
  const pages: Record<string, Around> = Object.create(null);
  let next: Record<string, unknown> | undefined = {};
  for (let round = 0; next && round < ROUNDS; round++) {
    const answer: any = await api.get(Object.assign({
      action: 'query', prop: 'redirects|linkshere', titles, rdprop: 'title', rdlimit: 'max', lhprop: 'title', lhshow: '!redirect', lhlimit: 'max',
    }, next));
    ((answer.query && answer.query.pages) || []).forEach((p: any) => {
      const page = pages[p.title] || (pages[p.title] = { links: 0, redirects: [] });
      page.links += (p.linkshere || []).filter((l: any) => l.title !== p.title).length;
      page.redirects = page.redirects.concat((p.redirects || []).map((r: any) => r.title));
    });
    next = answer.continue;
  }
  return { pages, all: !next };
}

async function subpagesOf(title: string, ns: number, api: Api): Promise<{ titles: string[]; more: boolean }> {
  const name = ns === 0 ? title : title.slice(title.indexOf(':') + 1);
  const answer = await api.get({ action: 'query', list: 'allpages', apprefix: name + '/', apnamespace: ns, aplimit: SUBPAGES });
  return { titles: answer.query.allpages.map((p: any) => p.title), more: !!answer.continue };
}

async function textOf(title: string, api: Api): Promise<{ text: string; revid: number } | null> {
  const { query } = await api.get({ action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', titles: [title] });
  const rev = query.pages[0].revisions && query.pages[0].revisions[0];
  return rev ? { text: rev.slots.main.content, revid: rev.revid } : null;
}

/** Moves one page and sorts the answer into what went and what didn't. */
async function move(params: Record<string, unknown>, api: Api): Promise<{ dryRun?: boolean; talk: boolean; redirect: boolean; subpages: Moved[]; failed: string[] }> {
  const answer = await api.write(Object.assign({ action: 'move' }, params));
  if (answer.dryRun) return { dryRun: true, talk: false, redirect: false, subpages: [], failed: [] };
  const m = answer.move;
  const failed: string[] = [];
  const subpages: Moved[] = [];
  if (m['talkmove-errors']) failed.push(`Talk page: ${words(m['talkmove-errors'])}`);
  // A list, or one object with errors when none could be moved
  [m.subpages, m['subpages-talk']].forEach((list: any) => {
    if (!list) return;
    (Array.isArray(list) ? list : [list]).forEach((s: any) => {
      if (s.errors) failed.push(`${s.from || 'Subpages'}: ${words(s.errors)}`);
      else if (s.from && s.to) subpages.push({ from: s.from, to: s.to });
    });
  });
  return { talk: !!m.talkfrom, redirect: !!m.redirectcreated, subpages, failed };
}

const quiet = (form: Form, api: Api): boolean => !form.redirect && api.can('suppressredirect');

export function createTool(titles: Titles): Tool {
  return {
    id: 'move',
    label: 'Move pages',
    needsReason: true,
    warningsSelected: true,
    gap: (api) => (api.can('noratelimit') ? 1000 : SLOW),
    fields,
    newForm: () => ({ how: 'replace', find: '', put: '', pairs: '', talk: true, subpages: true, redirect: true, note: '' }),
    needsList: (form) => form.how === 'replace',
    action: (count) => `Move ${count} ${count === 1 ? 'page' : 'pages'}`,
    settings: (form) => ([] as string[]).concat(
      form.how === 'replace' ? `“${form.find}” becomes “${form.put}”` : [],
      form.talk ? 'Talk pages move too' : 'Talk pages stay',
      form.subpages ? 'Subpages move too' : 'Subpages stay',
      form.redirect ? [] : 'No redirect is left at the old title',
      'Redirects to the old title are pointed at the new one',
    ),

    problem(form) {
      if (form.how === 'pairs') return form.pairs.trim() ? null : 'Add at least one pair of titles';
      if (!form.find.trim()) return 'Fill in the text to find';
      return form.find === form.put ? 'The old and the new text are the same' : null;
    },

    async check(inputs, form, api) {
      const pairs = form.how === 'pairs' ? parsePairs(form.pairs, titles.parseLines) : null;
      const rows = await titles.resolveTitles(pairs ? pairs.map((p) => p.from) : inputs, api, 'move');
      const open = (): Row[] => rows.filter((row) => row.state !== 'blocked' && row.state !== 'skipped');
      const skip = (row: Row, why: string): void => { row.state = 'skipped'; row.selected = false; row.notes = [why]; };

      if (pairs) rows.forEach((row) => { if (!pairs[row.id].to) block(row, 'Write it as: Old title | New title'); });
      const wanted: Record<number, string> = {};
      open().forEach((row) => {
        wanted[row.id] = pairs ? pairs[row.id].to : changeTitle(row.title, row.data.ns, form.find, form.put);
        if (!pairs && wanted[row.id] === row.title) skip(row, `“${form.find}” is not in this title`);
        else if (row.data.ns === NS_CATEGORY) block(row, 'Rename categories with Edit categories, so that their pages come along');
      });

      const found = await targets(open().map((row) => wanted[row.id]), api);
      const sources: Record<string, boolean> = Object.create(null);
      rows.forEach((row) => { sources[row.title] = true; });
      const asked: Record<string, number> = Object.create(null);
      open().forEach((row) => { const t = found[wanted[row.id]]; asked[t.title] = (asked[t.title] || 0) + 1; });

      open().forEach((row) => {
        const target = found[wanted[row.id]];
        if (target.refused) return block(row, `“${target.title}” ${target.refused}`);
        if (target.title === row.title) return skip(row, 'Already has this title');
        if (target.ns === NS_CATEGORY) return block(row, 'A page can’t become a category');
        if ((row.data.ns === NS_FILE) !== (target.ns === NS_FILE)) return block(row, 'Files can only move to another file title');
        if (row.data.ns === NS_FILE && extension(row.title) !== extension(target.title)) return block(row, 'A file has to keep its type at the end of the title');
        if (asked[target.title] > 1) return block(row, `Several pages would become “${target.title}”`);
        if (sources[target.title]) return block(row, `“${target.title}” is in this list itself. Move that page first`);
        row.data.to = target.title;
        row.notes = [`→ ${target.title}`];
      });

      for (let i = 0, live = open(); i < live.length; i += BATCH) {
        const batch = live.slice(i, i + BATCH);
        const { pages, all } = await around(batch.map((row) => row.title), api);
        for (const row of batch) {
          const warn = (note: string): void => { row.state = 'warning'; row.notes.push(note); };
          const { links, redirects } = pages[row.title] || { links: 0, redirects: [] };
          const target = found[wanted[row.id]];
          // MediaWiki moves over a redirect to the page itself, when it was never anything else
          if (target.exists && !(target.single && redirects.indexOf(target.title) !== -1)) { block(row, `There is a page at “${target.title}” already`); continue; }
          if (target.exists) row.notes.push('Takes the place of a redirect to it');

          const lasting = CAN_REDIRECT.indexOf(row.data.model) !== -1;
          const count = `${several(links, 'page links', 'pages link')} to the old title${all ? '' : ', or more'}`;
          if (!lasting) warn('This kind of page can’t leave a redirect: whatever names the old address stops finding it');
          else if (quiet(form, api) && (links || !all)) warn(`${count}, and no redirect is left there`);
          else if (links || !all) row.notes.push(`${count}. The redirect keeps that working`);
          const older = redirects.filter((title) => title !== target.title).length;
          if (older) row.notes.push(`${several(older, 'redirect is', 'redirects are')} pointed at the new title`);

          if (row.data.ns === NS_FILE) continue;
          const sub = await subpagesOf(row.title, row.data.ns, api);
          if (!sub.titles.length) continue;
          const n = sub.more ? `more than ${SUBPAGES} subpages` : several(sub.titles.length, 'subpage', 'subpages');
          if (!form.subpages) warn(`Its ${n} stay at the old title`);
          else if (sub.more) warn(`It has ${n}, and only the first ${SUBPAGES} move`);
          else row.notes.push(`With ${n}`);
          const json = sub.titles.filter((title) => /\.json$/.test(title)).length;
          if (form.subpages && json) warn(`${several(json, 'JSON subpage', 'JSON subpages')} can’t leave a redirect: whatever names the old address stops finding it`);
        }
      }
      return rows;
    },

    async run(row, form, api): Promise<RowResult> {
      const { query } = await api.get({ action: 'query', prop: 'info', titles: [row.title] });
      const now = query.pages[0];
      if (now.missing || now.pageid !== row.data.pageid) throw new Error('This page is no longer at the old title. It may have moved with another one');
      const to: string = row.data.to;
      const older = (await around([row.title], api)).pages[row.title] || { links: 0, redirects: [] };

      const reason = `${String(form.note).trim()} (Backstage)`;
      const done = await move({
        from: row.title, to, reason, movetalk: !!form.talk, movesubpages: !!form.subpages, noredirect: quiet(form, api),
      }, api);
      if (done.dryRun) return { message: `Would move to ${to}` };

      const undo: Undo = { kind: 'move', to, pageid: now.pageid, talk: done.talk, subpages: done.subpages, redirects: [] };
      const failed = done.failed;
      for (const title of older.redirects) {
        if (title === to) continue;
        // The page has moved whatever happens here, so a failure must not look like a failed move
        try {
          const page = await textOf(title, api);
          const text = page && repointed(page.text, row.title, to);
          if (!page || text === null) throw new Error('its text is unusual');
          const { edit } = await api.write({
            action: 'edit', title, text, baserevid: page.revid, nocreate: true, minor: true, watchlist: 'nochange',
            summary: `Backstage: now points to [[${to}]]`,
          });
          if (!edit || edit.result !== 'Success') throw new Error('the wiki did not save it');
          if (edit.newrevid) undo.redirects.push({ title, revid: edit.newrevid });
        } catch (e) {
          failed.push(`The redirect ${title} still points to the old title: ${(e as Error).message}`);
        }
      }
      return { message: `Moved to ${to}`, partial: failed.length ? failed : undefined, undo: undo as any };
    },

    async undo(row, api) {
      const undo = (row.result as RowResult).undo as unknown as Undo;
      const { query } = await api.get({ action: 'query', prop: 'info', titles: [undo.to] });
      if (query.pages[0].pageid !== undo.pageid) throw new Error(`Another page is at “${undo.to}” now, so it has to be moved by hand`);

      const noredirect = api.can('suppressredirect');
      const reason = 'Undid a move (Backstage)';
      const ns = query.pages[0].ns;
      const failed: string[] = [];
      let together = false;
      if (undo.subpages.length) {
        // Along with the page only if nothing else would come along
        const there = await subpagesOf(undo.to, ns, api);
        const ours = undo.subpages.map((s) => s.to);
        together = !there.more && there.titles.every((title) => ours.indexOf(title) !== -1);
      }
      const back = await move({ from: undo.to, to: row.title, reason, movetalk: undo.talk, movesubpages: together, noredirect }, api);
      failed.push(...back.failed);
      if (!together) {
        for (const s of undo.subpages) {
          try { await api.write({ action: 'move', from: s.to, to: s.from, reason, noredirect }); } catch (e) { failed.push(`${s.to}: ${(e as Error).message}`); }
        }
      }
      for (const r of undo.redirects) {
        try {
          const page = await textOf(r.title, api);
          if (!page || page.revid !== r.revid) throw new Error('it was edited since');
          await api.write({
            action: 'edit', title: r.title, undo: r.revid, baserevid: r.revid, nocreate: true, minor: true, watchlist: 'nochange',
            summary: `Backstage: points to [[${row.title}]] again`,
          });
        } catch (e) {
          failed.push(`The redirect ${r.title} still points to ${undo.to}: ${(e as Error).message}`);
        }
      }
      return { message: `Moved back${back.redirect ? `. A redirect stays at ${undo.to}` : ''}`, partial: failed.length ? failed : undefined };
    },
  };
}
