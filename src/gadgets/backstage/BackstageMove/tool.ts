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

interface Target { title: string; ns: number; exists: boolean; single: boolean; talk?: string; refused?: string }
/**
 * One page this run moved. The id finds it again, whatever its title is by then; 0 when it
 * could not be found out. `replaced`: there was a redirect at the new title before.
 */
interface Moved { from: string; to: string; pageid: number; replaced: boolean }
/** A redirect this run changed from the title `was` to the title `is` */
interface Repointed { pageid: number; title: string; was: string; is: string }
interface Undo { kind: 'move'; to: string; pageid: number; replaced: boolean; along: Moved[]; redirects: Repointed[] }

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
    const { query = {} } = await api.get({ action: 'query', prop: 'info', inprop: 'associatedpage', titles: batch });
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
      else {
        found[input] = {
          title: page.title, ns: page.ns, exists: !page.missing, single: !!page.new, talk: page.ns % 2 === 0 ? page.associatedpage : undefined,
        };
      }
    });
  }
  return found;
}

interface Around { links: number; redirects: { title: string; pageid: number }[] }

/** What points at these pages. `all` is false when the wiki had more than could be read. */
async function around(titles: string[], api: Api): Promise<{ pages: Record<string, Around>; all: boolean }> {
  const pages: Record<string, Around> = Object.create(null);
  let next: Record<string, unknown> | undefined = {};
  for (let round = 0; next && round < ROUNDS; round++) {
    const answer: any = await api.get(Object.assign({
      action: 'query', prop: 'redirects|linkshere', titles, rdprop: 'title|pageid', rdlimit: 'max', lhprop: 'title', lhshow: '!redirect', lhlimit: 'max',
    }, next));
    ((answer.query && answer.query.pages) || []).forEach((p: any) => {
      const page = pages[p.title] || (pages[p.title] = { links: 0, redirects: [] });
      page.links += (p.linkshere || []).filter((l: any) => l.title !== p.title).length;
      page.redirects = page.redirects.concat((p.redirects || []).map((r: any) => ({ title: r.title, pageid: r.pageid })));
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

/** The talk page's title for each page that can have one */
async function talkTitles(titles: string[], api: Api): Promise<Record<string, string>> {
  const talk: Record<string, string> = Object.create(null);
  for (let i = 0; i < titles.length; i += BATCH) {
    const { query } = await api.get({ action: 'query', prop: 'info', inprop: 'associatedpage', titles: titles.slice(i, i + BATCH) });
    query.pages.forEach((p: any) => { if (p.associatedpage && p.ns % 2 === 0) talk[p.title] = p.associatedpage; });
  }
  return talk;
}

type Titled = { from: string; to: string };

/** Sorts the wiki's answer to a move into what came along and what didn't. */
function sort(m: any): { along: Titled[]; failed: string[] } {
  const failed: string[] = [];
  const along: Titled[] = [];
  if (m['talkmove-errors']) failed.push(`Talk page: ${words(m['talkmove-errors'])}`);
  if (m.talkfrom) along.push({ from: m.talkfrom, to: m.talkto });
  // A list, or one object with errors when none could be moved
  [m.subpages, m['subpages-talk']].forEach((list: any) => {
    if (!list) return;
    (Array.isArray(list) ? list : [list]).forEach((s: any) => {
      if (s.errors) failed.push(`${s.from || 'Subpages'}: ${words(s.errors)}`);
      else if (s.from && s.to) along.push({ from: s.from, to: s.to });
    });
  });
  return { along, failed };
}

/** A write inside a row: waits when the wiki asks for it, because the row itself can't be repeated any more. */
async function patient(params: Record<string, unknown>, api: Api): Promise<any> {
  for (let tries = 0; ; tries++) {
    try {
      return await api.write(params);
    } catch (e) {
      if ((e as any).kind !== 'wait' || tries >= 5 || !(await api.pause(60))) throw e;
    }
  }
}

async function idsOf(titles: string[], api: Api): Promise<Record<string, number>> {
  const ids: Record<string, number> = Object.create(null);
  for (let i = 0; i < titles.length; i += BATCH) {
    const { query } = await api.get({ action: 'query', prop: 'info', titles: titles.slice(i, i + BATCH) });
    query.pages.forEach((p: any) => { if (p.pageid) ids[p.title] = p.pageid; });
  }
  return ids;
}

interface Text { title: string; text: string; revid: number }

async function textOf(pageid: number, api: Api): Promise<Text | null> {
  const { query } = await api.get({ action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', pageids: [pageid] });
  const page = query.pages[0];
  const rev = page.revisions && page.revisions[0];
  return rev ? { title: page.title, text: rev.slots.main.content, revid: rev.revid } : null;
}

/** Points redirects from one title to another. Every one that stays behind is named. */
async function repoint(list: Repointed[], from: 'was' | 'is', api: Api, failed: string[]): Promise<Repointed[]> {
  const to = from === 'was' ? 'is' : 'was';
  const done: Repointed[] = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    try {
      const page = await textOf(r.pageid, api);
      if (page && repointed(page.text, r[to], r[to]) !== null) { done.push(r); continue; }
      const text = page && repointed(page.text, r[from], r[to]);
      if (!page || text === null) throw new Error('its text is unusual or was changed');
      try {
        const { edit } = await patient({
          action: 'edit', pageid: r.pageid, text, baserevid: page.revid, nocreate: true, minor: true, watchlist: 'nochange',
          summary: `Backstage: points to [[:${r[to]}]]`,
        }, api);
        if (!edit || edit.result !== 'Success') throw new Error('the wiki did not save it');
      } catch (e) {
        // No answer: it may have been saved all the same
        const now = (e as any).unsure ? await textOf(r.pageid, api) : null;
        if (!now || repointed(now.text, r[to], r[to]) === null) throw e;
      }
      done.push(r);
    } catch (e) {
      failed.push(`The redirect ${r.title} was not pointed to ${r[to]}: ${(e as Error).message}`);
      if ((e as any).kind === 'halt') {
        list.slice(i + 1).forEach((rest) => failed.push(`The redirect ${rest.title} was not pointed to ${rest[to]}`));
        break;
      }
    }
  }
  return done;
}

const bySubpages = (row: Row, form: Form): boolean => !!form.subpages && row.data.ns !== NS_FILE;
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

      const about: Record<string, Around & { all: boolean }> = Object.create(null);
      for (let i = 0, live = open(); i < live.length; i += BATCH) {
        const batch = live.slice(i, i + BATCH);
        const { pages, all } = await around(batch.map((row) => row.title), api);
        batch.forEach((row) => { about[row.title] = Object.assign({ links: 0, redirects: [], all }, pages[row.title]); });
      }
      open().forEach((row) => {
        const target = found[wanted[row.id]];
        if (!target.exists) return;
        // MediaWiki moves over a redirect to the page itself, when it was never anything else
        if (target.single && about[row.title].redirects.some((r) => r.title === target.title)) row.notes.push('Takes the place of a redirect to it');
        else block(row, `There is a page at “${target.title}” already`);
      });

      // Where a page ends up when `other` moves and takes it along; null when it stays
      const talk = form.talk ? await talkTitles(open().map((row) => row.title), api) : {};
      const carried = (other: Row, title: string): string | null => {
        const to = found[wanted[other.id]];
        const own = talk[other.title];
        const along = bySubpages(other, form);
        if (along && title.indexOf(other.title + '/') === 0) return to.title + title.slice(other.title.length);
        if (own && title === own) return to.talk || '';
        if (own && along && title.indexOf(own + '/') === 0) return (to.talk || '') + title.slice(own.length);
        return null;
      };
      // A listed page that should go elsewhere must not be carried off, even if its own row can't move
      const listed = rows.filter((row, i) => row.data.pageid && !rows.some((r, k) => k < i && r.title === row.title));
      open().forEach((other) => {
        const torn = listed.filter((row) => {
          const there = row === other ? null : carried(other, row.title);
          const wish = wanted[row.id] && found[wanted[row.id]];
          return there !== null && (!wish || wish.title !== there);
        })[0];
        if (!torn) return;
        const elsewhere = wanted[torn.id] && !found[wanted[torn.id]].refused;
        block(other, elsewhere
          ? `“${torn.title}” would move along, but this list wants it somewhere else. Move that one first, then this page in a run of its own`
          : `“${torn.title}” would move along, but its own row can’t. Take it out of the list, or leave subpages and talk pages where they are`);
      });
      // Nothing may go where another page is about to leave from: it would move on from there
      open().forEach((row) => {
        const on = open().filter((other) => other !== row && carried(other, row.data.to) !== null)[0];
        if (on) block(row, `“${row.data.to}” would move on with “${on.title}”. Move it in a run of its own`);
      });
      const going = open();
      going.forEach((row) => {
        const by = going.filter((other) => other !== row && carried(other, row.title) !== null)[0];
        if (by) skip(row, `Moves along with “${by.title}”`);
      });

      for (const row of open()) {
        const warn = (note: string): void => { row.state = 'warning'; row.notes.push(note); };
        const { links, redirects, all } = about[row.title];
        const target = found[wanted[row.id]];
        if (row.data.redirect) warn('This page is a redirect: only the redirect moves, not the page it points to');

        const lasting = CAN_REDIRECT.indexOf(row.data.model) !== -1;
        const say = (n: number, complete: boolean, what: string): void => {
          if (!n && complete) return;
          const count = `${several(n, 'page links', 'pages link')} to ${what}${complete ? '' : ', or more'}`;
          if (quiet(form, api)) warn(`${count}, and no redirect is left there`);
          else row.notes.push(`${count}. The redirect keeps that working`);
        };
        if (!lasting) warn('This kind of page can’t leave a redirect: whatever names the old address stops finding it');
        else say(links, all, 'the old title');
        let older = redirects.filter((r) => r.title !== target.title).length;

        const sub = row.data.ns === NS_FILE ? { titles: [], more: false } : await subpagesOf(row.title, row.data.ns, api);
        if (sub.titles.length) {
          const n = sub.more ? `more than ${SUBPAGES} subpages` : several(sub.titles.length, 'subpage', 'subpages');
          if (!form.subpages) warn(`Its ${n} stay at the old title`);
          else {
            if (sub.more) warn(`It has ${n}, and only the first ${SUBPAGES} move`);
            else row.notes.push(`With ${n}`);
            const json = sub.titles.filter((title) => /\.json$/.test(title)).length;
            if (json) warn(`${several(json, 'JSON subpage', 'JSON subpages')} can’t leave a redirect: whatever names the old address stops finding it`);
            let subLinks = 0;
            let complete = true;
            for (let k = 0; k < sub.titles.length; k += BATCH) {
              const part = await around(sub.titles.slice(k, k + BATCH), api);
              complete = complete && part.all;
              Object.keys(part.pages).forEach((title) => { subLinks += part.pages[title].links; older += part.pages[title].redirects.length; });
            }
            say(subLinks, complete, 'its subpages');
          }
        }
        if (older) row.notes.push(`${several(older, 'redirect is', 'redirects are')} pointed at the new ${sub.titles.length && form.subpages ? 'titles' : 'title'}`);
      }
      return rows;
    },

    async run(row, form, api): Promise<RowResult> {
      const { query } = await api.get({ action: 'query', prop: 'info', inprop: 'associatedpage', titles: [row.title] });
      const now = query.pages[0];
      if (now.missing || now.pageid !== row.data.pageid) throw new Error('This page is no longer at the old title. It may have moved with another one');
      const to: string = row.data.to;
      if (api.dryRun) return { message: `Would move to ${to}` };

      // Redirects that the pages move over are gone then. Undo leaves new ones in their place.
      const target = (await targets([to], api))[to];
      const roots = [{ from: row.title, to, ns: now.ns }];
      if (form.talk && now.ns % 2 === 0 && now.associatedpage && target.talk) roots.push({ from: now.associatedpage, to: target.talk, ns: now.ns + 1 });
      const goals = roots.map((root) => root.to);
      if (bySubpages(row, form)) {
        for (const root of roots) {
          (await subpagesOf(root.from, root.ns, api)).titles.forEach((title) => goals.push(root.to + title.slice(root.from.length)));
        }
      }
      const taken = await idsOf(goals, api);

      const reason = `${String(form.note).trim()} (via Backstage)`;
      const answer = await api.write({
        action: 'move', from: row.title, to, reason, movetalk: !!form.talk, movesubpages: bySubpages(row, form), noredirect: quiet(form, api),
      });

      // From here on the page has moved: whatever goes wrong must not look like a failed move
      const { along, failed } = sort(answer.move);
      const undo: Undo = {
        kind: 'move', to, pageid: now.pageid, replaced: !!taken[to], redirects: [],
        // Kept even if nothing below works, so that undo can name what it leaves behind
        along: along.map((m) => ({ from: m.from, to: m.to, pageid: 0, replaced: !!taken[m.to] })),
      };
      try {
        const ids = await idsOf(along.map((m) => m.to), api);
        undo.along.forEach((m) => { m.pageid = ids[m.to] || 0; });

        const moved = [{ from: row.title, to }].concat(along);
        const stale: Repointed[] = [];
        for (let i = 0; i < moved.length; i += BATCH) {
          const batch = moved.slice(i, i + BATCH);
          const { pages, all } = await around(batch.map((m) => m.from), api);
          if (!all) failed.push('Not every redirect to the old title could be found');
          batch.forEach((m) => (pages[m.from] ? pages[m.from].redirects : []).forEach((r) => {
            stale.push({ pageid: r.pageid, title: r.title, was: m.from, is: m.to });
          }));
        }
        undo.redirects = await repoint(stale, 'was', api, failed);
      } catch (e) {
        failed.push(`What came along could not be checked, so undo may leave it behind: ${(e as Error).message}`);
      }
      return { message: `Moved to ${to}`, partial: failed.length ? failed : undefined, undo: undo as any };
    },

    /** Works by page id: a title may belong to somebody else's page by now. */
    async undo(row, api) {
      const undo = (row.result as RowResult).undo as unknown as Undo;
      const where = async (list: number[]): Promise<Record<number, string>> => {
        const titles: Record<number, string> = {};
        for (let i = 0; i < list.length; i += BATCH) {
          const { query } = await api.get({ action: 'query', prop: 'info', pageids: list.slice(i, i + BATCH) });
          query.pages.forEach((p: any) => { if (!p.missing) titles[p.pageid] = p.title; });
        }
        return titles;
      };
      const at = await where([undo.pageid].concat(undo.along.map((m) => m.pageid)).filter(Boolean));
      const failed: string[] = [];
      const reason = 'Undid a move (via Backstage)';
      const noredirect = api.can('suppressredirect');
      let left = false;

      // Already back when an earlier undo got only this far
      if (at[undo.pageid] !== row.title) {
        if (at[undo.pageid] !== undo.to) throw new Error(`The page is no longer at “${undo.to}”, so it has to be moved by hand`);
        // The redirect that this move replaced comes back
        const { move } = await api.write({ action: 'move', from: undo.to, to: row.title, reason, noredirect: noredirect && !undo.replaced });
        left = !!move.redirectcreated && !undo.replaced;
      }
      let halted = false;
      const back: Record<string, boolean> = Object.create(null);
      back[row.title] = true;
      for (const m of undo.along) {
        if (!m.pageid) { failed.push(`${m.to} was not moved back: it could not be told apart after the move, so look at it by hand`); continue; }
        if (at[m.pageid] === m.from) { back[m.from] = true; continue; }
        if (at[m.pageid] !== m.to) { failed.push(`${m.to} was moved or deleted since, so it was left alone`); continue; }
        if (halted) { failed.push(`${m.to} was not moved back`); continue; }
        let problem: any = null;
        for (let tries = 0; tries < 3; tries++) {
          // Moves right after one another can get in each other's way in the database
          await api.pause(tries ? 3 : 1);
          problem = null;
          try {
            await patient({ action: 'move', from: m.to, to: m.from, reason, noredirect: noredirect && !m.replaced }, api);
          } catch (e) {
            problem = e;
          }
          if (!problem || !problem.unsure || problem.kind === 'halt') break;
          // No clear answer: look where the page is before trying again
          const now = (await where([m.pageid]))[m.pageid];
          if (now === m.from) problem = null;
          if (now !== m.to) break;
        }
        if (problem) {
          // After a database error the page was looked up, after a lost connection it could not be
          failed.push(problem.unsure && problem.kind === 'halt' ? `${m.to}: no clear answer whether it was moved back. ${problem.message}` : `${m.to} was not moved back: ${problem.message}`);
          halted = problem.kind === 'halt' || problem.kind === 'wait';
        } else back[m.from] = true;
      }
      // Not to a title where our page did not return: somebody else's may be there
      const home = undo.redirects.filter((r) => back[r.was]);
      undo.redirects.filter((r) => !back[r.was]).forEach((r) => failed.push(`The redirect ${r.title} still points to ${r.is}, because that page did not move back`));
      if (halted) home.forEach((r) => failed.push(`The redirect ${r.title} was not pointed to ${r.was}`));
      else await repoint(home, 'is', api, failed);
      return {
        message: `Moved back${left ? `. A redirect stays at ${undo.to}` : ''}`,
        partial: failed.length ? failed : undefined,
        // Can be tried again for what is still missing
        undo: failed.length ? undo as any : undefined,
      };
    },
  };
}
