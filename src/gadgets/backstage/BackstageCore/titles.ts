/** From pasted text or a loaded list to rows the wiki has confirmed. */
import type { Api, Row } from './types.js';

const BATCH = 50;
const LIST_MARK = /^[*#:;]+\s*(?=\[\[)/;
const LINK = /^\[\[\s*:?([^\]|]+)(?:\|[^\]]*)?\]\]$/;

/**
 * One title per line, also when the list was copied from a wiki page. List marks are only
 * dropped before a [[link]]: "* Luna" is a possible title, and must not become "Luna".
 */
export function parseLines(text: string): string[] {
  return text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
    .map((line) => line.trim().replace(LIST_MARK, '').trim())
    .map((line) => { const link = LINK.exec(line); return (link ? link[1] : line).trim(); })
    .filter(Boolean);
}

const CANNOT: Record<string, string> = {
  edit: 'You can’t edit this page',
  move: 'You can’t move this page',
  delete: 'You can’t delete this page',
};

/** Why a line can't name one page here, before asking the wiki. */
function refuse(input: string): string | null {
  if (input.indexOf('#') !== -1) return 'Remove the # part: it points to a section, not a page';
  if (input.indexOf('|') !== -1) return 'Not a valid title';
  return null;
}

/**
 * Looks every title up on the wiki. Rows keep the order of the list, and each is
 * ready or blocked with the reason as its first note.
 */
export async function resolveTitles(inputs: string[], api: Api, action = 'edit'): Promise<Row[]> {
  const rows: Row[] = inputs.map((input, id) => {
    const refused = refuse(input);
    return { id, input, title: input, state: refused ? 'blocked' : 'ready', notes: refused ? [refused] : [], selected: !refused, data: {} };
  });
  const block = (row: Row, why: string): void => { row.state = 'blocked'; row.selected = false; row.notes = [why]; };
  const asked = rows.filter((row) => row.state !== 'blocked');

  for (let i = 0; i < asked.length; i += BATCH) {
    const batch = asked.slice(i, i + BATCH);
    const { query = {} } = await api.get({
      action: 'query', prop: 'info', intestactions: action, titles: batch.map((row) => row.input),
    });
    const now: Record<string, string> = Object.create(null);
    (query.normalized || []).forEach((n: any) => { now[n.fromencoded ? decodeURIComponent(n.from) : n.from] = n.to; });
    const pages: Record<string, any> = Object.create(null);
    (query.pages || []).forEach((p: any) => { pages[p.title] = p; });
    const elsewhere = (query.interwiki || []).map((iw: any) => iw.title);

    batch.forEach((row) => {
      const title = now[row.input] || row.input;
      const page = pages[title];
      if (elsewhere.indexOf(title) !== -1 || elsewhere.indexOf(row.input) !== -1) return block(row, 'This is a page on another wiki');
      if (!page || page.invalid || page.special) return block(row, 'Not a valid title');
      row.title = page.title;
      if (page.missing) return block(row, 'This page does not exist');
      row.revid = page.lastrevid;
      row.data = { pageid: page.pageid, ns: page.ns, model: page.contentmodel, redirect: !!page.redirect, length: page.length };
      if (page.actions && page.actions[action] === false) block(row, CANNOT[action] || 'You can’t do this here');
    });
  }

  const seen: Record<string, boolean> = Object.create(null);
  rows.forEach((row) => {
    if (row.state === 'blocked') return;
    if (seen[row.title]) block(row, 'Already in the list');
    seen[row.title] = true;
  });
  return rows;
}

const titlesOf = (items: any[]): string[] => items.map((item) => item.title);

export async function loadCategory(name: string, api: Api, onCount?: (n: number) => void): Promise<string[]> {
  const cmtitle = 'Category:' + name.trim().replace(/^category\s*:\s*/i, '');
  return titlesOf(await api.getAll({ list: 'categorymembers', cmtitle, cmprop: 'title', cmlimit: 'max' }, 'categorymembers', onCount));
}

/** Pages whose title starts with the prefix; "Template:Foo" looks in that namespace. */
export async function loadPrefix(prefix: string, api: Api, onCount?: (n: number) => void): Promise<string[]> {
  // Everything after # would be dropped, and far more pages would match
  if (prefix.indexOf('#') !== -1) throw new Error('Remove the # part: titles can’t contain it');
  // The wiki splits the namespace off: only it knows all the names and aliases
  const { query = {} } = await api.get({ action: 'query', titles: [prefix.trim() + 'x'] });
  const page = (query.pages || [])[0];
  if (!page || page.invalid || page.ns < 0) return [];
  const name = page.ns === 0 ? page.title : page.title.slice(page.title.indexOf(':') + 1);
  return titlesOf(await api.getAll({
    list: 'allpages', apprefix: name.slice(0, -1), apnamespace: page.ns, aplimit: 'max',
  }, 'allpages', onCount));
}

export async function loadLinksHere(title: string, api: Api, onCount?: (n: number) => void): Promise<string[]> {
  return titlesOf(await api.getAll({ list: 'backlinks', bltitle: title.trim(), bllimit: 'max' }, 'backlinks', onCount));
}
