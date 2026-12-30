/**
 * What a change of categories does to a page's wikitext. Pure: no `mw`, no DOM.
 * Text that only shows a category, such as inside <nowiki> or a comment, is left alone.
 */

export interface CategoryChange {
  mode: 'add' | 'remove' | 'replace';
  name: string;
  /** The new category of a replace */
  to?: string;
}

export interface Changed {
  text: string;
  done: CategoryChange[];
  /** Remove or replace: the category is not written on the page */
  missing: CategoryChange[];
  /** An unclosed comment or tag runs to the end of the page: nothing can be added after it */
  open: boolean;
}

const LITERAL = new RegExp('<!--[\\s\\S]*?(?:-->|$)'
  + '|<(nowiki|pre|syntaxhighlight|source|templatedata|math|score|mermaid|css)\\b(?:[^>"\']|"[^"]*"|\'[^\']*\')*?'
  + '(?:/>|>[\\s\\S]*?(?:</\\1\\s*>|$))', 'gi');
// [1] blanks before it, [2] name, [3] sort key with its |, [4] the rest of a line it ends.
// A key never spans lines or other links: a link that was never closed is no category.
const CATEGORY = /([ \t]*)\[\[[\s_]*category[\s_]*:([^\]|[\n]+)(\|[^[\]\n]*)?\]\]([ \t]*\n)?/gi;

/** 'category:foo_bar ' -> 'Foo bar', as MediaWiki writes it: only the first letter ignores case. */
export function cleanName(input: string): string {
  const name = input.replace(/[\s_]+/g, ' ').trim().replace(/^:?\s*category\s*:\s*/i, '').trim();
  const first = Array.from(name)[0] || '';
  const upper = first.toUpperCase();
  // 'ß' would become 'SS'; MediaWiki leaves such letters alone
  return (Array.from(upper).length === 1 ? upper : first) + name.slice(first.length);
}

export const isValidName = (name: string): boolean => name !== '' && !/[[\]{}|#<>\n]/.test(name);

/**
 * A character the text doesn't contain, to mark places in it. Made at runtime: MediaWiki
 * changes unusual characters when a gadget page is saved, so none may stand in the code.
 */
function unused(text: string): string {
  let code = 0xE000;
  while (text.indexOf(String.fromCharCode(code)) !== -1) code++;
  return String.fromCharCode(code);
}

/** Takes the literal parts out for the time of the work. */
function withoutLiterals(text: string, work: (rest: string) => string): string {
  const m = unused(text);
  const kept: string[] = [];
  const rest = text.replace(LITERAL, (part) => m + (kept.push(part) - 1) + m);
  return work(rest).replace(new RegExp(m + '(\\d+)' + m, 'g'), (_all, i) => kept[Number(i)]);
}

function has(text: string, name: string): boolean {
  let found = false;
  text.replace(CATEGORY, (all, _before, written) => { if (cleanName(written) === name) found = true; return all; });
  return found;
}

/**
 * Turns [[Category:name]] into `to`, or drops it. On a page, further ones are dropped as
 * duplicates; on a template they are usually other branches of an #if, so `every` keeps them.
 */
function swap(text: string, name: string, to: string | null, every: boolean): string {
  let first = true;
  // Stands where a line lost its beginning
  const drop = unused(text);
  return text.replace(CATEGORY, (all, before, written, key, after, at) => {
    if (cleanName(written) !== name) return all;
    if ((first || every) && to !== null) {
      first = false;
      return `${before}[[Category:${to}${key || ''}]]${after || ''}`;
    }
    // Alone on its line: the line goes too
    const starts = at === 0 || text[at - 1] === '\n';
    if (starts && after) return '';
    // A line that now starts with a blank would be drawn as preformatted text
    return starts ? drop : before + (after || '');
  }).replace(new RegExp(drop + '[ \\t]*', 'g'), '');
}

function append(text: string, names: string[], template: boolean): string {
  const lines = names.map((name) => `[[Category:${name}]]\n`).join('');
  if (template) {
    // Outside <noinclude> it would land on every page that uses the template
    const end = /\n?<\/noinclude>\s*$/i.exec(text);
    return end ? `${text.slice(0, end.index)}\n${lines}</noinclude>` : `${text}<noinclude>\n${lines}</noinclude>`;
  }
  return text + (text === '' || /\n$/.test(text) ? '' : '\n') + lines;
}

export function applyChanges(text: string, changes: CategoryChange[], o: { template: boolean }): Changed {
  const done: CategoryChange[] = [];
  const missing: CategoryChange[] = [];
  let open = false;
  text.replace(LITERAL, (part, tag, at) => {
    const closed = tag ? new RegExp('(?:/>|</' + tag + '\\s*>)$', 'i').test(part) : /-->$/.test(part);
    if (!closed && at + part.length === text.length) open = true;
    return part;
  });
  const out = withoutLiterals(text, (rest) => {
    let now = rest;
    changes.forEach((change) => {
      if (change.mode === 'add') return;
      if (!has(now, change.name)) { missing.push(change); return; }
      const to = change.mode === 'replace' && change.to && (o.template || !has(now, change.to)) ? change.to : null;
      now = swap(now, change.name, to, o.template);
      done.push(change);
    });
    const adds = open ? [] : changes.filter((change) => change.mode === 'add' && !has(now, change.name));
    if (adds.length) {
      now = append(now, adds.map((change) => change.name), o.template);
      adds.forEach((change) => done.push(change));
    }
    return now;
  });
  return { text: out, done, missing, open };
}

export interface DiffLine { kind: 'same' | 'removed' | 'added' | 'gap'; text: string }

/** The changed lines, each with one line around it. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const all: DiffLine[] = [];
  if (start > 0) all.push({ kind: 'same', text: a[start - 1] });
  if (midA.length * midB.length > 1000000) {
    // Changes too far apart to line up cheaply: say what is new and what is gone
    const inB = new Set(midB);
    const inA = new Set(midA);
    midA.filter((t) => !inB.has(t)).forEach((text) => all.push({ kind: 'removed', text }));
    midB.filter((t) => !inA.has(t)).forEach((text) => all.push({ kind: 'added', text }));
  } else {
    // Longest common run of lines
    const len = midA.map(() => new Array<number>(midB.length + 1).fill(0));
    len.push(new Array<number>(midB.length + 1).fill(0));
    for (let i = midA.length - 1; i >= 0; i--) {
      for (let j = midB.length - 1; j >= 0; j--) {
        len[i][j] = midA[i] === midB[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < midA.length || j < midB.length) {
      if (i < midA.length && j < midB.length && midA[i] === midB[j]) { all.push({ kind: 'same', text: midA[i] }); i++; j++; }
      else if (i < midA.length && (j >= midB.length || len[i + 1][j] >= len[i][j + 1])) all.push({ kind: 'removed', text: midA[i++] });
      else all.push({ kind: 'added', text: midB[j++] });
    }
  }
  if (endA < a.length) all.push({ kind: 'same', text: a[endA] });

  const near = (i: number): boolean => [i - 1, i, i + 1].some((k) => all[k] && all[k].kind !== 'same');
  const out: DiffLine[] = [];
  all.forEach((line, i) => {
    if (near(i)) out.push(line);
    else if (out.length && out[out.length - 1].kind !== 'gap') out.push({ kind: 'gap', text: '…' });
  });
  return out;
}
