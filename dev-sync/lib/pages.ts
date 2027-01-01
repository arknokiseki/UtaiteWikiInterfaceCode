/** What dev-sync/publish.ts knows about pages, apart from the wiki itself. */
import { encodeSegment } from '../../dev-utils/wiki-audit/lib/titles.ts';

const FOLDERS: Record<string, string> = {
  Module: 'modules', Template: 'templates', Category: 'categories', MediaWiki: 'mediawiki', Bucket: 'buckets', 'Utaite Wiki': 'project',
};

/** The files that may hold a page, most likely first. */
export function candidates(title: string): string[] {
  const colon = title.indexOf(':');
  const folder = FOLDERS[title.slice(0, colon)];
  const name = (folder ? title.slice(colon + 1) : title).split('/').map(encodeSegment).join('/');
  const path = `wiki/${folder ?? 'pages'}/${name}`;
  // Page names that end in .css have it twice: styles.css.css. A .json or .js page is the file itself.
  return [`${path}.lua`, `${path}.css`, `${path}.json`, `${path}.wikitext`, ...(/\.(json|js)$/.test(path) ? [path] : [])];
}

/** "Module:A|Template:B=wiki/templates/other name.wikitext" → pages with the file they name, if any. */
export function parsePages(list: string): { title: string; file?: string }[] {
  return list.split('|').map((item) => item.trim()).filter(Boolean).map((item) => {
    const at = item.indexOf('=wiki/');
    return at < 0 ? { title: item } : { title: item.slice(0, at), file: item.slice(at + 1) };
  });
}

/** The same for two texts that MediaWiki treats as the same page. */
export function clean(text: string): string {
  if (/^\s*[{[]/.test(text)) {
    try { return JSON.stringify(JSON.parse(text)); } catch { /* wikitext can start with {{ or [[ */ }
  }
  return text.replace(/\r/g, '').trim();
}

export type State = 'same' | 'new' | 'changes' | 'EDITED' | 'GONE';

/** For files of the repository: anything on the wiki that was never committed is somebody's edit. */
export function stateOfFile(live: string | null, text: string, committed: string[]): State {
  if (live === null) return 'new';
  if (clean(live) === clean(text)) return 'same';
  return committed.some((old) => clean(old) === clean(live)) ? 'changes' : 'EDITED';
}

/** For a plan: the page has to be at the revision the text was made from. null: the page must not exist. */
export function stateOfPlan(live: { text: string; revid: number } | null, text: string, base: number | null): State {
  if (live && clean(live.text) === clean(text)) return 'same';
  if (!live) return base === null ? 'new' : 'GONE';
  return live.revid === base ? 'changes' : 'EDITED';
}
