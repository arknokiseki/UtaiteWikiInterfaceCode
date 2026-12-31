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

/** Somebody else changed one of the fields since the dialog was opened. */
export class Changed extends Error {
    constructor(public readonly theirs: Fields) { super('changed'); }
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

/**
 * The names after an edit. Only the fields that the editor changed are touched. Throws
 * Changed if somebody else gave one of those another value in the meantime.
 */
export function withChange(names: Names, row: Row, before: Fields, after: Fields): Names {
    const now = fieldsOf(names, row);
    const changed = (['name', 'article', 'title'] as const).filter((key) => after[key] !== before[key]);
    if (changed.some((key) => now[key] !== before[key] && now[key] !== after[key])) throw new Changed(now);

    const pick = (keys: (keyof Fields)[]): Entry => Object.fromEntries(keys.filter((key) => changed.includes(key)).map((key) => [key, after[key]]));
    let { singers, videos } = names;
    const singer = pick(['name', 'article']);
    if (Object.keys(singer).length) {
        if (row.user) singers = put(singers, row.user, merged(own(singers, row.user), singer));
        else if (row.video) videos = put(videos, row.video, merged(own(videos, row.video), singer));
    }
    if (changed.includes('title') && row.video) videos = put(videos, row.video, merged(own(videos, row.video), pick(['title'])));
    return { ...names, singers, videos };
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
