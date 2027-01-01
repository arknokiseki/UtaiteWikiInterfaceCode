/** What a reader gets from expanded wikitext, so that two versions of a template can be compared. */

export interface Facts { files: string[]; categories: string[]; links: string[]; addresses: string[]; errors: string[]; text: string }
export type Kind = 'error' | 'lost file' | 'lost category' | 'lost link' | 'lost address' | 'text' | 'added';
export interface Difference { kind: Kind; detail: string }

const page = (name: string) => name.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().replace(/^./u, (c) => c.toUpperCase());
const unique = (list: string[]) => [...new Set(list)].sort();
const decode = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function facts(expanded: string): Facts {
  const source = expanded.replace(/<!--[\s\S]*?-->/g, '').replace(/\x7f?'"`UNIQ-[\s\S]*?-QINU`"'\x7f?/g, '');
  const files: string[] = [];
  const categories: string[] = [];
  const links: string[] = [];
  for (const [, colon, target] of source.matchAll(/\[\[\s*(:?)([^[\]|{}<>]+)/g)) {
    const [, space, name] = /^\s*(file|image|category)\s*:\s*(.+)$/i.exec(target) ?? [];
    if (space && !colon) (space.toLowerCase() === 'category' ? categories : files).push(page(name));
    else links.push(page(target));
  }
  const text = decode(source
    .replace(/<(style|templatestyles)\b[^>]*?(\/>|>[\s\S]*?<\/\1>)/gi, '')
    .replace(/\[\[\s*(?:file|image|category)\s*:[^[\]]*(?:\[\[[^\]]*\]\][^[\]]*)*\]\]/gi, ' ')
    .replace(/\[\[(?:[^[\]|]*\||:)?([^[\]]*)\]\]/g, '$1')
    .replace(/\[(?:https?:)?\/\/[^\s\]]+\s*([^\]]*)\]/g, '$1')
    .replace(/<[^>]*>/g, ' ').replace(/'{2,}/g, '')).replace(/\s+/g, ' ').trim();
  return {
    files: unique(files), categories: unique(categories), links: unique(links), text,
    addresses: unique([...source.matchAll(/https?:\/\/[^\s\]|"<>{}]+/g)].map((m) => decode(m[0]))),
    errors: unique([...source.matchAll(/<(\w+)[^>]*class="[^"]*\b(?:error|scribunto-error)\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]*>/g, '').trim())),
  };
}

export function compare(before: Facts, after: Facts): Difference[] {
  const out: Difference[] = [];
  const lost = (kind: Kind, a: string[], b: string[]) => {
    for (const x of a) if (!b.includes(x)) out.push({ kind, detail: x });
    for (const x of b) if (!a.includes(x)) out.push({ kind: 'added', detail: `${kind.replace('lost ', '')} ${x}` });
  };
  for (const e of after.errors) if (!before.errors.includes(e)) out.push({ kind: 'error', detail: e });
  lost('lost file', before.files, after.files);
  lost('lost category', before.categories, after.categories);
  lost('lost link', before.links, after.links);
  lost('lost address', before.addresses, after.addresses);
  if (before.text !== after.text) out.push({ kind: 'text', detail: `${before.text}\n      new: ${after.text}` });
  return out;
}
