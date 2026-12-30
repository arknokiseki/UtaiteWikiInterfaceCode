// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistWikitext
 * Reads song lines the way they are written on the wiki's old lists, such as
 *   # "Title" {{yt|id}}{{nnd|id}} (Translation) -English ver.- {{feat|[[X]]}} (2020.05.05) {{Orikyoku}}
 * into songs.json entries. Whatever has no field of its own goes to the notes,
 * so nothing written on the line is lost. Pure: no DOM, no mw, no network.
 */
(function (root: any) {
    'use strict';

    const LINE = /^[#*:;\s]*(?:'{2,5})?["“](.+)$/;
    const DATE = /\d{4}\.(?:\d{1,2}|n\.d\.|\?\?)(?:\.(?:\d{1,2}|n\.d\.|\?\?))?/i;
    // What a bracket after the title says when it is not the title's translation
    const NOT_TRANSLATION = /\b(?:covers?|ver|version|remix|mix|edit|ost|op|ed|opening|ending|theme|songs?|parody|only|chorus|albums?|singles?|demo|medley|arrange|arranged|released?|from|feat|acoustic|piano|live|livestream|stream|mylist|original|key|battle|collab|with|part|insert|anniversary|birthday|short|full|size|mv|pv|bgm|vocaloid|by|for)\b|[[\]{}<>'’]{2}|https?:/i;

    // Templates that stand for a name, so they can be part of a list of artists
    const NAME = /^\{\{\s*(?:vw|vlw|vyw|vtw|ulw|svw|psw|ow|cw|dvw|jpop|kpop|wp|wp ja)\s*\|/i;

    interface Token { kind: 'template' | 'link' | 'bracket' | 'text'; text: string }

    /** End of the {{…}}, [[…]], […] or (…) that starts at i, or -1 when it is never closed. */
    function closing(s: string, i: number, open: string, close: string): number {
        let depth = 0;
        for (let k = i; k < s.length;) {
            if (s.substr(k, open.length) === open) { depth++; k += open.length; }
            else if (s.substr(k, close.length) === close) { depth--; k += close.length; if (!depth) return k; }
            else k++;
        }
        return -1;
    }

    function tokens(s: string): Token[] {
        const out: Token[] = [];
        const PAIRS: [string, string, Token['kind']][] = [['{{', '}}', 'template'], ['[[', ']]', 'link'], ['[', ']', 'link'], ['(', ')', 'bracket']];
        let text = '';
        const flush = function () { if (text) out.push({ kind: 'text', text: text }); text = ''; };
        for (let i = 0; i < s.length;) {
            const pair = PAIRS.filter(function (p) { return s.substr(i, p[0].length) === p[0]; })[0];
            const end = pair ? closing(s, i, pair[0], pair[1]) : -1;
            if (pair && end !== -1) {
                flush();
                out.push({ kind: pair[2], text: s.slice(i, end) });
                i = end;
            } else {
                text += s[i];
                i++;
            }
        }
        flush();
        return out;
    }

    function template(text: string): { name: string; args: string[]; named: Record<string, string> } {
        const parts: string[] = [''];
        tokens(text.slice(2, -2)).forEach(function (t) {
            if (t.kind !== 'text') { parts[parts.length - 1] += t.text; return; }
            t.text.split('|').forEach(function (p, i) { if (i) parts.push(p); else parts[parts.length - 1] += p; });
        });
        const args: string[] = [];
        const named: Record<string, string> = Object.create(null);
        parts.slice(1).forEach(function (p) {
            const m = /^\s*([a-z]+)\s*=([\s\S]*)$/i.exec(p);
            if (m) named[m[1].toLowerCase()] = m[2].trim();
            else args.push(p.trim());
        });
        return { name: parts[0].trim().toLowerCase().replace(/_/g, ' '), args: args, named: named };
    }

    /** {{VW|Page|Shown}} -> Shown: titles and artist names can't hold templates. */
    function plain(s: string): string {
        return tokens(s).map(function (t) {
            if (t.kind === 'bracket') return '(' + plain(t.text.slice(1, -1)) + ')';
            if (t.kind !== 'template') return t.text;
            const x = template(t.text);
            return x.args.length ? plain(x.args[x.args.length - 1]) : x.name;
        }).join('').replace(/\s+/g, ' ').trim();
    }

    /** "A, [[B & C]] and D" -> A, [[B & C]], D. Names with & inside a link stay whole. */
    function people(s: string): string[] {
        const parts = [''];
        tokens(s).forEach(function (t) {
            if (t.kind !== 'text') { parts[parts.length - 1] += t.text; return; }
            t.text.split(/\s*[,、]\s*(?:and\s+|&\s*)?|\s+(?:and|&)\s+/).forEach(function (p, i) {
                if (i) parts.push(p); else parts[parts.length - 1] += p;
            });
        });
        return parts.map(plain).filter(Boolean);
    }

    const dashes = function (s: string) {
        return s.replace(/(\d{4})\.(\d{1,2}|n\.d\.|\?\?)(?:\.(\d{1,2}|n\.d\.|\?\?))?/gi, function (_all, y, m, d) {
            const two = function (n: string) { return /^\d$/.test(n) ? '0' + n : n; };
            return y + '-' + two(m) + (d ? '-' + two(d) : '');
        });
    };

    /** The title ends at the last quote that something other than a word follows. */
    function splitTitle(rest: string): [string, string] | null {
        const ends: number[] = [];
        // Quotes inside a later (…) or {{…}} belong to that
        let at = 0;
        tokens(rest).forEach(function (t) {
            if (t.kind === 'text') {
                for (let i = 0; i < t.text.length; i++) if (t.text[i] === '"' || t.text[i] === '”') ends.push(at + i);
            }
            at += t.text.length;
        });
        for (let i = 0; i < ends.length; i++) {
            const after = rest.slice(ends[i] + 1);
            if (/^(?:'{2,5})?\s*(?:$|[({[<'-]|feat\b|with\b|ft\b)/i.test(after)) return [rest.slice(0, ends[i]), after.replace(/^'{2,5}(?=\s|$)/, '')];
        }
        return ends.length ? [rest.slice(0, ends[0]), rest.slice(ends[0] + 1)] : null;
    }

    function isSongLine(line: string): boolean {
        if (line.indexOf('\t') !== -1) return false;
        const m = LINE.exec(line);
        const parts = m && splitTitle(m[1]);
        // A quoted word in a sentence is no song: a video, a date or a template has to follow
        return !!parts && (/\{\{\s*(?:yt|nnd|bb|bilibili|nicovideo|youtube|feat|featuring|orikyoku)\s*[|}]/i.test(line) || DATE.test(parts[1]));
    }

    function read(line: string): any {
        const parts = splitTitle((LINE.exec(line) as RegExpExecArray)[1]) as [string, string];
        const e = root.SonglistSchema.blankEntry();
        const dates: string[] = [];
        const video = function (field: string, id: string, whole: string) {
            const clean = id.replace(/^\s*(?:watch\/)?/, '').trim();
            if (!clean) return;
            if (e[field]) e.notes.push(whole); else e[field] = clean;
        };
        const gone = function (list: string, status: string, sites: string) {
            const known = sites.toLowerCase().split(/[\s,]+/).filter(function (x) { return root.SonglistSchema.SITE_ENUM.indexOf(x) !== -1; });
            if (known.length) e[list] = (e[list] || []).concat(known); else e.status = status;
        };

        // "[https://youtu.be/ID?t=314 Title]": a song inside a stream
        const linked = /^\[(https?:\/\/\S+)\s+([\s\S]+)\]$/.exec(parts[0].trim());
        const id = linked && root.SonglistPaste.extractId(linked[1]);
        if (linked && id) {
            e[id.field] = id.id;
            const start = /[?&#](?:t|start)=(\d+)s?(?:&|$)/.exec(linked[1]);
            if (id.field === 'youtube_id' && start) e.youtube_timestamp = Number(start[1]);
        }
        e.title = plain(linked && id ? linked[2] : parts[0]).replace(/^'{2,5}([\s\S]*?)'{2,5}$/, '$1');

        let who = '';       // the list after a written-out "feat." or "with"
        let words = '';     // running text, up to the next bracket or template
        const endWords = function () {
            const names = who && people(words);
            if (names) e.featured_artists = e.featured_artists.concat(names);
            else {
                const rest = words.replace(/'{2,5}/g, '').replace(/<\/?(?:small|big|b|i)>/gi, '').replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
                // -English ver.-, or any other -text-
                const left = rest.replace(/(?:^|\s)[-–~]\s?(\S[\s\S]*?)[-–~](?=\s|$)/g, function (_all, v) {
                    const ver = /^([\s\S]*?)\s*ver(?:sion|\.)?$/i.exec(v.trim());
                    if (ver && ver[1] && !e.version) e.version = ver[1];
                    else e.title_note = (e.title_note ? e.title_note + ' ' : '') + '-' + v.trim() + '-';
                    return '';
                }).replace(/^[\s,;&.]+$/, '').trim();
                if (left) e.notes.push(left);
            }
            who = '';
            words = '';
        };

        const list = tokens(parts[1]);
        list.forEach(function (t, i) {
            if (t.kind === 'text') {
                const m = /^([\s\S]*?)(?:^|\s)(?:feat|ft|with)(?:\.|\b)\s*([\s\S]*)$/i.exec(t.text);
                if (m && !who) { words += m[1]; endWords(); who = 'yes'; words = m[2]; } else words += t.text;
                return;
            }
            // Part of a list of names, or of -[[X]] Remix-
            if (t.kind === 'link' || (t.kind === 'template' && (who ? NAME.test(t.text)
                : /(?:^|\s)[-–~]\s?[^-–~]*$/.test(words)))) {
                words += t.text;
                return;
            }
            if (t.kind === 'bracket') {
                const inside = t.text.slice(1, -1).trim();
                const bare = inside.replace(/'{2,5}/g, '').trim();
                if (!who && !DATE.test(t.text) && /(?:^|\s)[-–~]\s?\S[^-–~]*$/.test(words)) { words += t.text; return; }
                endWords();
                if (!bare) return;
                const segments = bare.split(/\s*[;,]\s*/);
                if (bare.indexOf('{{') === -1 && bare.indexOf('[') === -1 && segments.every(function (x) { return DATE.test(x) || /^\d{4}$/.test(x); })) {
                    dates.push(dashes(segments.join(', ')));
                } else if (/^\d{4}\.\d{1,2}\.\d{1,2}\s/.test(bare)) {
                    // "2026.11.01 Singing Stream {{yt|…}}"
                    const d = (/^\S+/.exec(bare) as RegExpExecArray)[0];
                    dates.push(dashes(d));
                    e.notes.push(bare.slice(d.length).trim());
                } else if (/^original(?: song)?$/i.test(bare)) e.is_original = true;
                else if (/^self[- ]?cover$/i.test(bare)) e.is_self_cover = true;
                else if (/^original(?: song)?\s*\/\s*self[- ]?cover$/i.test(bare)) { e.is_original = true; e.is_self_cover = true; }
                else if (/^deleted$/i.test(bare)) e.status = 'deleted';
                else if (/^privated?$/i.test(bare)) e.status = 'private';
                else if (/^community only$/i.test(bare)) e.status = 'community_only';
                else if (/^unlisted$/i.test(bare)) e.status = 'unlisted';
                else if (/^defunct(?: link)?$/i.test(bare)) e.status = 'defunct';
                else if (!e.title_translation && !dates.length && inside.indexOf("'''") === -1 && !NOT_TRANSLATION.test(bare)) e.title_translation = bare;
                else e.notes.push(bare);
                return;
            }

            const x = template(t.text);
            const first = x.args[0] || '';
            // '''{{Deleted media}}''' and the like: the quotes are only looks
            if (i > 0) endWords();
            if (x.name === 'yt' || x.name === 'youtube') video('youtube_id', first, t.text);
            else if (x.name === 'nnd' || x.name === 'nicovideo') video('niconico_id', first, t.text);
            else if (x.name === 'bb' || x.name === 'bilibili') video('bilibili_id', first, t.text);
            else if (x.name === 'feat' || x.name === 'featuring') {
                const name = plain(first);
                if (name) e.featured_artists.push(name);
            } else if (x.name === 'orikyoku') {
                e.is_original = true;
                if (x.named.with) e.orikyoku_with = e.orikyoku_with.concat(people(x.named.with));
            } else if (x.name === 'self cover') e.is_self_cover = true;
            else if (x.name === 'deleted media') gone('deleted_sites', 'deleted', x.named.site || first);
            else if (x.name === 'privated media') gone('privated_sites', 'private', x.named.site || first);
            else e.notes.push(t.text);
        });
        endWords();

        // "Deleted on Niconico" without a Niconico link: there is no video to mark
        [['deleted_sites', 'Deleted media'], ['privated_sites', 'Privated media']].forEach(function (x) {
            const FIELD: Record<string, string> = { yt: 'youtube_id', nnd: 'niconico_id', bb: 'bilibili_id' };
            const alone = (e[x[0]] || []).filter(function (site: string) { return !e[FIELD[site]]; });
            if (!alone.length) return;
            e[x[0]] = e[x[0]].filter(function (site: string) { return alone.indexOf(site) === -1; });
            if (!e[x[0]].length) delete e[x[0]];
            e.notes.push('{{' + x[1] + '|site=' + alone.join(',') + '}}');
        });

        e.upload_date = dates.join(', ');
        if (e.is_original) e.song_type = 'original';
        return e;
    }

    root.SonglistWikitext = { isSongLine: isSongLine, read: read };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
