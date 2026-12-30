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
    const EDIT_OPTION = ['edit', 'fa-pen', 'Edit'];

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

    // Phones only: tablets get every view. The same rule as in the other gadgets
    // and in SonglistMobile.less.
    function isMobile() {
        return document.body.classList.contains('mw-mf') || window.innerWidth < 768;
    }

    function optionButton(o: string[]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'slviews-switch__opt';
        b.setAttribute('role', 'radio');
        b.dataset.view = o[0];
        b.innerHTML = '<i class="fa-solid ' + o[1] + '" aria-hidden="true"></i><span>' + o[2] + '</span>';
        return b;
    }

    function buildSwitcher(): HTMLElement {
        const group = document.createElement('div');
        group.className = 'slviews-switch';
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', 'Song list view');
        OPTIONS.forEach(function (o) { group.appendChild(optionButton(o)); });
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

    function jsonPageOf(block: HTMLElement) {
        const t = block.querySelector('table.songlist-dt');
        const j = t && t.getAttribute('data-json');
        return j || ((mw.config.get('wgTitle') || '').split('/')[0] + '/Songs/songs.json');
    }

    // Signed-in users who may edit the songs.json page get the Edit option.
    // One small query per block; any failure means no Edit option. Readers
    // stop at the first line, before anything else is read.
    function canEdit(block: HTMLElement): Promise<boolean> {
        if (!mw.user || mw.user.isAnon() || !mw.Api) return Promise.resolve(false);
        return Promise.resolve(new mw.Api().get({
            action: 'query', prop: 'info', intestactions: 'edit', titles: jsonPageOf(block), formatversion: 2,
        })).then(function (r: any) {
            const p = r && r.query && r.query.pages && r.query.pages[0];
            return !!(p && p.actions && p.actions.edit);
        }, function () { return false; });
    }

    function openEdit(block: HTMLElement, sw: HTMLElement) {
        // Loading takes a moment; the reader may have picked another view by then.
        function wanted() { return block.dataset.view === 'edit'; }
        Promise.resolve(mw.loader.using('ext.gadget.SonglistEdit')).then(function () {
            return wanted() ? (window as any).SonglistEdit.open(block, { jsonPage: jsonPageOf(block) }) : undefined;
        }).then(null, function () {
            if (wanted()) setView(block, sw, readView(), false);
        });
    }

    function setView(block: HTMLElement, sw: HTMLElement, view: string, focus: boolean) {
        const crossesEdit = (block.dataset.view === 'edit') !== (view === 'edit');
        const top = sw.getBoundingClientRect().top;
        block.dataset.view = view;
        block.classList.toggle('songlist-views--table', view === 'table');
        block.classList.toggle('songlist-views--edit', view === 'edit');
        // Edit mode moves the section below the infobox. Scroll by the same
        // amount, so the switcher stays under the pointer.
        const moved = sw.getBoundingClientRect().top - top;
        if (crossesEdit && moved) window.scrollBy({ top: moved, behavior: 'instant' });
        Array.prototype.forEach.call(sw.querySelectorAll('.slviews-switch__opt'), function (b: HTMLElement) {
            const on = b.dataset.view === view;
            b.setAttribute('aria-checked', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
            if (on && focus) b.focus();
        });
        if (view === 'table') openTable(block);
        if (view === 'edit') openEdit(block, sw);
    }

    // Leaving Edit mode goes through SonglistEdit.requestExit (it may ask
    // to commit). Every other change is immediate. Edit is never stored as
    // the preference.
    function go(block: HTMLElement, sw: HTMLElement, view: string, focus: boolean) {
        const cur = block.dataset.view || 'list';
        if (view === cur) return;
        function apply() {
            if (view !== 'edit') writeView(view);
            setView(block, sw, view, focus);
        }
        if (cur !== 'edit' || !(window as any).SonglistEdit) { apply(); return; }
        Promise.resolve((window as any).SonglistEdit.requestExit(block)).then(function (ok: boolean) {
            if (ok) apply();
        });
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
            go(block, sw, b.dataset.view, false);
        });
        sw.addEventListener('keydown', function (e) {
            const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1
                : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            e.stopPropagation();
            const views = Array.prototype.map.call(sw.querySelectorAll('.slviews-switch__opt'),
                function (b: HTMLElement) { return b.dataset.view; }) as string[];
            const i = views.indexOf(block.dataset.view || 'list');
            go(block, sw, views[(i + step + views.length) % views.length], true);
        });

        setView(block, sw, readView(), false);

        // The Edit button arrives after the first setView, so it starts
        // unchecked and out of the tab order like any unchosen option.
        canEdit(block).then(function (ok) {
            if (ok && !sw.querySelector('[data-view="edit"]')) {
                const b = optionButton(EDIT_OPTION);
                b.setAttribute('aria-checked', 'false');
                b.tabIndex = -1;
                sw.appendChild(b);
            }
        });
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
