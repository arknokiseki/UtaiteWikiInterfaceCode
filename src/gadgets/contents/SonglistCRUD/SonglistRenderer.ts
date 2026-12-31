// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * gadget-SonglistRenderer.js
 * Client-side renderer for Songlist JSON data.
 */
(function (mw, _$) {
    'use strict';

    // Video-ID templates → rendered as icon links inside notes/text fields
    const VIDEO_TEMPLATES = {
        'YT':  {
            url: (id: any) => `https://youtu.be/${id}`,
            icon: '<i class="fa-brands fa-youtube" style="color:#d20438"></i>'
        },
        'NND': {
            url: (id: any) => `https://www.nicovideo.jp/watch/${id}`,
            icon: '<i class="uw-icon uw-nicovideo"></i>'
        },
        'BB':  {
            url: (id: any) => `https://www.bilibili.com/video/${id}/`,
            icon: '<i class="fa-brands fa-bilibili" style="color:#74C0FC"></i>'
        },
    };

    // Interwiki registry matching your templates
    const INTERWIKI_TEMPLATES: Record<string, { server: string, wiki: string }> = {
        'VLW': { server: 'miraheze', wiki: 'vocaloidlyrics' },
        'VW': { server: 'fandom', wiki: 'vocaloid' },
        'VYW': { server: 'fandom', wiki: 'virtualyoutuber' },
        'VTW': { server: 'fandom', wiki: 'virtualyoutuber' },
        'JPOP': { server: 'fandom', wiki: 'jpop' },
        'KPOP': { server: 'fandom', wiki: 'kpop' },
        'ULW': { server: 'fandom', wiki: 'utaulyrics' },
        'SVW': { server: 'fandom', wiki: 'synthv' },
        'PSW': { server: 'miraheze', wiki: 'projectsekai' },
        'OW': { server: 'fandom', wiki: 'odorite' },
        'CW': { server: 'fandom', wiki: 'cevio' },
        'DVW': { server: 'fandom', wiki: 'deepvocal' }
    };
    // Other names of the same templates (redirects on the wiki, or their targets).
    const SAME_AS: Record<string, string[]> = {
        'VLW': ['VOCALOIDLYRICS'],
        'VW': ['VOCALOID'],
        'VTW': ['VTUBERW', 'VIRTUALYOUTUBER'],
        'SVW': ['SYNTHV'],
        'PSW': ['PROSEKAWIKI', 'SEKAI'],
        'OW': ['ODOW', 'ODORITE'],
        'CW': ['CEVIO'],
        'DVW': ['DEEPVOCAL']
    };
    Object.keys(SAME_AS).forEach(function (name) {
        SAME_AS[name].forEach(function (other) { INTERWIKI_TEMPLATES[other] = INTERWIKI_TEMPLATES[name]; });
    });

    function wikiPath(page: string) {
        return page.trim().replace(/ /g, '_').replace(/\?/g, '%3F');
    }

    function link(url: string, text: string) {
        return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`;
    }

    function ruby(a1: any, a2: any) {
        return `<ruby>${escapeHtml(a1)}<rt>${escapeHtml(a2)}</rt></ruby>`;
    }

    function wikipedia(prefix: string) {
        return function (a1: any, a2: any) {
            return link('https://en.wikipedia.org/wiki/' + prefix + wikiPath(a1), a2 || a1);
        };
    }

    // Note templates: JS replicas of the server-side {{Twitter}}, {{TH}}, {{UT}}
    // and {{YTB}} templates, so notes render in the client-side desktop table
    // the same way the real parser renders them on mobile. Each receives
    // (arg1, arg2) captured from {{Name|arg1|arg2}}.
    const NOTE_TEMPLATES = {
        // {{Wp|page|display}}; the page may start with a language, as in jp:
        'WP': wikipedia(''),
        'WP JA': wikipedia('ja:'),
        'WP:JA': wikipedia('ja:'),
        // {{VDB|artist id|name}} → VocaDB. The template adds Ar/ itself; some entries have it too
        'VDB': function (a1: any, a2: any) {
            return link('https://vocadb.net/Ar/' + wikiPath(a1).replace(/^Ar\//i, ''), a2 || a1);
        },
        // {{Ruby/rt|text|small text above it}}
        'RUBY/RT': ruby,
        'RUBY': ruby,
        // {{YtC|@handle or channel id|tooltip}} → YouTube icon. Pasted handles can carry
        // invisible direction marks, and text after the handle belongs to the label.
        'YTC': function (a1: any, a2: any) {
            const m = /^([^\s（(]*)\s*(.*)$/.exec(a1.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim())!;
            const url = 'https://www.youtube.com/' + (m[1].indexOf('@') === -1 ? 'channel/' : '') + m[1];
            return '<abbr title="' + escapeHtml(a2) + '"><a href="' + escapeHtml(url) +
                '" class="external" target="_blank" rel="noopener noreferrer">' + escapeHtml(m[2] && m[2] + ' ') +
                '<i class="fa-brands fa-youtube yt-link" style="color:#d20438"></i></a></abbr>';
        },
        // {{NNDict|entry|display}} → the entry in our Nico Nico Dictionary page
        'NNDICT': function (a1: any, a2: any) {
            return link(mw.util.getUrl('Nico Nico Dictionary#' + a1), a2 || a1.charAt(0).toLowerCase() + a1.slice(1));
        },
        // {{CD|album|display}} → the album in our list of collaboration albums
        'CD': function (a1: any, a2: any) {
            return link(mw.util.getUrl('List of Collaboration Albums#' + a1), a2 || a1);
        },
        // {{AC|season|year}} → (From the [[…Collabo/year#season year|year season Anikora]]) -Band ver.-
        'AC': function (a1: any, a2: any) {
            const year = a2 || '';
            return '(From the ' + link(mw.util.getUrl('Shinsaku Anime no Kyoku wo Matomete Collabo/' + year + '#' + a1 + ' ' + year),
                year + ' ' + a1 + ' Anikora') + ') -Band ver.-';
        },
        // {{Twitter|handle|tooltip}} → twitter icon linking to x.com/handle
        'TWITTER': function (a1: any, a2: any) {
            const handle = (a1 || '').trim();
            const link = '<a href="https://x.com/' + encodeURIComponent(handle) +
                '" class="external" target="_blank" rel="noopener noreferrer">' +
                '<span class="icon-link"><i class="fa-brands fa-twitter"></i></span></a>';
            return a2
                ? '<span><abbr title="' + escapeHtml(a2) + '">' + link + '</abbr></span>'
                : '<span>' + link + '</span>';
        },
        // {{TH|page|display}} → external link to en.touhouwiki.net
        'TH': function (a1: any, a2: any) {
            const page = (a1 || '').trim().replace(/ /g, '_');
            const disp = a2 || a1 || '';
            return '<a href="http://en.touhouwiki.net/wiki/' + encodeURI(page) +
                '" class="external" target="_blank" rel="noopener noreferrer">' +
                escapeHtml(disp) + '</a>';
        },
        // {{UT|name|part}} → (Part of the [[Utattemita Tours/part|name]])
        'UT': function (a1: any, a2: any) {
            const page = 'Utattemita Tours' + (a2 ? '/' + a2 : '');
            return '(Part of the <a href="' + escapeHtml(mw.util.getUrl(page)) +
                '">' + escapeHtml(a1 || '') + '</a>)';
        },
        // {{YTB|page}} → (Entry of the [[page]])
        'YTB': function (a1: any) {
            return '(Entry of the <a href="' + escapeHtml(mw.util.getUrl(a1 || '')) +
                '">' + escapeHtml(a1 || '') + '</a>)';
        }
    };

    // Icons for other streaming services.
    // fa: FontAwesome brand class + optional color
    // svg: a drawing in more than one color
    // uw: UW icon set slug (renders as uw-icon uw-<slug>); must be listed on Special:CustomIcon,
    // or it shows as a plain square
    // If a service is not listed, falls back to a generic link icon.
    // Object.create(null): service_name comes from page-editable JSON, so a
    // plain object literal would let "constructor" / "__proto__" resolve to
    // inherited members and emit class="uw-undefined" (or, for
    // DISABLED_SERVICES, call an unintended function on user data).
    // TmBox's logo. SVG by Ark. TmBox had two: black with yellow rings for light pages, white with
    // blue ones for dark pages. This is both: the box takes the text's color, and light-dark()
    // goes by the theme's color-scheme. A browser that doesn't know it shows yellow.
    // In the page itself, because an icon from Special:CustomIcon can only have one color.
    const TMBOX_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56" aria-hidden="true" style="width:1.4em;height:1.4em;vertical-align:-0.35em">'
        + '<path fill="currentColor" d="M 20.8 3.9 C 23.5 2.9 26.1 1.4 29.0 1.8 C 31.5 2.2 33.7 3.4 36.0 4.3 C 32.8 7.2 28.7 9.1 25.6 12.1 C 29.8 11.8 33.8 10.4 37.9 9.8 C 41.5 9.3 45.3 7.2 48.8 8.9 C 50.7 9.8 53.2 9.9 54.3 11.9 C 46.1 15.1 37.9 18.4 29.7 21.6 C 27.2 22.7 24.9 20.9 22.7 19.9 C 27.9 17.1 33.6 15.5 39.0 13.2 C 31.9 14.6 24.9 16.5 17.9 18.1 C 16.1 17.6 14.5 16.7 12.8 15.9 C 16.2 12.6 20.7 10.4 24.1 7.0 C 18.7 8.8 13.4 11.1 8.0 12.8 C 5.9 13.7 3.8 12.5 2.0 11.6 C 2.0 11.4 2.2 10.8 2.2 10.5 C 8.4 8.1 14.7 6.1 20.8 3.9 Z M 1.1 13.9 C 9.3 16.3 17.0 20.0 24.9 23.0 C 27.8 23.8 27.1 27.2 27.3 29.5 C 23.7 28.4 20.3 26.7 16.7 25.4 C 16.7 33.9 16.5 42.5 16.8 51.0 C 14.9 50.0 13.1 49.0 11.2 48.0 C 11.1 39.7 11.3 31.4 11.1 23.2 C 7.8 22.0 4.5 20.6 1.2 19.5 C 1.2 17.7 1.1 15.8 1.1 13.9 Z"/>'
        + '<path fill="currentColor" d="M 33.9 21.9 C 41.0 19.4 47.6 15.6 55.0 14.2 C 54.9 24.1 55.0 34.1 55.0 44.0 C 46.5 47.9 37.8 51.4 29.0 54.5 C 28.9 44.9 28.9 35.4 29.0 25.9 C 28.7 23.1 32.1 22.9 33.9 21.9 Z"/>'
        + '<path fill="#c9a100" style="fill:light-dark(#c9a100,#1944ff)" d="M 39.6 28.5 C 38.8 25.3 40.4 19.8 44.7 21.4 C 48.1 24.1 43.6 30.6 39.6 28.5 M 41.3 26.7 C 43.2 26.5 44.2 24.8 43.6 23.1 C 41.9 23.6 41.4 25.1 41.3 26.7 Z M 43.0 29.9 C 45.1 29.6 48.0 29.6 48.9 31.9 C 51.3 36.2 49.0 41.6 45.8 44.8 C 43.3 47.4 38.1 48.4 36.0 44.9 C 34.1 39.1 37.1 32.0 43.0 29.9 M 42.2 32.3 C 39.5 33.4 38.1 36.3 37.2 38.9 C 36.3 41.4 37.6 45.6 40.9 45.1 C 46.2 44.6 49.3 38.0 47.5 33.3 C 46.3 31.7 43.9 31.5 42.2 32.3 Z M 41.3 37.2 L 42.0 36.5 C 45.3 34.6 44.9 40.0 42.6 40.7 C 40.5 41.4 40.3 38.3 41.3 37.2 Z"/></svg>';

    const SERVICE_ICONS = Object.assign(Object.create(null), {
        soundcloud:  { fa: 'fa-soundcloud',  color: '#ff7700' },
        spotify:     { fa: 'fa-spotify',     color: '#1DB954' },
        tiktok:      { fa: 'fa-tiktok',      color: null },
        bandcamp:    { fa: 'fa-bandcamp',     color: '#1da0c3' },
        applemusic:  { fa: 'fa-apple',        color: '#FC3C44' },
        amazonmusic: { fa: 'fa-amazon',       color: '#00A8E1' },
        koebu:       { uw: 'koebu' },
        tmbox:       { svg: TMBOX_LOGO },
        twitcast:    { uw: 'twitcasting' },
    });

    // Services whose links are dead: render the icon with no link, and show
    // the video/playlist id on hover instead. Mirrors the {{External}} template
    // with |disabled=true. Value = function extracting the id from video_link.
    function idIn(re: RegExp) {
        return function (link: any) {
            const m = re.exec(link || '');
            return m ? m[1] : (link || '');
        };
    }
    const DISABLED_SERVICES = Object.assign(Object.create(null), {
        koebu: idIn(/koebu\.com\/koe\/([^/?#]+)/i),
        tmbox: idIn(/tmbox\.net\/pl\/([^/?#]+)/i),
    });

    // Scheme allowlist for anything that becomes an href. escapeHtml() stops a
    // value breaking OUT of the attribute, but does nothing about the scheme --
    // "javascript:alert(1)" survives it intact and is clickable. video_link is
    // free-form, page-editable JSON, so it must be checked here.
    const SAFE_URL = /^https?:\/\//i;

    function renderOtherService(svc: any) {
        svc = svc || {};
        const rawLink = svc.video_link || '';
        const name = String(svc.service_name || '').toLowerCase();
        const info = SERVICE_ICONS[name];

        let iconHtml;
        if (!info) {
            iconHtml = '<i class="fa-solid fa-arrow-up-right-from-square"></i>';
        } else if (info.fa) {
            const style = info.color ? ` style="color:${info.color}"` : '';
            iconHtml = `<i class="fa-brands ${info.fa}"${style}></i>`;
        } else if (info.svg) {
            iconHtml = info.svg;
        } else {
            iconHtml = `<i class="uw-icon uw-${info.uw}"></i>`;
        }

        // Defunct service (koebu, TmBox): keep the icon, drop the dead link,
        // show the name and the id on hover.
        if (DISABLED_SERVICES[name]) {
            const id = DISABLED_SERVICES[name](rawLink);
            return `<abbr class="no-external" title="${escapeHtml([svc.service_name, id].filter(Boolean).join(': '))}">${iconHtml}</abbr>`;
        }

        // Not an http(s) url: render the icon unlinked with the value on hover.
        // Covers javascript:/data: and anything else that is no address.
        if (!SAFE_URL.test(rawLink)) {
            return `<abbr class="no-external" title="${escapeHtml(rawLink)}">${iconHtml}</abbr>`;
        }

        return `<abbr class="no-external" title="${escapeHtml(svc.service_name || 'link')}"><a href="${escapeHtml(rawLink)}" target="_blank" rel="noopener noreferrer">${iconHtml}</a></abbr>`;
    }

    function escapeHtml(str: any) {
        return (String(str || '').replace as any)(/[&<>"']/g, function (m: any) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[m];
        });
    }

    /*
     * Bold/italic has to be resolved BEFORE the segment walk below, because a
     * span routinely straddles a match boundary -- ''{{Wp|Bocchi the Rock!}}''
     * is 17 of the 43 marked-up notes in the corpus. But the walk runs
     * escapeHtml() over every plain slice, so the <b>/<i> this step used to
     * insert came back out as literal text: desktop showed the tags while the
     * server-side Lua path rendered them properly (F6).
     *
     * Park the tags on private-use sentinels instead. escapeHtml() does not
     * touch U+E000..U+E003, so they survive the walk intact and promoteMarks()
     * turns them into real tags once escaping is done -- which also means a
     * span that opens before a template and closes after it still works, since
     * each half lands in its own plain slice.
     */
    const MARK_B0 = '\uE000', MARK_B1 = '\uE001';
    const MARK_I0 = '\uE002', MARK_I1 = '\uE003';
    const SENTINELS = /[\uE000-\uE003]/g;

    // Turn the sentinels left in the finished HTML into tags. A mark whose partner
    // sat inside a link label is gone by now, so an end without a start is dropped
    // and a start without an end is closed at the end of the text.
    function promoteMarks(html: string) {
        const open: string[] = [];
        const out = html.replace(SENTINELS, function (mark) {
            const tag = mark === MARK_B0 || mark === MARK_B1 ? 'b' : 'i';
            if (mark === MARK_B0 || mark === MARK_I0) {
                open.push(tag);
                return '<' + tag + '>';
            }
            const at = open.lastIndexOf(tag);
            if (at === -1) return '';
            open.splice(at, 1);
            return '</' + tag + '>';
        });
        return out + open.reverse().map(function (tag) { return '</' + tag + '>'; }).join('');
    }

    // Single-pass segment walk replacing templates, piped links, plain links, and external links
    function parseWikiMarkup(text: any) {
        if (!text) return '';
        // Strip HTML comments, drop any sentinel the source smuggled in (else a
        // note could emit its own <b>), then park the wikitext markup.
        text = text
            .replace(/<!--[\s\S]*?-->/g, '')
            .replace(SENTINELS, '')
            .replace(/'{5}(.+?)'{5}/g, MARK_B0 + MARK_I0 + '$1' + MARK_I1 + MARK_B1)
            .replace(/'{3}(.+?)'{3}/g, MARK_B0 + '$1' + MARK_B1)
            .replace(/'{2}(.+?)'{2}/g, MARK_I0 + '$1' + MARK_I1);
        const regex = /\{\{([^|{}\n]+)\|([^|{}\n]+)(?:\|([^|{}\n]*))?\}\}|\[\[([^\]|]+)\|([^\]]+)\]\]|\[\[([^\]|]+)\]\]|\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g;

        let result = '';
        let lastIndex = 0;
        let match;

        while ((match = regex.exec(text)) !== null) {
            result += escapeHtml(text.slice(lastIndex, match.index));
            lastIndex = regex.lastIndex;
            // A mark inside a link target or label would push a tag into an href.
            match = match.map(function (part) { return part && part.replace(SENTINELS, ''); });

            if (match[1]) {
                const tpl = match[1].trim().replace(/_/g, ' ').toUpperCase();
                const arg1 = match[2];
                const arg2 = match[3];
                const vid = (VIDEO_TEMPLATES as any)[tpl];
                const iw = (INTERWIKI_TEMPLATES as any)[tpl];
                if (vid) {
                    const id = arg1.trim();
                    const url = escapeHtml(vid.url(id));
                    const label = escapeHtml(arg2 || id);
                    result += `<abbr class="no-external" title="${label}"><a href="${url}" target="_blank" rel="noopener noreferrer">${vid.icon}</a></abbr>`;
                } else if (iw) {
                    const slug = wikiPath(arg1);
                    const display = arg2 || arg1.replace(/-P /g, 'P ');
                    const url = iw.server === 'miraheze' ? `https://${iw.wiki}.miraheze.org/wiki/${slug}` : `https://${iw.wiki}.fandom.com/wiki/${slug}`;
                    const tooltip = `${display} on ${iw.server === 'miraheze' ? "Miraheze's" : "Fandom's"} ${iw.wiki} Wiki`;
                    result += `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><abbr title="${escapeHtml(tooltip)}">${escapeHtml(display)}</abbr></a>`;
                } else if ((NOTE_TEMPLATES as any)[tpl]) {
                    result += (NOTE_TEMPLATES as any)[tpl](arg1, arg2);
                } else {
                    result += escapeHtml(match[0]);
                }
            } else if (match[4]) {
                result += `<a href="${escapeHtml(mw.util.getUrl(match[4]))}" target="_blank" rel="noopener noreferrer">${escapeHtml(match[5])}</a>`;
            } else if (match[6]) {
                result += `<a href="${escapeHtml(mw.util.getUrl(match[6]))}" target="_blank" rel="noopener noreferrer">${escapeHtml(match[6])}</a>`;
            } else if (match[7]) {
                result += `<a href="${escapeHtml(match[7])}" class="external" target="_blank" rel="noopener noreferrer">${escapeHtml(match[8])}</a>`;
            }
        }
        result += escapeHtml(text.slice(lastIndex));
        return promoteMarks(result);
    }

    // An artist as List view shows it: the same cleaning, then the same links.
    function artistMarkup(artist: any) {
        return parseWikiMarkup((window as any).SonglistSchema.sanitiseArtist(artist));
    }

    // ── Deleted / Privated badges ────────────────────────────────────────
    // Must stay byte-identical to Template:Deleted media and
    // Template:Privated media. This path has no wikitext parser, so it cannot
    // call them -- it inlines the same markup, exactly as ✨Original and
    // 🔁Self-cover do. tests/renderer.test.js compares the two.
    //
    // The templates test each site independently, so they emit yt before nnd
    // before bb whatever order |site= listed them in. Iterate SITE_ORDER, not
    // the row's array, or a row saved as ["nnd","yt"] renders reversed here
    // and in template order on mobile.
    const SITE_ORDER = ['yt', 'nnd', 'bb'];

    const NND_ICON = '<span class="niconico-icon nnd-link" style="width: 19px; height: 17px;"></span>';
    const BB_ICON = '<i class="fa-brands fa-bilibili" style="color: #74C0FC;"></i>';

    // The two templates differ only on YouTube: Deleted's icon carries fa-lg
    // and Privated's does not. That asymmetry is live on the wiki, so it is
    // copied rather than corrected -- normalising it would resize a badge
    // that renders fine today.
    const MEDIA_BADGES = {
        deleted: {
            cls: 'deleted-media-badge',
            word: 'Deleted',
            icons: { yt: '<i class="fa-brands fa-youtube fa-lg"></i>', nnd: NND_ICON, bb: BB_ICON }
        },
        privated: {
            cls: 'privated-media-badge',
            word: 'Privated',
            icons: { yt: '<i class="fa-brands fa-youtube"></i>', nnd: NND_ICON, bb: BB_ICON }
        }
    };

    /**
     * Render the Deleted or Privated badge for a row.
     *
     * @param {string} kind    'deleted' or 'privated'
     * @param {?string[]} sites affected site keys, in any order. Unknown keys
     *                          are ignored, matching {{#pos:}} finding nothing;
     *                          a missing or empty array gives a bare badge with
     *                          no icon, matching a plain {{Deleted media}}.
     * @returns {string} HTML
     */
    function renderMediaBadge(kind: any, sites: any) {
        const badge = (MEDIA_BADGES as any)[kind];
        const affected = sites || [];
        const icons = SITE_ORDER
            .filter(key => affected.indexOf(key) !== -1)
            .map(key => badge.icons[key])
            .join('');
        return `<span class="${badge.cls} select-none">${icons}&nbsp;${badge.word}</span>`;
    }

    // ── Page owner ───────────────────────────────────────────────────────
    // Mirrors isOwnerArtist() in Module:SonglistFromJson, so the list and
    // the table hide the same names.
    function normName(s: any) {
        return String(s || '').replace(/_/g, ' ').trim().toLowerCase();
    }

    function ownerOf(jsonPage: any) {
        return String(jsonPage || '').split('/')[0] || '';
    }

    function isOwnerArtist(artist: any, owner: any) {
        const o = normName(owner);
        if (!o) return false;
        const s = String(artist || '').replace(/\{\{!\}\}/g, '|');
        const m = /^\s*\[\[([^\]|]+)\|?([^\]]*)\]\]\s*$/.exec(s);
        if (m) return normName(m[1]) === o || (m[2] !== '' && normName(m[2]) === o);
        return normName(s) === o;
    }

    /** The song's YouTube link, starting at its offset ("314s" or 314) when it has one. */
    function youtubeUrl(row: any) {
        const at = /^(\d+)s?$/.exec(String(row.youtube_timestamp || ''));
        const from = at ? Number(at[1]) : 0;
        return 'https://youtu.be/' + escapeHtml(row.youtube_id) + (from ? '?t=' + from : '');
    }

    // ── Cells ────────────────────────────────────────────────────────────
    // Links for the sites the song has. Missing sites are left out rather
    // than shown as grey icons.
    function renderLinks(row: any) {
        const parts = [];
        if (row.youtube_id) {
            const id = escapeHtml(row.youtube_id);
            parts.push(`<span class="video-link yt-link" data-yt-id="${id}" style="color:#d20438"><abbr class="no-external" title="&nbsp;${id}"><a href="${youtubeUrl(row)}" target="_blank" rel="noopener noreferrer" style="color: inherit;"><i class="fa-brands fa-youtube"></i></a></abbr></span>`);
        }
        if (row.niconico_id) {
            const id = escapeHtml(row.niconico_id);
            parts.push(`<abbr class="no-external" title="&nbsp;${id}"><span class="nnd-link" data-nnd-id="${id}"><a href="https://www.nicovideo.jp/watch/${id}" target="_blank" rel="noopener noreferrer" style="color: var(--primary-color);"><i class="uw-icon uw-nicovideo uw-lg"></i></a></span></abbr>`);
        }
        if (row.bilibili_id) {
            const id = escapeHtml(row.bilibili_id);
            parts.push(`<abbr class="no-external" title="&nbsp;${id}"><a href="https://www.bilibili.com/video/${id}/" target="_blank" rel="noopener noreferrer" style="color: #74C0FC;"><i class="fa-brands fa-bilibili"></i></a></abbr>`);
        }
        (row.other_services || []).forEach(function (svc: any) {
            parts.push(renderOtherService(svc));
        });
        return parts.join('');
    }

    function renderTitle(row: any) {
        let s = `<span class="slcrud-title-text">${parseWikiMarkup(row.title || '(untitled)')}</span>`;
        if (row.version) s += `&#160;<small>-${escapeHtml(row.version)} ver.-</small>`;
        const links = renderLinks(row);
        if (links) s += ` <span class="sl-links">${links}</span>`;
        if (row.title_translation) s += `<br/><small>(${escapeHtml(row.title_translation)})</small>`;
        if (row.title_note) s += `<br/><small>${escapeHtml(row.title_note)}</small>`;
        return s;
    }

    const STATUS_TEXT: Record<string, string> = {
        community_only: '(Community only)',
        unlisted: '(Unlisted)',
        defunct: '(Defunct link)',
    };

    // Featured chips (owner left out) on their own line, then the badges
    // and notes. Empty string when there is nothing to show.
    function renderDetails(row: any, owner: any) {
        const out = [];
        const feat = (row.featured_artists || []).filter(function (a: any) {
            return a && !isOwnerArtist(a, owner);
        });
        if (feat.length) {
            out.push('<div class="sl-feat">' + feat.map(function (a: any) {
                return `<span class="orikyoku-badge__featuring">${artistMarkup(a)}</span>`;
            }).join('') + '</div>');
        }

        const parts = [];
        if (row.is_original) {
            parts.push('<span class="orikyoku-badge">✨Original</span>');
            (row.orikyoku_with || []).forEach(function (w: any) {
                if (w) parts.push(`<span class="orikyoku-badge__with">${artistMarkup(w)}</span>`);
            });
        }
        // Must stay byte-identical to Template:Self cover (see renderMediaBadge).
        if (row.is_self_cover) parts.push('<span class="self-cover-badge select-none">🔁Self-cover</span>');
        (row.notes || []).forEach(function (n: any) {
            if (!n) return;
            const r = parseWikiMarkup(n);
            // {{UT}}/{{YTB}} etc. already emit their own (parentheses).
            parts.push(/^\(.*\)$/.test(r) ? r : `(${r})`);
        });
        if ((row.deleted_sites && row.deleted_sites.length > 0) || row.status === 'deleted') {
            parts.push(renderMediaBadge('deleted', row.deleted_sites));
        }
        if ((row.privated_sites && row.privated_sites.length > 0) || row.status === 'private') {
            parts.push(renderMediaBadge('privated', row.privated_sites));
        }
        if (Object.prototype.hasOwnProperty.call(STATUS_TEXT, row.status)) parts.push(`<b>${STATUS_TEXT[row.status]}</b>`);
        if (parts.length) out.push(parts.join('<br/>'));
        return out.join('');
    }

    // Blank for an unknown date; sorts by the shared key so unknown dates
    // go last, as in the list.
    function renderDate(row: any, type: any) {
        const key = (window as any).SonglistSchema.dateSortKey(row);
        if (type === 'sort' || type === 'type') return key;
        return key === '9999-12-31' ? '' : escapeHtml(row.upload_date);
    }

    // The six columns of the pre-views template. Pages whose HTML predates
    // the views markup still carry six <th>; giving them four columns would
    // make DataTables throw. Delete once every page has been re-parsed.
    function legacyColumns() {
        return [
                    {
                        data: null,
                        render: (_data: any, _type: any, _row: any, meta: any) => meta.row + 1
                    },
                    {
                        data: 'title',
                        render: function (data: any, _type: any, row: any) {
                            let s = `<span class="slcrud-title-text">${parseWikiMarkup(data || '(untitled)')}</span>`;
                            if (row.version) s += `&#160;<small>-${escapeHtml(row.version)} ver.-</small>`;
                            if (row.title_translation) s += `<br/><small>(${escapeHtml(row.title_translation)})</small>`;
                            if (row.title_note) s += `<br/><small>${escapeHtml(row.title_note)}</small>`;
                            return s;
                        }
                    },
                    {
                        data: null,
                        render: function (_data: any, _type: any, row: any) {
                            let parts = [];
                            if (row.youtube_id) {
                                const id = row.youtube_id;
                                parts.push(`<span class="video-link yt-link" data-yt-id="${escapeHtml(id)}" style="color:#d20438"><abbr class="no-external" title="&nbsp;${escapeHtml(id)}"><a href="${youtubeUrl(row)}" target="_blank" rel="noopener noreferrer" style="color: inherit;"><i class="fa-brands fa-youtube"></i></a></abbr></span>`);
                            } else {
                                parts.push(`<span class="video-link yt-link pointer-events-none dead-icon-link" style="color: #d0d0d0 !important; opacity: 0.7;"><i class="fa-brands fa-youtube"></i></span>`);
                            }

                            if (row.niconico_id) {
                                const id = row.niconico_id;
                                parts.push(`<abbr class="no-external" title="&nbsp;${escapeHtml(id)}"><span class="nnd-link" data-nnd-id="${escapeHtml(id)}"><a href="https://www.nicovideo.jp/watch/${escapeHtml(id)}" target="_blank" rel="noopener noreferrer" style="color: var(--primary-color);"><i class="uw-icon uw-nicovideo uw-lg"></i></a></span></abbr>`);
                            } else {
                                parts.push(`<i class="uw-icon uw-nicovideo uw-lg pointer-events-none" style="color: #d0d0d0 !important; opacity: 0.7;"></i>`);
                            }

                            if (row.bilibili_id) {
                                const id = row.bilibili_id;
                                parts.push(`<abbr class="no-external" title="&nbsp;${escapeHtml(id)}"><a href="https://www.bilibili.com/video/${escapeHtml(id)}/" target="_blank" rel="noopener noreferrer" style="color: #74C0FC;"><i class="fa-brands fa-bilibili"></i></a></abbr>`);
                            }
                            if (row.other_services && row.other_services.length) {
                                row.other_services.forEach(function (svc: any) {
                                    parts.push(renderOtherService(svc));
                                });
                            }
                            return parts.join('');
                        }
                    },
                    {
                        data: 'featured_artists',
                        render: function (data: any) {
                            if (!data || data.length === 0) return '&ndash;';
                            return data.map((artist: any) => `<span class="orikyoku-badge__featuring">${artistMarkup(artist)}</span>`).join('');
                        }
                    },
                    {
                        data: null,
                        render: function (_data: any, _type: any, row: any) {
                            let parts = [];
                            if (row.is_original) {
                                parts.push('<span class="orikyoku-badge">✨Original</span>');
                                (row.orikyoku_with || []).forEach(function (w: any) {
                                    if (w) parts.push(`<span class="orikyoku-badge__with">${artistMarkup(w)}</span>`);
                                });
                            }
                            // Must stay byte-identical to Template:Self cover.
                            // This path has no parser, so it cannot call the
                            // template -- it inlines the same markup, exactly
                            // as ✨Original and the Deleted/Privated badges do.
                            // tests/renderer.test.js compares the two.
                            if (row.is_self_cover) parts.push('<span class="self-cover-badge select-none">🔁Self-cover</span>');

                            (row.notes || []).forEach((n: any) => {
                                if (!n) return;
                                const r = parseWikiMarkup(n);
                                // {{UT}}/{{YTB}} etc. already emit their own
                                // (parentheses); don't double-wrap those.
                                parts.push(/^\(.*\)$/.test(r) ? r : `(${r})`);
                            });

                            const isDeleted = (row.deleted_sites && row.deleted_sites.length > 0) || row.status === 'deleted';
                            if (isDeleted) parts.push(renderMediaBadge('deleted', row.deleted_sites));

                            const isPrivated = (row.privated_sites && row.privated_sites.length > 0) || row.status === 'private';
                            if (isPrivated) parts.push(renderMediaBadge('privated', row.privated_sites));

                            return parts.length > 0 ? parts.join('<br/>') : 'N/A';
                        }
                    },
                    {
                        data: 'upload_date',
                        render: function (data: any) {
                            const raw = data;
                            const isUnknown = !raw || raw === '' || raw === 'N/A' || raw === '-' || raw.toLowerCase() === 'unknown';
                            return isUnknown ? 'N/A' : escapeHtml(raw);
                        }
                    }
        ];
    }

    function viewColumns(owner: any) {
        return [
            {
                data: null,
                render: (_data: any, _type: any, _row: any, meta: any) => meta.row + 1
            },
            {
                data: 'title',
                render: (_data: any, _type: any, row: any) => renderTitle(row)
            },
            {
                data: null,
                orderable: false,
                render: (_data: any, _type: any, row: any) => renderDetails(row, owner)
            },
            {
                data: 'upload_date',
                className: 'sl-date',
                render: (_data: any, type: any, row: any) => renderDate(row, type)
            }
        ];
    }

    (window as any).SonglistRenderer = {
        parseWikiMarkup: parseWikiMarkup,
        artistMarkup: artistMarkup,
        renderMediaBadge: renderMediaBadge,
        renderOtherService: renderOtherService,
        isOwnerArtist: isOwnerArtist,
        ownerOf: ownerOf,
        renderLinks: renderLinks,
        renderTitle: renderTitle,
        renderDetails: renderDetails,
        renderDate: renderDate,
        getOptions: function ($table: any) {
            let jsonPage = $table.attr('data-json');
            if (!jsonPage) {
                const root = (mw.config.get('wgTitle') || '').split('/')[0];
                jsonPage = root + '/Songs/songs.json';
            }
            const ajax = {
                url: mw.util.getUrl(jsonPage, { action: 'raw', ctype: 'application/json' }),
                dataSrc: ''
            };

            if (!$table.closest('.songlist-views').length) {
                return { ajax: ajax, columns: legacyColumns() };
            }

            return {
                ajax: ajax,
                lengthMenu: [[25, 50, 100, -1], [25, 50, 100, 'All']],
                // The toolbar (SonglistToolbar) brings its own search box.
                layout: {
                    topStart: null,
                    topEnd: null,
                    bottomStart: ['info', 'pageLength'],
                    bottomEnd: 'paging'
                },
                language: {
                    info: '_START_–_END_ of _TOTAL_',
                    infoEmpty: 'No songs',
                    infoFiltered: '(filtered from _MAX_)',
                    lengthMenu: 'Show _MENU_',
                    // The button is wired up by SonglistToolbar, which holds the filters.
                    zeroRecords: 'No matching songs <button type="button" class="sltb-clear">Clear filters</button>',
                    emptyTable: 'No songs yet',
                    paginate: { first: 'First', last: 'Last', next: 'Next', previous: 'Previous' }
                },
                columns: viewColumns(ownerOf(jsonPage))
            };
        }
    };
})(mediaWiki, jQuery);

export {};
