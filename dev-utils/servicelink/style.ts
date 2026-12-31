/** Finds the links of {{ServiceLink}} and its old names in a page, and adds |style= to them. */

const ALBUM = ['Album', 'AlbumType2'];

/** MediaWiki ignores the case of the first letter only: LL is not Ll. */
const title = (name: string) => name.trim().replace(/_/g, ' ').replace(/^./u, (c) => c.toUpperCase());

export interface Call { name: string; start: number; end: number; text: string; inAlbum: boolean }

/** The calls of these templates, without those in comments and nowiki. */
export function findCalls(text: string, templates: string[]): Call[] {
  const open: { name: string; start: number }[] = [];
  const calls: Call[] = [];
  // Parameters ({{{…}}}) and what isn't wikitext are skipped as a whole
  const token = /<!--[\s\S]*?-->|<nowiki>[\s\S]*?<\/nowiki>|\{\{\{[^{}]*\}\}\}|\{\{|\}\}/gi;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    if (m[0] === '{{') {
      open.push({ name: title(/^[^|{}<]*/.exec(text.slice(token.lastIndex))![0]), start: m.index });
    } else if (m[0] === '}}') {
      const call = open.pop();
      if (call && templates.includes(call.name)) {
        calls.push({ ...call, end: token.lastIndex, text: text.slice(call.start, token.lastIndex), inAlbum: open.some((o) => ALBUM.includes(o.name)) });
      }
    }
  }
  return calls;
}

/** The links outside album cards get |style=, unless they have one. */
export function addStyle(text: string, templates: string[], style: 'icon' | 'text'): string {
  const calls = findCalls(text, templates).filter((c) => !c.inAlbum && !/\|\s*style\s*=/.test(c.text));
  let out = text;
  for (const { end } of calls.sort((a, b) => b.end - a.end)) out = `${out.slice(0, end - 2)}|style=${style}${out.slice(end - 2)}`;
  return out;
}
