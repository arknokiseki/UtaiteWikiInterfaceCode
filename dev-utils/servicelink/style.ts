/** Adds |style= to the links outside album cards, which stay small icons. */

const ALBUM = ['Album', 'AlbumType2'];

/** MediaWiki ignores the case of the first letter only: LL is not Ll. */
const title = (name: string) => name.trim().replace(/_/g, ' ').replace(/^./u, (c) => c.toUpperCase());

export function addStyle(text: string, templates: string[], style: 'icon' | 'text'): string {
  const open: { name: string; start: number }[] = [];
  const insert: number[] = [];
  // Parameters ({{{…}}}) and what isn't wikitext are skipped as a whole
  const token = /<!--[\s\S]*?-->|<nowiki>[\s\S]*?<\/nowiki>|\{\{\{[^{}]*\}\}\}|\{\{|\}\}/gi;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    if (m[0] === '{{') {
      open.push({ name: title(/^[^|{}<]*/.exec(text.slice(token.lastIndex))![0]), start: m.index });
    } else if (m[0] === '}}') {
      const call = open.pop();
      if (call && templates.includes(call.name) && !open.some((o) => ALBUM.includes(o.name))
        && !/\|\s*style\s*=/.test(text.slice(call.start, m.index))) insert.push(m.index);
    }
  }
  let out = text;
  for (const at of insert.sort((a, b) => b - a)) out = `${out.slice(0, at)}|style=${style}${out.slice(at)}`;
  return out;
}
