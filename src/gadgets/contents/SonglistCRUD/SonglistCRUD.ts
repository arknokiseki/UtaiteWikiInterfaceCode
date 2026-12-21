// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistCRUD Gadget
 * Adds Add / Edit / Delete controls to SonglistTable datatables.
 * Reads and writes <Artist>/Songs/songs.json via the MediaWiki API.
 */
(function ($, mw) {
    'use strict';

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
     * WRITE_MIN_INTERVAL_MS apart. Retries on maxlag / 429. The caller gets this
     * write's own result; the queue itself never rejects, so one failed save does
     * not fail the ones after it.
     */
    function scheduleWrite(fn: any): Promise<void> {
        const write = writeChain.then(() => {
            const gap = WRITE_MIN_INTERVAL_MS - (Date.now() - lastWriteAt);
            return new Promise(res => setTimeout(res, Math.max(0, gap)))
                .then(() => retryWrite(fn, 0))
                .then(() => { lastWriteAt = Date.now(); });
        });
        writeChain = write.catch(() => { /* reported to the caller */ });
        return write;
    }

    function retryWrite(fn: any, attempt: number): Promise<any> {
        return settled(fn()).catch((err: any) => {
            if (attempt < MAX_RETRIES && (err.code === 'maxlag' || err.code === 'ratelimited')) {
                const delay = Math.pow(2, attempt) * 1000;
                return new Promise(res => setTimeout(res, delay))
                    .then(() => retryWrite(fn, attempt + 1));
            }
            throw err;
        });
    }

    // ══════════════════════════════════════════════════════════════════
    //  MEDIAWIKI API HELPERS
    // ══════════════════════════════════════════════════════════════════

    /**
     * An mw.Api promise as a native one. mw.Api rejects with two arguments,
     * (code, result), and a native promise keeps only the first, which would lose
     * the wiki's message. So both travel in one Error: { code, info }.
     */
    function settled(request: any): Promise<any> {
        return new Promise(function (resolve, reject) {
            request.then(resolve, function (code: any, result?: any) {
                if (typeof code !== 'string') { reject(code); return; }
                const info = (result && result.error && result.error.info) || '';
                reject(Object.assign(new Error(info || code), { code: code, info: info }));
            });
        });
    }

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
        return settled(new mw.Api().get({
            action: 'query',
            titles: title,
            prop: 'revisions',
            rvprop: 'content|ids|timestamp',
            rvslots: 'main',
            curtimestamp: 1,
            formatversion: 2,
        })).then(function (r) {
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
     * readJson and writeJson reject with one Error carrying { code, info } (see
     * settled). A bare (code, result) pair straight from mw.Api and a thrown Error
     * (e.g. JSON.parse failing) are accepted too.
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
        const table: HTMLElement = $table[0];
        const views = table.closest('.songlist-views');
        const desktop = table.closest('.songlist-desktop');
        const list: Element | null = views
            ? views.querySelector('.songlist-view-list')
            : (desktop && desktop.nextElementSibling && desktop.nextElementSibling.matches('.songlist-mobile')
                ? desktop.nextElementSibling : null);

        $table.addClass('slcrud-refreshing');

        // 1. AJAX reload for Desktop
        if (($.fn as any).DataTable && ($.fn as any).DataTable.isDataTable($table[0])) {
            $table.DataTable().ajax.reload(function () {
                $table.removeClass('slcrud-refreshing');
                if (savedPage > 0) {
                    var info = $table.DataTable().page.info();
                    $table.DataTable().page(Math.max(0, Math.min(savedPage, info.pages - 1))).draw(false);
                }
            }, false);
        } else {
            $table.removeClass('slcrud-refreshing');
        }

        // 2. Fallback parse for Mobile List
        if (list) {
            // A page can hold several lists: take the same one again, not the first.
            const jsonOf = function (el: Element) {
                const t = (el.closest('.songlist-views') || document.createElement('div')).querySelector('table.songlist-dt');
                return t && t.getAttribute('data-json');
            };
            const alike = function (root: ParentNode) {
                return Array.from(root.querySelectorAll(views ? '.songlist-view-list' : '.songlist-mobile'))
                    .filter(function (el) { return jsonOf(el) === jsonOf(list); });
            };
            const nth = alike(document).indexOf(list);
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
                const fresh = alike(new DOMParser().parseFromString(result.parse.text['*'], 'text/html'))[nth];
                if (fresh) {
                    list.replaceWith(document.importNode(fresh, true));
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
        toast: toast,
        applyPlacement: applyPlacement,
        identity: identity,
        PLACE_FIRST: PLACE_FIRST,
        refreshTable: refreshTable,
    };
})(jQuery, mediaWiki);

export {};
