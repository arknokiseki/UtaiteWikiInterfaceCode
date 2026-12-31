/**
 * What the editor changes in Module:Utaodo Collection/names.json, without DOM or network.
 * A name belongs to an account, a title to a video. Only a row without an account (its
 * video is gone) has its name by video.
 */

export interface Entry { name?: string; article?: string; title?: string }
export interface Names { singers: Record<string, Entry>; videos: Record<string, Entry> }
/** The row that was clicked; user is '' if nobody knows the account. */
export interface Row { video: string; user: string }
export interface Fields { name: string; article: string; title: string }

export const LONGEST = { name: 100, article: 200, title: 250 };

/**
 * One changed value that isn't saved yet. They are collected, also over several seasons,
 * and then saved in one edit.
 */
export interface Change {
    list: 'singers' | 'videos';
    id: string;
    key: keyof Fields;
    /** What was saved when the change was made. */
    before: string;
    after: string;
    /** The name on Nico Nico, for the list and the summary. */
    who: string;
    /** The season page it was made on. */
    page: string;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Throws if the page isn't JSON, so that a broken page is never overwritten. */
export function parseNames(text: string): Names {
    const data: unknown = JSON.parse(text);
    if (!isObject(data)) throw new Error('names.json has another form');
    // An empty list may come back as []
    const part = (x: unknown): Record<string, Entry> => (isObject(x) ? x as Record<string, Entry> : {});
    return { ...data, singers: part(data.singers), videos: part(data.videos) };
}

/** One line, composed characters, no control characters. */
export function clean(text: string): string {
    // eslint-disable-next-line no-control-regex
    return text.replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f\u200b\ufeff]/g, '').normalize('NFC').trim();
}

const own = (list: Record<string, Entry>, key: string): Entry => (key && Object.prototype.hasOwnProperty.call(list, key) && isObject(list[key]) ? list[key] : {});
const str = (x: unknown): string => (typeof x === 'string' ? x : '');

export function fieldsOf(names: Names, row: Row): Fields {
    const video = own(names.videos, row.video);
    const singer = row.user ? own(names.singers, row.user) : video;
    return { name: str(singer.name), article: str(singer.article), title: str(video.title) };
}

/** The entry with new values; empty ones go. */
function merged(entry: Entry, values: Entry): Entry | undefined {
    const out: Entry = { ...entry, ...values };
    (Object.keys(values) as (keyof Entry)[]).forEach((key) => { if (!values[key]) delete out[key]; });
    return Object.keys(out).length ? out : undefined;
}

function put(list: Record<string, Entry>, key: string, entry: Entry | undefined): Record<string, Entry> {
    const { [key]: _old, ...others } = list;
    return entry ? { ...others, [key]: entry } : others;
}

const KEYS = ['name', 'article', 'title'] as const;

/** Where a value is saved; null if the row has no place for it. */
function placeOf(row: Row, key: keyof Fields): Pick<Change, 'list' | 'id'> | null {
    if (key !== 'title' && row.user) return { list: 'singers', id: row.user };
    return row.video ? { list: 'videos', id: row.video } : null;
}

export const same = (a: Change, b: Change): boolean => a.list === b.list && a.id === b.id && a.key === b.key;

/**
 * The changes with those of one dialog. "shown" is what the dialog started with. A value
 * changed twice is one change, and one that is back to what is saved is none.
 */
export function addChanges(changes: Change[], row: Row, shown: Fields, after: Fields, who: string, page: string): Change[] {
    let out = changes;
    for (const key of KEYS) {
        const place = placeOf(row, key);
        if (!place || after[key] === shown[key]) continue;
        const change: Change = { ...place, key, before: shown[key], after: after[key], who, page };
        const old = out.find((c) => same(c, change));
        if (old) change.before = old.before;
        out = out.filter((c) => c !== old);
        if (change.after !== change.before) out = [...out, change];
    }
    return out;
}

const saved = (names: Names, { list, id, key }: Change): string => str(own(names[list], id)[key]);

/** The names with all changes. Nothing else is touched. */
export function withChanges(names: Names, changes: Change[]): Names {
    let out = names;
    for (const { list, id, key, after } of changes) {
        out = { ...out, [list]: put(out[list], id, merged(own(out[list], id), { [key]: after })) };
    }
    return out;
}

/** What somebody else gave another value since, with that value as the new "before". */
export function conflicts(names: Names, changes: Change[]): Change[] {
    return changes.filter((c) => saved(names, c) !== c.before && saved(names, c) !== c.after).map((c) => ({ ...c, before: saved(names, c) }));
}

/** What is still to save after "done" was saved: a value changed again meanwhile stays. */
export function afterSaving(changes: Change[], done: Change[]): Change[] {
    return changes.flatMap((c) => {
        const old = done.find((d) => same(c, d));
        if (!old) return [c];
        return old.after === c.after ? [] : [{ ...c, before: old.after }];
    });
}

/** The changes kept in the browser. Anything that doesn't look like one is left out. */
export function parseChanges(text: string | null): Change[] {
    let data: unknown;
    try { data = JSON.parse(text ?? '[]'); } catch { return []; }
    if (!Array.isArray(data)) return [];
    return data.filter((c): c is Change => isObject(c)
        && ['before', 'after', 'who', 'page', 'id'].every((k) => typeof c[k] === 'string')
        && KEYS.includes(c.key as keyof Fields)
        && (c.list === 'singers' ? /^\d+$/.test(c.id as string) && c.key !== 'title' : c.list === 'videos' && /^[a-z]{2}\d+$/.test(c.id as string)));
}

export function describe(c: Change): string {
    const what = c.key === 'title' ? `title of ${c.id}` : c.key;
    return `${c.who}: ${what} ${c.after ? `"${c.after}"` : 'removed'}`;
}

/** The edit summary: as many changes as fit (MediaWiki cuts at 500), then how many more. */
export function summaryOf(changes: Change[]): string {
    const start = 'Utaodo Collection, ';
    let out = '';
    for (let i = 0; i < changes.length; i++) {
        const next = (i ? '; ' : '') + describe(changes[i]);
        if (start.length + out.length + next.length > 440) {
            const left = changes.length - i;
            return i ? `${start}${out}; and ${left} more` : `${start}${left} ${left === 1 ? 'change' : 'changes'}`;
        }
        out += next;
    }
    return start + out;
}

/** Sorted by number, so that a change shows as one place in the history. */
export function toText(names: Names): string {
    const sorted = (list: Record<string, Entry>): string => {
        const keys = Object.keys(list).sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')) || (a < b ? -1 : 1));
        // Written by hand: objects put keys that look like numbers first, but in their own order
        const lines = keys.map((key) => `\t\t${JSON.stringify(key)}: ${JSON.stringify(list[key], null, '\t').replace(/\n/g, '\n\t\t')}`);
        return lines.length ? `{\n${lines.join(',\n')}\n\t}` : '{}';
    };
    const { singers, videos, ...rest } = names as Names & Record<string, unknown>;
    const others = Object.entries(rest).map(([key, value]) => `,\n\t${JSON.stringify(key)}: ${JSON.stringify(value)}`).join('');
    return `{\n\t"singers": ${sorted(singers)},\n\t"videos": ${sorted(videos)}${others}\n}`;
}
