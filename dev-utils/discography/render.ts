/** Reads the parts of a rendered discography page that a merge may not lose. */

export interface Page { text: string; images: string[]; externallinks: string[]; categories: string[] }
export interface Render extends Page { rows: Map<string, number>; albums: number; ids: Set<string>; repeatedIds: string[]; errors: string[] }

const decode = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const plain = (html: string) => decode(html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/** An anchor as MediaWiki writes it into the page. */
export const anchor = (s: string) => decode(s).trim().replace(/ /g, '_');

export function read(page: Page): Render {
  const html = page.text;
  const rows = new Map<string, number>();
  for (const [row] of html.matchAll(/<tr\b[\s\S]*?<\/tr>/g)) {
    if (!row.includes('album-track-n')) continue;
    // Without the number: a track of one edition gets a label such as 1-ani
    const key = [...row.matchAll(/<td\b[\s\S]*?<\/td>/g)].slice(1).map((c) => plain(c[0])).join(' | ').replace(/( \| )+$/, '');
    if (key) rows.set(key, (rows.get(key) ?? 0) + 1);
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => anchor(m[1]));
  return {
    ...page, rows, ids: new Set(ids), repeatedIds: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
    albums: (html.match(/class="album[ "]/g) ?? []).length,
    errors: [
      ...[...html.matchAll(/<(\w+)[^>]*class="[^"]*\b(?:error|scribunto-error|mw-ext-cite-error)\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => plain(m[2])),
      ...[...html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '').matchAll(/\{\{.{0,60}/g)].map((m) => `raw code: ${m[0]}`),
    ],
  };
}

export interface Result { lost: string[]; fewer: string[]; added: string[] }

/** lost: nowhere on the new page. fewer: still there, but not as often; right for tracks that several editions share. */
export function compare(old: Render[], merged: Render): Result {
  const before = new Map<string, number>();
  for (const page of old) for (const [row, n] of page.rows) before.set(row, (before.get(row) ?? 0) + n);
  const lost = [...before.keys()].filter((row) => !merged.rows.has(row)).map((row) => `track: ${row}`);
  for (const [name, key] of [['image', 'images'], ['address', 'externallinks'], ['category', 'categories']] as const) {
    for (const x of new Set(old.flatMap((page) => page[key]))) if (!merged[key].includes(x)) lost.push(`${name}: ${x}`);
  }
  return {
    lost,
    fewer: [...before].filter(([row, n]) => (merged.rows.get(row) ?? n) < n).map(([row, n]) => `${n} → ${merged.rows.get(row)}: ${row}`),
    added: [...merged.rows.keys()].filter((row) => !before.has(row)).map((row) => `track: ${row}`),
  };
}

/** Where links in a text lead on the old pages: "Old page#Anchor". */
export function anchorsIn(text: string, titles: string[]): { title: string; anchor: string }[] {
  const upper = (s: string) => s.trim().replace(/_/g, ' ').replace(/^./u, (c) => c.toUpperCase());
  return [...text.matchAll(/\[\[:?([^[\]|#]+)#([^[\]|]+)/g)]
    .map((m) => ({ title: upper(m[1]), anchor: anchor(m[2]) })).filter((l) => titles.includes(l.title));
}
