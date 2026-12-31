/** Where the navboxes go: pure functions, so that they can be tested. */
export const TRANSCLUDED = /^UraShimaSakataSen\/Discography\/|^SIXFONIA\/Songs$/;

/** The pages a navbox links to, in order: they are the ones that show it. */
export function pagesOf(navbox: string): string[] {
  const lists = navbox.replace(/<noinclude>[\s\S]*?<\/noinclude>/g, '').replace(/\|\s*(title|below|above)=.*$/gm, '');
  return [...new Set([...lists.matchAll(/\[\[([^\]|#]+)/g)].map((x) => x[1].trim()))];
}

/**
 * The text of an article with the navbox at its end, above the categories.
 * Unchanged if it is there already.
 */
export function withNavbox(text: string, name: string, transcluded = false): string {
  const call = `{{${name}}}`;
  if (text.includes(call)) return text;
  const box = transcluded ? `<noinclude>${call}</noinclude>` : call;
  // Categories, and the <noinclude> around them, up to the end of the page
  const end = /(?:\s*(?:<noinclude>|<\/noinclude>|\[\[Category:[^\]]*\]\]|\{\{Category\|[^{}]*\}\}|\{\{DEFAULTSORT:[^{}]*\}\}))*\s*$/i;
  const at = text.search(end);
  let tail = text.slice(at);
  let body = text.slice(0, at);
  // A </noinclude> that closes something in the body belongs to the body
  const stray = tail.match(/^\s*<\/noinclude>/i);
  if (stray) { body += stray[0]; tail = tail.slice(stray[0].length); }
  tail = tail.trim();
  const own = /^<noinclude>\s*/i;
  if (transcluded && own.test(tail)) return `${body.trimEnd()}\n\n${tail.replace(own, () => `<noinclude>\n${call}\n\n`)}`;
  return `${body.trimEnd()}\n\n${box}${tail ? `\n\n${tail}` : ''}`;
}
