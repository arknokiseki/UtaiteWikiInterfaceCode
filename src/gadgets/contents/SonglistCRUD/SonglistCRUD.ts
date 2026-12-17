// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistCRUD Gadget
 * Adds Add / Edit / Delete controls to SonglistTable datatables.
 * Reads and writes <Artist>/Songs/songs.json via the MediaWiki API.
 */
(function ($, mw) {
    'use strict';
    console.info("[SonglistCRUD] init")

    // ── Mobile / desktop view switch ──────────────────────────────────────────
    // Mirror the same check used by datatables-helper so the two gadgets agree.
    // Run immediately (before DT init) so the raw table never flashes on mobile.
    var isMobile = document.body.classList.contains('mw-mf') ||
        document.body.classList.contains('is-mobile-device');

    // Published so other gadgets can check the mobile state independently.
    (window as any).SLCRUD_IS_MOBILE = isMobile;

    if (isMobile) {
        // Hide the desktop DataTable wrapper, reveal the static mobile list.
        // Gadget-mobile-datatables-helper already skips .songlist-desktop tables.
        $('.songlist-desktop').hide();
        $('.songlist-mobile').show();
        return; // nothing else in this gadget is useful on mobile (read-only)
    }
    // Desktop: enforce mobile list hidden (belt-and-suspenders alongside CSS)
    $('.songlist-mobile').hide();

    // ══════════════════════════════════════════════════════════════════
    //  CONFIG
    // ══════════════════════════════════════════════════════════════════

    /** Minimum milliseconds between successive API writes (rate limiting). */
    const WRITE_MIN_INTERVAL_MS = 1200;

    /** Maximum retries on a rate-limited (HTTP 429 / maxlag) response. */
    const MAX_RETRIES = 4;



    // ══════════════════════════════════════════════════════════════════
    //  RATE-LIMITED WRITE QUEUE
    // ══════════════════════════════════════════════════════════════════

    let lastWriteAt = 0;
    let writeChain = Promise.resolve();

    /**
     * Queue a write operation so that writes are spaced at least
     * WRITE_MIN_INTERVAL_MS apart. Retries on maxlag / 429.
     */
    function scheduleWrite(fn: any) {
        writeChain = writeChain.then(() => {
            const gap = WRITE_MIN_INTERVAL_MS - (Date.now() - lastWriteAt);
            return new Promise(res => setTimeout(res, Math.max(0, gap)))
                .then(() => retryWrite(fn, 0))
                .then(() => { lastWriteAt = Date.now(); });
        });
        return writeChain;
    }

    function retryWrite(fn: any, attempt: any) {
        return fn().catch((err: any) => {
            const code = err && err.code;
            if (attempt < MAX_RETRIES && (code === 'maxlag' || code === 'ratelimited')) {
                const delay = Math.pow(2, attempt) * 1000;
                return new Promise(res => setTimeout(res, delay))
                    .then(() => retryWrite(fn, attempt + 1));
            }
            return Promise.reject(err);
        });
    }

    // ══════════════════════════════════════════════════════════════════
    //  MEDIAWIKI API HELPERS
    // ══════════════════════════════════════════════════════════════════

    /**
     * Read a songs.json page.
     *
     * Returns the revision metadata alongside the content so callers can pass a
     * conflict guard to writeJson. Without it, two people editing the same page
     * silently overwrite each other -- and a whole-file spreadsheet commit turns
     * that from "lost one row" into "reverted everything they did".
     *
     * @returns {Promise<{songs: Array, revid: ?number, timestamp: ?string,
     *                    curtimestamp: string}>}
     */
    function readJson(title: any) {
        return new mw.Api().get({
            action: 'query',
            titles: title,
            prop: 'revisions',
            rvprop: 'content|ids|timestamp',
            rvslots: 'main',
            curtimestamp: 1,
            formatversion: 2,
        }).then(function (r) {
            const page = r.query.pages[0];
            const curtimestamp = r.curtimestamp;
            if (page.missing) {
                return { songs: [], revid: null, timestamp: null, curtimestamp: curtimestamp };
            }
            const rev = page.revisions[0];
            return {
                songs: JSON.parse(rev.slots.main.content),
                revid: rev.revid,
                timestamp: rev.timestamp,
                curtimestamp: curtimestamp,
            };
        });
    }

    /**
     * @param {Object} [guard] - { basetimestamp, starttimestamp } from readJson.
     *   With it, MediaWiki rejects the edit with code 'editconflict' if the page
     *   moved underneath us. Omit only for a write that genuinely intends
     *   last-write-wins.
     */
    function writeJson(title: any, songs: any, summary: any, guard: any) {
        return scheduleWrite(function () {
            const params = {
                action: 'edit',
                title: title,
                text: JSON.stringify(songs, null, 2),
                summary: summary,
                contentmodel: 'json',
                bot: false,
            };
            if (guard && guard.basetimestamp) {
                (params as any).basetimestamp = guard.basetimestamp;
                (params as any).starttimestamp = guard.starttimestamp;
            }
            return new mw.Api().postWithToken('csrf', params);
        });
    }

    /**
     * Turn an mw.Api rejection into something an editor can act on.
     *
     * mw.Api rejects jQuery-style with (code, result), so `err` is normally the
     * bare code string ('editconflict', 'permissiondenied', ...) and the human
     * text lives in result.error.info. Both shapes are accepted here because
     * a thrown Error can also reach these handlers (e.g. JSON.parse failing).
     *
     * @param {string|Error} err     first rejection argument
     * @param {Object}       result  second rejection argument, if any
     * @param {string}       prefix  fallback lead-in, e.g. 'Save failed'
     * @returns {string}
     */
    function apiErrorMessage(err: any, result: any, prefix: any) {
        const code = (typeof err === 'string') ? err : ((err && err.code) || '');
        const info = (result && result.error && result.error.info) ||
                     (err && (err.info || err.message)) || '';

        switch (code) {
            case 'editconflict':
                return 'Someone else edited this song list while you were working. ' +
                       'Nothing was saved — reload the page and try again.';
            case 'permissiondenied':
            case 'protectedpage':
            case 'cascadeprotected':
                return 'You do not have permission to edit this page.';
            case 'abusefilter-disallowed':
            case 'abusefilter-warning':
            case 'spamblacklist':
                // Show the filter's own wording rather than paraphrasing a
                // moderation decision.
                return 'The wiki refused this edit: ' + (info || code);
            case 'readonly':
                return 'The wiki is in read-only mode right now. Try again shortly.';
            case 'http':
                return prefix + ': network error — check your connection and try again.';
            default:
                return prefix + ': ' + (info || code || String(err));
        }
    }

    // ══════════════════════════════════════════════════════════════════
    //  SONG ARRAY HELPERS
    // ══════════════════════════════════════════════════════════════════

    /**
     * Sort by the ONE key, which lives in SonglistSchema so that this gadget,
     * the sheet, Module:SonglistFromJson and finalize_output.py cannot drift
     * apart. Name kept for its call sites; it is no longer date-only.
     */
    function sortByDate(songs: any) {
        return songs.slice().sort(Schema().compareEntries);
    }

    /** Lazy handle on the schema module (same RL bundle, loaded before us). */
    function Schema() {
        if (!(window as any).SonglistSchema) {
            throw new Error('[SonglistCRUD] SonglistSchema is not loaded');
        }
        return (window as any).SonglistSchema;
    }

    /**
     * Enough of an entry to recognise it again after a re-read. The placement
     * select is built against one snapshot of the JSON and applied against a
     * fresher one, so it cannot refer to songs by array index.
     */
    function identity(song: any) {
        const SEP = String.fromCharCode(31);
        return [song.title, song.upload_date, song.youtube_id,
                song.niconico_id, song.bilibili_id]
            .map(function (v) { return v == null ? '' : String(v); })
            .join(SEP);
    }

    /**
     * Put `entry` immediately after the song identified by `afterKey` inside
     * their shared date group, and stamp a dense 1..n `order` over that group.
     * `afterKey === FIRST` means "first of the day".
     *
     * Returns false when the target song is gone -- somebody else edited the
     * page between opening the form and saving -- so the caller can say so
     * rather than silently placing the song somewhere arbitrary.
     */
    var PLACE_FIRST = '__first__';

    function applyPlacement(songs: any, entry: any, afterKey: any) {
        const S = Schema();
        const group = S.groupOf(songs, entry);
        const rest = group.filter(function (e: any) { return e !== entry; });

        let at = 0;
        if (afterKey !== PLACE_FIRST) {
            let idx = -1;
            for (let i = 0; i < rest.length; i++) {
                if (identity(rest[i]) === afterKey) { idx = i; break; }
            }
            if (idx === -1) { return false; }
            at = idx + 1;
        }
        rest.splice(at, 0, entry);
        S.applyGroupOrder(rest);
        return true;
    }

    /**
     * Give any song that lacks a sort_index one, continuing past the highest
     * existing value. Existing values are left alone.
     *
     * This used to reassign sort_index = array position on every write. That was
     * wrong: sort_index is the source line number in the pipeline
     * (run_pipeline.py:188), it feeds the dedupe key (run_pipeline.py:116) and
     * finalize_output.py takes min() of it while listing it in _NEVER_MERGE.
     * Nothing on the wiki reads it -- Module:SonglistFromJson never mentions it
     * and the client renderer numbers rows with meta.row + 1. Reassigning it
     * destroyed pipeline data and rewrote almost every row of the file on every
     * single-song edit (265 of 266 rows on Ado).
     *
     * Kept in sync with SonglistSchema.normalizeForWrite().
     */
    function reindex(songs: any) {
        let next = 0;
        songs.forEach(function (s: any) {
            const v = s.sort_index;
            if (typeof v === 'number' && isFinite(v) && v > next) { next = v; }
        });
        return songs.map(function (s: any) {
            const v = s.sort_index;
            if (typeof v === 'number' && isFinite(v)) { return s; }
            next += 1;
            return Object.assign({}, s, { sort_index: next });
        });
    }

    // ══════════════════════════════════════════════════════════════════
    //  WIKITEXT / TEXT HELPERS
    // ══════════════════════════════════════════════════════════════════

    // ══════════════════════════════════════════════════════════════════
    //  TOAST NOTIFICATIONS
    // ══════════════════════════════════════════════════════════════════

    function toast(msg: any, type: any, duration: any) {
        type = type || 'info';
        duration = duration || 3500;

        if (!$('#slcrud-toasts').length) {
            $('body').append('<div id="slcrud-toasts"></div>');
        }

        const $t = $('<div>')
            .addClass('slcrud-toast slcrud-toast--' + type)
            .text(msg);

        $('#slcrud-toasts').append($t);
        setTimeout(function () {
            $t.fadeOut(300, function () { $t.remove(); });
        }, duration);
    }

    // ══════════════════════════════════════════════════════════════════
    //  TITLE SUGGESTIONS
    //
    //  Song titles from Category:Famous Utattemita Songs, offered while you
    //  type. Fetched ONCE and filtered locally rather than queried per
    //  keystroke: the category is ~679 pages, which is one or two requests and
    //  perhaps 20 KB, after which every lookup is free and instant.
    //
    //  Nothing is fetched until somebody has actually typed MIN_QUERY
    //  characters into a title field, so a reader -- or an editor who never
    //  touches a title -- pays nothing at all. The result is kept in
    //  sessionStorage so moving between artist pages does not refetch it.
    // ══════════════════════════════════════════════════════════════════

    const TITLE_CATEGORY = 'Category:Famous Utattemita Songs';
    const TITLE_CACHE_KEY = 'slcrud-titles-v1';
    const TITLE_DATALIST_ID = 'slcrud-title-suggestions';
    const MIN_QUERY = 3;
    const MAX_SUGGESTIONS = 20;
    const SUGGEST_DEBOUNCE_MS = 180;

    let titlePool: any = null;          // string[] once loaded
    let titlePoolPromise: any = null;   // in flight, so N inputs share one request

    function loadTitlePool() {
        if (titlePool !== null) { return $.Deferred().resolve(titlePool).promise(); }
        if (titlePoolPromise) { return titlePoolPromise; }

        try {
            const cached = window.sessionStorage.getItem(TITLE_CACHE_KEY);
            if (cached) {
                titlePool = JSON.parse(cached);
                return $.Deferred().resolve(titlePool).promise();
            }
        } catch (e) {
            // Private mode, quota, storage disabled. Just fetch.
        }

        const out: any = [];
        const fetchPage = function (cont: any): any {
            const params = {
                action: 'query',
                list: 'categorymembers',
                cmtitle: TITLE_CATEGORY,
                cmnamespace: 0,
                cmlimit: 'max',
                cmprop: 'title',
                format: 'json',
                formatversion: 2,
            };
            if (cont) { (params as any).cmcontinue = cont; }
            return new mw.Api().get(params).then(function (res): any {
                ((res.query && res.query.categorymembers) || []).forEach(function (m: any) {
                    out.push(m.title);
                });
                if (res.continue && res.continue.cmcontinue) {
                    return fetchPage(res.continue.cmcontinue);
                }
                return out;
            });
        };

        titlePoolPromise = fetchPage(null).then(
            function (list: any) {
                titlePool = list;
                try {
                    window.sessionStorage.setItem(TITLE_CACHE_KEY, JSON.stringify(list));
                } catch (e) { /* not worth failing over */ }
                titlePoolPromise = null;
                return list;
            },
            function () {
                // Suggestions are a convenience. A failed lookup must never stop
                // anyone typing a title, and must not poison later attempts.
                titlePool = null;
                titlePoolPromise = null;
                return [];
            }
        );
        return titlePoolPromise;
    }

    /**
     * Titles matching `query`, prefix matches before interior ones.
     *
     * Substring rather than prefix-only because covers are routinely looked up
     * by a word from the middle of the title.
     */
    function matchTitles(query: any, pool: any) {
        const q = String(query || '').trim().toLowerCase();
        if (q.length < MIN_QUERY) { return []; }

        const starts: any = [];
        const contains: any = [];
        (pool || []).forEach(function (t: any) {
            const at = String(t).toLowerCase().indexOf(q);
            if (at === 0) { starts.push(t); }
            else if (at > 0) { contains.push(t); }
        });
        return starts.concat(contains).slice(0, MAX_SUGGESTIONS);
    }

    /** The one <datalist> every title input points at. */
    function titleDatalist() {
        let el = document.getElementById(TITLE_DATALIST_ID);
        if (!el) {
            el = document.createElement('datalist');
            el.id = TITLE_DATALIST_ID;
            document.body.appendChild(el);
        }
        return el;
    }

    function fillDatalist(titles: any) {
        const el = titleDatalist();
        el.textContent = '';
        titles.forEach(function (t: any) {
            const opt = document.createElement('option');
            opt.value = t;
            el.appendChild(opt);
        });
    }

    /**
     * Point one <input> at the shared datalist and keep it fed as you type.
     *
     * A native datalist rather than a custom popup: the browser renders and
     * positions it, it does not steal focus or swallow keys, and -- the part
     * that decides it -- it only SUGGESTS. Most song titles are not in the
     * category, so anything that constrained the field to the list would be
     * wrong. Safe to call twice on the same element.
     */
    function attachTitleSuggestions(input: any) {
        if (!input || input.getAttribute('data-slcrud-suggest')) { return; }
        input.setAttribute('data-slcrud-suggest', '1');
        input.setAttribute('list', TITLE_DATALIST_ID);
        input.setAttribute('autocomplete', 'off');

        let timer: any = null;
        const refresh = function () {
            if (String(input.value || '').trim().length < MIN_QUERY) {
                fillDatalist([]);
                return;
            }
            loadTitlePool().then(function (pool: any) {
                // The editor may have typed on while the first request was in
                // flight, so filter on what is in the box NOW.
                fillDatalist(matchTitles(input.value, pool));
            });
        };

        input.addEventListener('input', function () {
            window.clearTimeout(timer);
            timer = window.setTimeout(refresh, SUGGEST_DEBOUNCE_MS);
        });
    }

    // ══════════════════════════════════════════════════════════════════
    //  PLACEMENT
    //  Where in the list this song will land, shown while you type.
    //
    //  The list is ordered by date, so most of the time there is nothing to
    //  decide and this is only a readout -- which is the actual complaint it
    //  answers: the form never showed where a song would end up, so you filled
    //  it in blind and found out after the write.
    //
    //  It becomes a control only when the song shares its date with another,
    //  because that is the one case the date cannot settle. 6,152 songs across
    //  530 of 876 pages are in that position.
    // ══════════════════════════════════════════════════════════════════

    /** One sentence naming the songs this one will sit between. */

    /** What the editor chose, or null when they left the default alone. */

    // ══════════════════════════════════════════════════════════════════
    //  FORM DATA EXTRACTION
    // ══════════════════════════════════════════════════════════════════

    // ══════════════════════════════════════════════════════════════════
    //  MODAL HELPERS
    // ══════════════════════════════════════════════════════════════════

    // ══════════════════════════════════════════════════════════════════
    //  SONG ENTRY CONSTRUCTOR (for new / edited entries)
    // ══════════════════════════════════════════════════════════════════

    // ══════════════════════════════════════════════════════════════════
    //  TABLE REFRESH (via action=parse — no full page reload)
    // ══════════════════════════════════════════════════════════════════

    /**
     * Refresh the DataTable in-place after a JSON write:
     *   1. Purge the page's parser cache
     *   2. Re-parse the page via the API to get fresh rendered HTML
     *   3. Destroy the existing DataTable instance
     *   4. Swap the <table> element with the fresh one
     *      (new DOM reference bypasses the processedTables WeakMap in
     *       datatables-helper, so it re-inits cleanly)
     *   5. Re-fire wikipage.content → datatables-helper re-inits the
     *      fresh table
     *
     * Falls back to location.reload() if the parse fails or the
     * expected table class is not found in the result.
     */
    function refreshTable($table: any) {
        var pageName = mw.config.get('wgPageName');
        var savedPage = (($.fn as any).DataTable && ($.fn as any).DataTable.isDataTable($table[0]))
            ? $table.DataTable().page()
            : 0;

        // The list view in the views markup, or the hidden mobile list in
        // pages that predate it.
        var $views = $table.closest('.songlist-views');
        var listSelector = $views.length ? '.songlist-view-list' : '.songlist-mobile';
        var $currentMobile = $views.length
            ? $views.children('.songlist-view-list')
            : $table.closest('.songlist-desktop').next('.songlist-mobile');

        $table.addClass('slcrud-refreshing');

        // 1. AJAX reload for Desktop
        if (($.fn as any).DataTable && ($.fn as any).DataTable.isDataTable($table[0])) {
            $table.DataTable().ajax.reload(function () {
                $table.removeClass('slcrud-refreshing');
                if (savedPage > 0) {
                    var info = $table.DataTable().page.info();
                    $table.DataTable().page(Math.min(savedPage, info.pages - 1)).draw(false);
                }
            }, false);
        } else {
            $table.removeClass('slcrud-refreshing');
        }

        // 2. Fallback parse for Mobile List
        if ($currentMobile.length) {
            new mw.Api().post({
                action: 'purge',
                titles: pageName,
            }).then(function () {
                return new mw.Api().get({
                    action: 'parse',
                    page: pageName,
                    prop: 'text',
                    disablelimitreport: true,
                    disableeditsection: true,
                });
            }).then(function (result) {
                var $parsed = $('<div>').html(result.parse.text['*']);
                var $freshMobile = $parsed.find(listSelector).first();
                if ($freshMobile.length) {
                    $currentMobile.replaceWith($freshMobile);
                }
            });
        }
    }

    // ══════════════════════════════════════════════════════════════════
    //  PUBLIC API
    // ══════════════════════════════════════════════════════════════════

    /**
     * Shared with SonglistEdit so there is exactly one write queue,
     * one conflict-guard implementation and one error-message vocabulary on the
     * page. Also the seam the Node tests load these through.
     */
    (window as any).SonglistCRUDApi = {
        readJson: readJson,
        writeJson: writeJson,
        apiErrorMessage: apiErrorMessage,
        sortByDate: sortByDate,
        reindex: reindex,
        toast: toast,
        applyPlacement: applyPlacement,
        identity: identity,
        PLACE_FIRST: PLACE_FIRST,
        refreshTable: refreshTable,
        attachTitleSuggestions: attachTitleSuggestions,
        // Test/debug seams. Not part of the gadget contract.
        _applyPlacement: applyPlacement,
        _identity: identity,
        _placeFirst: PLACE_FIRST,
        _matchTitles: matchTitles,
        _loadTitlePool: loadTitlePool,
        _minQuery: MIN_QUERY,
        _maxSuggestions: MAX_SUGGESTIONS,
        _titleDatalistId: TITLE_DATALIST_ID,
    };
})(jQuery, mediaWiki);

export {};
