// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistToolbar
 * One compact row above every song-list table, for every reader: search,
 * type chips and a year menu. Its end slot (.sltb-end) is left empty for
 * now: editors reach Edit mode from the view switcher instead.
 *
 * Built on DataTables' init.dt, which for these AJAX tables fires once the
 * songs have loaded, so the year menu can be filled straight away.
 * Not used on phones (the table is never shown there).
 */
(function ($) {
    'use strict';

    const TYPES = [
        ['all', 'All'],
        ['covered', 'Covered'],
        ['original', 'Original'],
        ['self-cover', 'Self-cover'],
        ['stream', 'Stream'],
        ['privated', 'Privated'],
        ['deleted', 'Deleted'],
    ];

    // Remembered per songs.json page for this page view, so a table that is
    // rebuilt (viewport change) keeps its filter.
    const _typeMemory: Record<string, string> = {};

    function matchesType(row: any, type: string): boolean {
        if (type === 'all') return true;
        const isDeleted = (row.deleted_sites && row.deleted_sites.length > 0) || row.status === 'deleted';
        const isPrivated = (row.privated_sites && row.privated_sites.length > 0) || row.status === 'private';
        const isOriginal = !!row.is_original;
        const isSelfCover = !!row.is_self_cover;
        const isStream = row.song_type === 'stream';
        switch (type) {
            case 'deleted': return isDeleted;
            case 'privated': return isPrivated;
            case 'original': return isOriginal;
            case 'self-cover': return isSelfCover;
            case 'stream': return isStream;
            case 'covered': return !isOriginal && !isSelfCover && !isDeleted && !isPrivated && !isStream;
            default: return true;
        }
    }

    // Same rule as yearLabel() in Module:SonglistFromJson.
    function yearOf(row: any): string {
        const key = (window as any).SonglistSchema.dateSortKey(row);
        if (key === '9999-12-31') return 'Unknown';
        const m = /^(\d{4})/.exec(key);
        return m ? m[1] : key;
    }

    function yearsOf(rows: any[]): string[] {
        const out: string[] = [];
        rows.forEach(function (r) {
            const y = yearOf(r);
            if (out.indexOf(y) === -1) out.push(y);
        });
        return out;
    }

    function isMobile() {
        return document.body.classList.contains('mw-mf') || window.innerWidth < 768;
    }

    function build($table: any) {
        if ($table.data('sltoolbar')) return;
        $table.data('sltoolbar', true);

        const dt = $table.DataTable();
        const jsonPage = $table.attr('data-json') || '';
        const state = { type: _typeMemory[jsonPage] || 'all', year: 'all' };

        const searchFn = function (settings: any, _data: any, _index: any, rowData: any) {
            if (settings.nTable !== $table[0]) return true;
            if (!matchesType(rowData, state.type)) return false;
            return state.year === 'all' || yearOf(rowData) === state.year;
        };
        ($.fn as any).dataTable.ext.search.push(searchFn);

        const $search = $('<input type="search" class="sltb-search" placeholder="Search songs" aria-label="Search songs">');
        $search.val(dt.search());   // brought back from the page address
        const $chips = $('<div class="sltb-types" role="radiogroup" aria-label="Song type">');
        TYPES.forEach(function (t) {
            $chips.append($('<button type="button" class="sltb-chip" role="radio">')
                .attr('data-type', t[0]).text(t[1]));
        });
        const $year = $('<select class="sltb-year" aria-label="Year">');
        const $end = $('<div class="sltb-end">');
        const $bar = $('<div class="sltb">').append($search, $chips, $year, $end);
        $table.closest('.dt-container').before($bar);

        let yearKey = '';
        function fillYears() {
            const years = yearsOf(dt.rows().data().toArray());
            if (years.join('|') === yearKey) return;
            yearKey = years.join('|');
            $year.empty().append($('<option value="all">').text('All years'));
            years.forEach(function (y) { $year.append($('<option>').val(y).text(y)); });
            if (years.indexOf(state.year) === -1) state.year = 'all';
            $year.val(state.year);
        }

        function paintChips() {
            $chips.children().each(function (this: HTMLElement) {
                const on = this.getAttribute('data-type') === state.type;
                this.setAttribute('aria-checked', on ? 'true' : 'false');
                this.classList.toggle('is-on', on);
            });
        }

        fillYears();
        paintChips();

        $search.on('input', function (this: HTMLInputElement) {
            dt.search(this.value).draw();
        });
        $chips.on('click', '.sltb-chip', function (this: HTMLElement) {
            state.type = this.getAttribute('data-type') || 'all';
            _typeMemory[jsonPage] = state.type;
            paintChips();
            dt.draw();
        });
        $year.on('change', function (this: HTMLSelectElement) {
            state.year = this.value;
            dt.draw();
        });
        // In the "No matching songs" row, which goes away with the filters.
        $table.on('click.sltb', '.sltb-clear', function () {
            state.type = 'all';
            state.year = 'all';
            _typeMemory[jsonPage] = 'all';
            $search.val('');
            $year.val('all');
            paintChips();
            dt.search('').draw();
            $search.trigger('focus');
        });
        // An edit can add a new year; refresh the menu after each reload.
        $table.on('draw.dt', fillYears);

        $table.one('destroy.dt', function () {
            const i = ($.fn as any).dataTable.ext.search.indexOf(searchFn);
            if (i !== -1) ($.fn as any).dataTable.ext.search.splice(i, 1);
            $table.off('draw.dt', fillYears);
            $table.off('click.sltb');
            $bar.remove();
            $table.removeData('sltoolbar').removeData('sltoolbarEnd');
        });

        if (state.type !== 'all') dt.draw();

        $table.data('sltoolbarEnd', $end);
        $table.trigger('sltoolbar:ready', [$end]);
    }

    (window as any).SonglistToolbar = {
        TYPES: TYPES,
        matchesType: matchesType,
        yearOf: yearOf,
        yearsOf: yearsOf,
    };

    if (isMobile()) return;

    $(document).on('init.dt', function (_e: any, settings: any) {
        const table = settings && settings.nTable;
        if (table && /(?:^|\s)dt-songlist-/.test(table.className)) build($(table));
    });
})(jQuery);

export {};
