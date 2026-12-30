// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistPaste
 * Turns pasted text (song lines from an old list, cells copied from a
 * spreadsheet, or one video URL per line) into songs.json entries. Song lines
 * are read by SonglistWikitext. Pure: no DOM, no mw, no network.
 * Every value goes through SonglistSchema.sanitizeValue.
 */
(function (root: any) {
    'use strict';

    // Whole-string matches only, so nothing after the ID can ride along.
    const URL_RULES = [
        { field: 'youtube_id', re: /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s"<>]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/][^\s"<>]*)?$/ },
        { field: 'niconico_id', re: /^https?:\/\/(?:www\.|sp\.)?(?:nicovideo\.jp\/watch\/|nico\.ms\/)((?:sm|nm|so)\d+)(?:[?#/][^\s"<>]*)?$/ },
        { field: 'bilibili_id', re: /^https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]{10}|av\d+)(?:[?#/][^\s"<>]*)?$/ },
    ];

    const HEADERS: Record<string, string> = {
        'title': 'title', 'song': 'title', 'name': 'title',
        'date': 'upload_date', 'upload date': 'upload_date', 'uploaded': 'upload_date',
        'youtube': 'youtube_id', 'yt': 'youtube_id',
        'niconico': 'niconico_id', 'nicovideo': 'niconico_id', 'nnd': 'niconico_id', 'nico': 'niconico_id',
        'bilibili': 'bilibili_id', 'bb': 'bilibili_id',
        'featured': 'featured_artists', 'feat': 'featured_artists', 'featured artists': 'featured_artists',
        'type': 'song_type', 'song type': 'song_type',
        'translation': 'title_translation', 'version': 'version', 'notes': 'notes', 'note': 'notes',
    };

    const FIELD_CHOICES = ['ignore', 'title', 'upload_date', 'youtube_id', 'niconico_id', 'bilibili_id',
        'featured_artists', 'song_type', 'title_translation', 'version', 'notes'];

    const GUESS_ORDER = ['youtube_id', 'niconico_id', 'bilibili_id', 'upload_date'];
    const VIDEO_FIELDS: Record<string, boolean> = { youtube_id: true, niconico_id: true, bilibili_id: true };

    function S() { return root.SonglistSchema; }

    function extractId(text: any): any {
        const t = String(text || '').trim();
        for (let i = 0; i < URL_RULES.length; i++) {
            const m = URL_RULES[i].re.exec(t);
            if (m && !S().sanitizeValue(URL_RULES[i].field, m[1], {}).error) {
                return { field: URL_RULES[i].field, id: m[1] };
            }
        }
        return null;
    }

    function looksLike(field: string, v: string) {
        const x = extractId(v);
        if (x) return x.field === field;
        if (field === 'upload_date') return /^\d{4}(?:[-.]\d{1,2}(?:[-.]\d{1,2})?)?$/.test(v);
        return !S().sanitizeValue(field, v, {}).error;
    }

    function guessColumn(values: string[]) {
        const vals = values.filter(function (v) { return v !== ''; });
        if (!vals.length) return 'ignore';
        // A "Link" column mixing sites: name it after its most common site;
        // build() sends each URL to its own site's field.
        const sites: Record<string, number> = {};
        let urls = 0;
        vals.forEach(function (v) {
            const x = extractId(v);
            if (x) { urls++; sites[x.field] = (sites[x.field] || 0) + 1; }
        });
        if (urls / vals.length >= 0.6) {
            return Object.keys(sites).sort(function (a, b) { return sites[b] - sites[a]; })[0];
        }
        for (let i = 0; i < GUESS_ORDER.length; i++) {
            const f = GUESS_ORDER[i];
            const hits = vals.filter(function (v) { return looksLike(f, v); }).length;
            if (hits / vals.length >= 0.6) return f;
        }
        return 'text';
    }

    // What surrounds the songs of an old list: headings, templates, table and div tags
    const FURNITURE = /^\s*(?:=+.*=+|\{\{[^{}]*(?:\}\})?|\}\}|\{\|.*|\|.*|!.*|<\/?[a-z][^>]*>|__[A-Z]+__|;.*)\s*$/i;

    /** Songs written as on the old lists, or null when the text is something else. */
    function songLines(text: string) {
        const W = root.SonglistWikitext;
        if (!W || text.indexOf('\t') !== -1) return null;
        const songs: any[] = [];
        const skipped: string[] = [];
        text.split(/\r?\n/).forEach(function (line) {
            if (line.trim() === '' || FURNITURE.test(line)) return;
            if (W.isSongLine(line)) songs.push(W.read(line)); else skipped.push(line.trim());
        });
        return songs.length && songs.length >= skipped.length ? { songs: songs, skipped: skipped } : null;
    }

    function parse(text: any) {
        const listed = songLines(String(text || ''));
        if (listed) return { columns: [], rows: [], hasHeader: false, songs: listed.songs, skipped: listed.skipped };
        const lines = String(text || '').split(/\r?\n/)
            .filter(function (l) { return l.trim() !== ''; })
            .map(function (l) { return l.split('\t').map(function (c) { return c.trim(); }); });
        if (!lines.length) return { columns: [], rows: [], hasHeader: false };
        const width = Math.max.apply(null, lines.map(function (l) { return l.length; }));
        const padded = lines.map(function (l) {
            const c = l.slice();
            while (c.length < width) c.push('');
            return c;
        });
        const head = padded[0].map(function (c) {
            const name = c.toLowerCase();
            return Object.prototype.hasOwnProperty.call(HEADERS, name) ? HEADERS[name] : null;
        });
        const hasHeader = head.filter(Boolean).length >= Math.ceil(width / 2);
        const rows = hasHeader ? padded.slice(1) : padded;

        let columns: string[];
        if (hasHeader) {
            columns = head.map(function (h) { return h || 'ignore'; });
        } else {
            let titled = false;
            columns = [];
            for (let c = 0; c < width; c++) {
                const guess = guessColumn(rows.map(function (r) { return r[c]; }));
                if (guess !== 'text') columns.push(guess);
                else if (!titled) { titled = true; columns.push('title'); }
                else columns.push('ignore');
            }
        }
        // One column per field: a later duplicate guess is ignored.
        const seen: Record<string, boolean> = {};
        columns = columns.map(function (f) {
            if (f === 'ignore') return f;
            if (seen[f]) return 'ignore';
            seen[f] = true;
            return f;
        });
        return { columns: columns, rows: rows, hasHeader: hasHeader };
    }

    function toValue(field: string, raw: string): any {
        if (field === 'featured_artists') return raw === '' ? [] : raw.split(/\s*[,、]\s*/).filter(Boolean);
        if (field === 'notes') return raw === '' ? [] : [raw];
        if (field === 'youtube_id' || field === 'niconico_id' || field === 'bilibili_id') {
            if (raw === '') return null;
            const x = extractId(raw);
            return x && x.field === field ? x.id : raw;
        }
        if (field === 'upload_date') return raw.replace(/(\d)\.(?=\d|n\.d\.|\?\?)/gi, '$1-'); // the dots of "n.d." stay
        return raw === '' ? null : raw;
    }

    function build(rows: string[][], columns: string[], existing: any[], songs?: any[]) {
        const yt: Record<string, boolean> = Object.create(null);
        const nnd: Record<string, boolean> = Object.create(null);
        (existing || []).forEach(function (s: any) {
            if (s.youtube_id) yt[String(s.youtube_id)] = true;
            if (s.niconico_id) nnd[String(s.niconico_id)] = true;
        });
        const entries: any[] = [];
        const errors: any[] = [];
        const duplicates: number[] = [];
        const add = function (entry: any, r: number) {
            if ((entry.youtube_id && yt[entry.youtube_id]) || (entry.niconico_id && nnd[entry.niconico_id])) {
                duplicates.push(r);
            }
            entries.push(entry);
        };
        (songs || []).forEach(function (song: any, r: number) {
            const entry = JSON.parse(JSON.stringify(song));
            Object.keys(entry).forEach(function (field) {
                const res = S().sanitizeValue(field, entry[field], entry);
                entry[field] = res.value;
                if (res.error) errors.push({ row: r, field: field, message: res.error });
            });
            add(entry, r);
        });
        rows.forEach(function (cells, r) {
            const entry = S().blankEntry();
            columns.forEach(function (field, c) {
                if (field === 'ignore') return;
                const raw = cells[c] || '';
                if (raw === '' && field === 'song_type') return;
                if (VIDEO_FIELDS[field]) {
                    // A URL for another site goes to that site's field, unless
                    // that field already has a value from its own column.
                    const x = extractId(raw);
                    if (x && x.field !== field && !entry[x.field]) {
                        entry[x.field] = x.id;
                        return;
                    }
                }
                const v = toValue(field, raw);
                const res = S().sanitizeValue(field, v, entry);
                entry[field] = res.value;
                if (res.error) errors.push({ row: r, field: field, message: res.error });
            });
            add(entry, r);
        });
        return { entries: entries, errors: errors, duplicates: duplicates };
    }

    root.SonglistPaste = { extractId: extractId, parse: parse, build: build, FIELD_CHOICES: FIELD_CHOICES };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
