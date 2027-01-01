/** Finds the name of a page in the code of other pages. */

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface Mentions { sure: boolean; word: boolean }

/**
 * sure: the code names the page as a page: {{Name}}, #invoke:Name, Template:Name, Module:Name.
 * word: the name stands there as a word. That is also how a name looks that Lua puts together,
 * such as 'Template:' .. name. Names of up to three letters are too short to say anything.
 */
export function mentions(code: string, title: string): Mentions {
  const colon = title.indexOf(':');
  const space = title.slice(0, colon);
  const name = title.slice(colon + 1);
  const first = name[0].toLowerCase() === name[0].toUpperCase() ? escape(name[0]) : `[${name[0].toLowerCase()}${name[0].toUpperCase()}]`;
  const rest = escape(name.slice(1)).replace(/[ _]/g, '[ _]');
  const end = '(?![\\w/])'; // Box is not Box/doc
  const ways = [`${escape(space)}\\s*:\\s*${first}${rest}${end}`];
  if (space === 'Template') ways.push(`\\{\\{\\s*(?:(?:safe)?subst:|msgnw:)?\\s*${first}${rest}\\s*(?=[|}<\\n])`);
  if (space === 'Module') ways.push(`#invoke:\\s*${first}${rest}\\s*(?=[|}<\\n])`);
  return {
    sure: new RegExp(ways.join('|'), 'i').test(code) && new RegExp(ways.join('|')).test(code),
    word: name.length > 3 && new RegExp(`(?<![\\w/])${first}${rest}${end}`).test(code),
  };
}
