/** Which page gets which title, and what a redirect says. Pure: no `mw`, no DOM. */

export interface Pair { from: string; to: string }

/** "Old | New" per line; a tab also works, and so do [[links]]. `to` is empty when there is no second part. */
export function parsePairs(text: string, clean: (one: string) => string[]): Pair[] {
  return text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const m = /^((?:[*#:;]+\s*)?\[\[[^\]]*\]\]|[^|\t]+)\s*[|\t](.+)$/.exec(line);
    if (!m) return { from: line, to: '' };
    return { from: clean(m[1])[0] || '', to: clean(m[2])[0] || '' };
  });
}

/** Swaps plain text in a title. The namespace is never touched. */
export function changeTitle(title: string, ns: number, find: string, put: string): string {
  const at = ns === 0 ? 0 : title.indexOf(':') + 1;
  return title.slice(0, at) + title.slice(at).split(find).join(put).replace(/\s+/g, ' ').trim();
}

const REDIRECT = /^(\s*#redirect\s*:?\s*\[\[\s*:?\s*)([^\]|#[\n]+?)(\s*(?:#[^\]|]*)?(?:\|[^\]]*)?\]\])/i;
const same = (a: string, b: string): boolean => {
  // The first letter ignores case, also after a namespace
  const tidy = (t: string): string => t.replace(/[\s_]+/g, ' ').trim()
    .replace(/^([^:]*)\s*:\s*(.)/, (_all, ns, c) => `${ns.trim()}:${c.toUpperCase()}`).replace(/^./, (c) => c.toUpperCase());
  return tidy(a) === tidy(b);
};

/** The redirect with its new target, or null when it doesn't point at `from` (any more). */
export function repointed(text: string, from: string, to: string): string | null {
  const m = REDIRECT.exec(text);
  if (!m || !same(m[2], from)) return null;
  return m[1] + to + m[3] + text.slice(m[0].length);
}
