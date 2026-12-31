/**
 * Parity gate for merging Template:Album into the main design.
 *
 * The track-table gate (album-parity.ts) cannot answer this one: the legacy
 * design has no track table, and both designs read tracks through the same
 * Module:Album code anyway. What the merge can break is everything else the
 * legacy design shows. So this compares what MediaWiki itself reports about two
 * renders of a page — external links, files, internal links, categories and
 * element ids — and flags anything the current render has that the candidate
 * lacks.
 *
 * Read-only, like everything else under dev-utils/wiki-audit: no mwn write
 * method is imported here. See the header of lib/api.ts.
 */

export interface RenderFacts {
  externallinks: string[];
  images: string[];
  links: string[];
  categories: string[];
  ids: string[];
  /** The rendered html, searched for crossfade video ids. */
  html: string;
}

export interface MergeDiff {
  /** Present now, absent in the candidate, and not explained: a failure. */
  missing: string[];
  /** Present now, absent in the candidate, and expected to go. */
  allowed: string[];
  /** New in the candidate. Reported, never a failure. */
  added: string[];
}

/** The legacy design's crossfade icons; the main design embeds the video instead. */
const LEGACY_ICONS = new Set(['Yt.png', 'NoYt.png', 'NoNv.png']);

const SINGERS = 'Singers_with_Albums_or_Singles';
const SCRIPT_ERRORS = 'Pages_with_Script_Errors';

/** Decodes the entities MediaWiki leaves in attribute values (anchorencode emits &#95;). */
function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Reduces an action=parse result (formatversion 2) to comparable facts. */
export function extractFacts(parse: any): RenderFacts {
  const html: string = parse.text ?? '';
  return {
    externallinks: [...new Set<string>(parse.externallinks ?? [])],
    images: [...new Set<string>(parse.images ?? [])],
    links: [...new Set<string>((parse.links ?? []).map((l: any) => l.title))],
    categories: [...new Set<string>((parse.categories ?? []).map((c: any) => c.category))],
    ids: [...new Set([...html.matchAll(/\sid="([^"]*)"/g)].map((m) => decode(m[1])))],
    html,
  };
}

/** The video id of a YouTube or niconico link, or null for any other link. */
export function videoId(url: string): string | null {
  // [?&=]v= also finds the id in a doubled "watch?v=v=ID".
  const yt = /(?:[?&=]v=|youtu\.be\/)([\w-]{11})/.exec(url);
  if (yt) return yt[1];
  const nnd = /(?:nicovideo\.jp\/watch\/|nico\.ms\/)([a-z]{2}\d+|\d+)/i.exec(url);
  return nnd ? nnd[1] : null;
}

/** A YouTube or niconico watch link: the shape the legacy crossfade link has. */
const WATCH_LINK = /youtube\.com\/watch\?|nicovideo\.jp\/watch\//;

export interface CompareOptions {
  /** True when every album on the page is type=collab or type=unit. */
  singersMayDrop: boolean;
}

export function compareRenders(now: RenderFacts, next: RenderFacts, opts: CompareOptions): MergeDiff {
  const diff: MergeDiff = { missing: [], allowed: [], added: [] };

  const check = (kind: keyof Omit<RenderFacts, 'html'>, explain: (v: string) => string | null) => {
    const after = new Set(next[kind]);
    for (const v of now[kind]) {
      if (after.has(v)) continue;
      const why = explain(v);
      if (why) diff.allowed.push(`${kind}: ${v} (${why})`);
      else diff.missing.push(`${kind}: ${v}`);
    }
    const before = new Set(now[kind]);
    for (const v of next[kind]) if (!before.has(v)) diff.added.push(`${kind}: ${v}`);
  };

  check('externallinks', (url) => {
    const id = videoId(url);
    if (id && next.html.includes(id)) return 'crossfade now embedded';
    // "watch?v=???" or "watch?v=https://…playlist…" never played anything.
    if (!id && WATCH_LINK.test(url)) return 'legacy watch link with no video id';
    return null;
  });
  check('images', (file) => (LEGACY_ICONS.has(file) ? 'legacy crossfade icon' : null));
  // {{Freshness}} links the page's last editor, and a text= render has no
  // revision, so that link only exists on the page= side.
  check('links', (title) => (title.startsWith('User:') ? 'last-editor link; text= renders have no revision' : null));
  check('categories', (cat) => {
    if (cat === SINGERS && opts.singersMayDrop) return 'collab/unit only';
    // The legacy design runs out of Lua time on pages with many albums.
    if (cat === SCRIPT_ERRORS) return 'script error gone';
    return null;
  });
  check('ids', () => null);

  // A script error the candidate introduces is a failure, not an addition.
  if (next.categories.includes(SCRIPT_ERRORS) && !now.categories.includes(SCRIPT_ERRORS)) {
    diff.missing.push(`categories: ${SCRIPT_ERRORS} added (new script error)`);
  }

  return diff;
}

const INVOCATION = /\{\{\s*(?:[Tt]emplate\s*:\s*)?[Aa]lbum(?:Type2)?\s*(?=[|}])/g;

/** Points every {{Album}} and {{AlbumType2}} call at `sandbox`; null when there is none. */
export function retarget(wikitext: string, sandbox: string): string | null {
  let n = 0;
  const out = wikitext.replace(INVOCATION, () => {
    n++;
    return `{{${sandbox}`;
  });
  return n ? out : null;
}

/** The type= of every {{Album}}/{{AlbumType2}} call on the page, in order. */
export function albumTypes(wikitext: string): string[] {
  const types: string[] = [];
  for (const m of wikitext.matchAll(INVOCATION)) {
    // Walk to the call's closing braces, tracking nesting.
    let depth = 0;
    let end = -1;
    for (let i = m.index!; i < wikitext.length - 1; i++) {
      const two = wikitext.slice(i, i + 2);
      if (two === '{{') { depth++; i++; }
      else if (two === '}}') { depth--; i++; if (depth === 0) { end = i + 1; break; } }
    }
    const body = wikitext.slice(m.index!, end < 0 ? undefined : end);
    // Top-level |type= only: nested calls are skipped by blanking them first.
    const flat = body.slice(2).replace(/\{\{[\s\S]*?\}\}/g, '');
    const t = /\|\s*type\s*=\s*([^|}]*)/.exec(flat);
    types.push(t ? t[1].trim() : '');
  }
  return types;
}
