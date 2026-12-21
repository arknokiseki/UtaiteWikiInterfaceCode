/**
 * Text work for the category editor: what an edit does to a page's wikitext, and
 * how a suggestion is highlighted. Pure: no `mw`, no DOM.
 */

export interface CategoryEdits {
  add: string[];
  remove: string[];
  /** The Category namespace's local name */
  namespace: string;
  /** Template pages: what stands outside <noinclude> lands on every page using them */
  template: boolean;
}

/** Only wikitext can hold [[Category:…]]; in Lua, CSS or JSON it would break the page. */
export function canHoldCategories(contentModel: string): boolean {
  return contentModel === 'wikitext';
}

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function categoryRegex(namespace: string, name: string): RegExp {
  const pattern = escRe(name).replace(/[ _]+/g, '[ _]+');
  return new RegExp(`\\[\\[\\s*${escRe(namespace)}\\s*:\\s*${pattern}\\s*(?:\\|[^\\]]*)?\\]\\]`, 'gi');
}

export function applyCategoryEdits(text: string, edits: CategoryEdits): string {
  let out = text;
  edits.remove.forEach((name) => { out = out.replace(categoryRegex(edits.namespace, name), ''); });

  const added = edits.add
    .filter((name) => !categoryRegex(edits.namespace, name).test(out))
    .map((name) => `[[${edits.namespace}:${name}]]\n`)
    .join('');

  if (edits.template) {
    if (!added) return out;
    const end = /\n?<\/noinclude>\s*$/i.exec(out);
    return end
      ? `${out.slice(0, end.index)}\n${added}</noinclude>`
      : `${out}<noinclude>\n${added}</noinclude>`;
  }

  if (added) out += (/\n$/.test(out) ? '' : '\n') + added;
  return out.replace(/\n{3,}/g, '\n\n');
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHTML = (s: string): string => String(s || '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** The text as HTML with every match of the query marked. */
export function highlightMatch(text: string, query: string): string {
  const q = query.trim();
  if (!q) return escapeHTML(text);
  // Split before escaping: matching the escaped text would find "amp" in "&amp;".
  return text.split(new RegExp(`(${escRe(q)})`, 'ig'))
    .map((part, i) => (i % 2 ? `<span class="match">${escapeHTML(part)}</span>` : escapeHTML(part)))
    .join('');
}
