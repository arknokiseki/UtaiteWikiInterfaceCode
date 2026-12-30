/** Compares what two versions of {{Utaite}} make of the same article. */

export interface Rendered {
  html: string;
  categories: string[];
  links: string[];
  properties: Record<string, unknown>;
  bucket: { bucket: string; data: Record<string, unknown> }[];
  warnings: string[];
  ms: number[];
}

export type Kind = 'icon' | 'hover' | 'row' | 'category' | 'check-category' | 'seo' | 'schema' | 'bucket' | 'junk-link' | 'link' | 'error';
export interface Difference { kind: Kind; detail: string }

export interface Icon { key: string; hover: string }
export interface Facts {
  icons: Icon[];
  /** The box without its icons. */
  box: string;
  schema: Record<string, string>;
  outside: string;
}

const CHECKS = ['Utaite_with_unknown_fields', 'Utaite_with_accounts_to_check', 'Utaite_with_a_field_filled_in_twice'];

const tidy = (s: string): string => s.replace(/<!--.*?-->/gs, '').replace(/&#160;|&nbsp;/g, ' ').replace(/\s+/g, ' ')
  .replace(/> /g, '>').replace(/ </g, '<').trim();

/** One icon: where it links to, what is drawn, and its text on hover. */
function icon(cell: string): Icon {
  const hrefs = [...cell.matchAll(/href="([^"]*)"/g)].map((x) => x[1]);
  const drawn = [...cell.matchAll(/<img[^>]*src="([^"]*)"|class="([^"]*(?:fa-|uw-|niconico-icon|dead-icon)[^"]*)"/g)].map((x) => x[1] ?? x[2]);
  const text = cell.replace(/<style.*?<\/style>/gs, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const hover = (cell.match(/title="([^"]*)"/)?.[1] ?? '').replace(/&#160;|&nbsp;/g, ' ').trim();
  return { key: [hrefs.join(' '), drawn.join(' '), text].join(' | '), hover };
}

export function facts(html: string): Facts {
  const icons: Icon[] = [];
  const from = html.indexOf('<aside');
  const to = html.lastIndexOf('</aside>');
  let box = html.slice(from, to).replace(/<div class="pi-smart-data-value[^>]*>(.*?)<\/div>/gs, (_, cell: string) => {
    icons.push(icon(cell));
    return '';
  });
  box = tidy(box).replace(/ data-source="[^"]*"/g, '');
  const schema: Record<string, string> = {};
  const data = html.match(/<div id="utaite-schema-data"([^>]*)>/)?.[1] ?? '';
  for (const [, name, value] of data.matchAll(/data-([a-z]+)="([^"]*)"/g)) schema[name] = value.trim();
  const outside = tidy(html.slice(0, Math.max(from, 0)) + html.slice(Math.max(to, 0)))
    .replace(/<div id="utaite-schema-data"[^>]*>/, '').replace(/<a [^>]*title="Utaite(?:Name|Image)::.*?<\/a>|<a [^>]*title="HasUtaiteProfile.*?<\/a>/g, '')
    .replace(/<span style="display:none;"><\/span>/g, '').replace(/<\/?p>|<br ?\/?>/g, '').replace(/ /g, '');
  return { icons, box, schema, outside };
}

function lists(kind: Kind, a: string[], b: string[]): Difference[] {
  return [
    ...a.filter((x) => !b.includes(x)).map((x) => ({ kind, detail: `- ${x}` })),
    ...b.filter((x) => !a.includes(x)).map((x) => ({ kind, detail: `+ ${x}` })),
  ];
}

/** The part where two long texts differ. */
function where(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let end = 0;
  while (end < a.length - i && end < b.length - i && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const cut = (s: string) => s.slice(Math.max(0, i - 40), s.length - end + 20).slice(0, 300);
  return `- ${cut(a)}\n  + ${cut(b)}`;
}

const record = (o: Record<string, unknown>): string[] => Object.entries(o)
  .map(([k, v]) => `${k}=${typeof v === 'string' ? v.replace(/&#160;|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() : JSON.stringify(v)}`);

export function diff(a: Rendered, b: Rendered): Difference[] {
  const [x, y] = [facts(a.html), facts(b.html)];
  const out: Difference[] = [];
  const keysA = x.icons.map((i) => i.key);
  const keysB = y.icons.map((i) => i.key);
  const icons = lists('icon', keysA, keysB);
  out.push(...icons);
  for (const key of new Set([...keysA, ...keysB])) {
    const [n, k] = [keysA.filter((q) => q === key).length, keysB.filter((q) => q === key).length];
    if (n && k && n !== k) out.push({ kind: 'icon', detail: `${n} times, now ${k}: ${key}` });
  }
  const [sameA, sameB] = [keysA.filter((q) => keysB.includes(q)), keysB.filter((q) => keysA.includes(q))]
    .map((l) => l.filter((q, i) => l.indexOf(q) === i));
  if (sameA.join('\n') !== sameB.join('\n')) out.push({ kind: 'icon', detail: `other order: ${sameA.join(', ')}\n  now ${sameB.join(', ')}` });
  for (const key of sameA) {
    const [p, q] = [x.icons, y.icons].map((l) => l.find((i) => i.key === key)!.hover);
    if (p !== q) out.push({ kind: 'hover', detail: `"${p}" → "${q}"` });
  }
  if (x.box !== y.box) out.push({ kind: 'row', detail: where(x.box, y.box) });
  if (x.outside !== y.outside) out.push({ kind: 'row', detail: `outside the box: ${where(x.outside, y.outside)}` });
  out.push(...lists('schema', record(x.schema).filter((s) => !s.endsWith('=')), record(y.schema).filter((s) => !s.endsWith('='))));
  for (const d of lists('category', a.categories, b.categories)) {
    out.push(CHECKS.includes(d.detail.slice(2)) ? { ...d, kind: 'check-category' } : d);
  }
  for (const d of lists('link', a.links, b.links)) {
    out.push(/^- (HasUtaiteProfile|UtaiteName|UtaiteImage)::/.test(d.detail) ? { ...d, kind: 'junk-link' } : d);
  }
  out.push(...lists('seo', record(a.properties), record(b.properties)));
  const row = (r: Rendered, name: string) => r.bucket.filter((q) => q.bucket === name).flatMap((q) => record(q.data));
  out.push(...lists('bucket', row(a, 'utaite'), row(b, 'utaite')));
  if (/scribunto-error|class="error"/.test(b.html) && !/scribunto-error|class="error"/.test(a.html)) {
    out.push({ kind: 'error', detail: b.html.match(/(?:scribunto-error|class="error")[^<]*/)![0] });
  }
  return out;
}
