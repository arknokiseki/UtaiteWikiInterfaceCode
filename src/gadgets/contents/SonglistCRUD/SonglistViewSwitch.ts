// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistViewSwitch
 * Draws the List | Table switcher for each {{SonglistTable}} block and
 * remembers the reader's choice. The list is in the page HTML and shows by
 * default. The table is set up only the first time a reader opens it:
 * this adds the `datatable` class and fires mw.hook('datatables.init'),
 * which datatables-helper listens to. Not used on phones.
 */
(function ($, mw) {
    'use strict';

    const STORE_KEY = 'songlist-view';
    const VIEWS = ['list', 'table'];
    const OPTIONS = [
        ['list', 'fa-list', 'List'],
        ['table', 'fa-table', 'Table'],
    ];

    function readView(): string {
        try {
            const v = window.localStorage.getItem(STORE_KEY);
            return v && VIEWS.indexOf(v) !== -1 ? v : 'list';
        } catch (_e) {
            return 'list';
        }
    }

    function writeView(view: string) {
        try {
            window.localStorage.setItem(STORE_KEY, view);
        } catch (_e) {
            // Private mode: the switcher still works, it just forgets.
        }
    }

    function isMobile() {
        return document.body.classList.contains('mw-mf') ||
            document.body.classList.contains('is-mobile-device');
    }

    function buildSwitcher(): HTMLElement {
        const group = document.createElement('div');
        group.className = 'slviews-switch';
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', 'Song list view');
        OPTIONS.forEach(function (o) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'slviews-switch__opt';
            b.setAttribute('role', 'radio');
            b.dataset.view = o[0];
            b.innerHTML = '<i class="fa-solid ' + o[1] + '" aria-hidden="true"></i><span>' + o[2] + '</span>';
            group.appendChild(b);
        });
        return group;
    }

    // At the end of the heading of the section that holds the block, before
    // Citizen's collapse toggle. A second block in the same section, or a
    // block with no section heading, gets the switcher at its own top.
    function placeSwitcher(block: HTMLElement, sw: HTMLElement) {
        const section = block.closest('.citizen-section');
        const heading = section && Array.prototype.find.call(section.children, function (el: Element) {
            return el.classList.contains('citizen-section-heading');
        }) as HTMLElement | undefined;
        if (heading && !heading.querySelector('.slviews-switch')) {
            heading.insertBefore(sw, heading.querySelector('.citizen-section-toggle'));
            return;
        }
        sw.classList.add('slviews-switch--inline');
        block.insertBefore(sw, block.firstChild);
    }

    function openTable(block: HTMLElement) {
        const table = block.querySelector('table.songlist-dt');
        if (!table || table.classList.contains('datatable')) return;
        table.classList.add('datatable');
        mw.hook('datatables.init').fire($(block));
    }

    function setView(block: HTMLElement, sw: HTMLElement, view: string, focus: boolean) {
        block.classList.toggle('songlist-views--table', view === 'table');
        Array.prototype.forEach.call(sw.querySelectorAll('.slviews-switch__opt'), function (b: HTMLElement) {
            const on = b.dataset.view === view;
            b.setAttribute('aria-checked', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
            if (on && focus) b.focus();
        });
        if (view === 'table') openTable(block);
    }

    function init(block: HTMLElement) {
        if (block.dataset.slviews) return;
        block.dataset.slviews = '1';

        const sw = buildSwitcher();
        placeSwitcher(block, sw);

        // Citizen collapses a section when its heading is clicked; keep the
        // switcher's clicks and keys to itself.
        sw.addEventListener('click', function (e) {
            e.stopPropagation();
            const b = (e.target as HTMLElement).closest('.slviews-switch__opt') as HTMLElement | null;
            if (!b || !b.dataset.view) return;
            writeView(b.dataset.view);
            setView(block, sw, b.dataset.view, false);
        });
        sw.addEventListener('keydown', function (e) {
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key) === -1) return;
            e.preventDefault();
            e.stopPropagation();
            const next = block.classList.contains('songlist-views--table') ? 'list' : 'table';
            writeView(next);
            setView(block, sw, next, true);
        });

        setView(block, sw, readView(), false);
    }

    function processContent($content: any) {
        if (isMobile()) return;
        $content.find('.songlist-views').each(function (this: HTMLElement) {
            init(this);
        });
    }

    (window as any).SonglistViewSwitch = {
        STORE_KEY: STORE_KEY,
        readView: readView,
        writeView: writeView,
        init: init,
    };

    mw.hook('wikipage.content').add(processContent);
})(jQuery, mediaWiki);

export {};
