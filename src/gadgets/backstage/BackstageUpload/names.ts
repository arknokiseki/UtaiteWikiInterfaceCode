/** Names, licenses and page text: everything about a file that is only text. */
import type { Card } from './types.js';

export interface License { value: string; label: string }
export interface LicenseGroup { label: string; items: License[] }

const split = (name: string): [string, string] => {
  const m = /^(.*)\.([^.\s/]{1,10})$/.exec(name);
  return m ? [m[1], m[2].toLowerCase()] : [name, ''];
};

/** The name without its ending, and the ending. */
export function nameOf(file: string): { name: string; ext: string } {
  const [name, ext] = split(file);
  return { name: tidy(name), ext };
}

/** MediaWiki's own answer to characters a file name can't have is a dash */
export const tidy = (name: string): string => name.replace(/[\x00-\x1f\x7f]/g, '').replace(/[#<>[\]|{}/\\:]/g, '-').replace(/[\s_]+/g, ' ').trim();

/** "a.png" typed into the name of a PNG must not become "a.png.png" */
export function fileName(card: Card): string {
  const name = tidy(card.name);
  const [bare, ext] = split(name);
  return `${ext && ext === card.ext ? bare : name}${card.ext ? '.' + card.ext : ''}`;
}

/** An empty `find` puts the text in front. Throws when the pattern is no regular expression. */
export function renamed(name: string, find: string, put: string, regex: boolean): string {
  if (!find) return put + name;
  return regex ? name.replace(new RegExp(find, 'g'), put) : name.split(find).join(put);
}

/** MediaWiki:Licenses, as Special:Upload reads it: a line with | is a license, any other a heading. */
export function parseLicenses(text: string): LicenseGroup[] {
  const groups: LicenseGroup[] = [];
  const path: string[] = [];
  text.split(/\r?\n/).forEach((line) => {
    const m = /^(\*+)\s*(.+?)\s*$/.exec(line);
    if (!m) return;
    const depth = m[1].length - 1;
    const bar = m[2].indexOf('|');
    if (bar === -1) {
      path.length = Math.min(path.length, depth);
      path.push(m[2].replace(/:$/, ''));
      return;
    }
    path.length = Math.min(path.length, depth);
    const label = path.join(' · ');
    let group = groups[groups.length - 1];
    if (!group || group.label !== label) groups.push(group = { label, items: [] });
    group.items.push({ value: m[2].slice(0, bar).trim(), label: m[2].slice(bar + 1).trim() });
  });
  return groups;
}

/** The same sections as Special:Upload's own form gives a file page here. */
export function pageText(source: string, description: string, license: string): string {
  const about = [source.trim() && `Source: ${source.trim()}`, description.trim()].filter(Boolean).join('\n\n');
  return [about && `== Summary ==\n${about}`, license && `== Licensing ==\n{{${license}}}`].filter(Boolean).join('\n\n');
}

export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
