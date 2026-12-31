/**
 * Loads the big gadgets that only a few pages or people need, where they are needed,
 * so that everybody else doesn't download them. Each is hidden and not default in
 * gadgets-definition.yaml. Keep this file small: it runs on every page.
 */
(function (mw: any): void {
    'use strict';

    const load = (name: string): void => { mw.loader.load('ext.gadget.' + name); };
    const page: string = mw.config.get('wgPageName');
    const groups: string[] = mw.config.get('wgUserGroups') || [];

    // The wikitext sandbox: [[Sandbox]] and the tutorial pages, for people who can edit
    if (mw.config.get('wgAction') === 'view' && mw.config.get('wgUserName')
        && (page === 'Sandbox' || /^Utaite_Wiki:Tutorial/.test(page))) {
        // Not earlier: a cached gadget runs at once, even before <body> exists
        $(() => load('sandbox'));
    }

    // The template docs browser: a link in the page tools for everybody signed in, on
    // screens it fits. It only reads public pages. Its code is fetched when it is opened.
    if (mw.config.get('wgUserName') && window.matchMedia('(min-width: 1024px)').matches) {
        const openDocs = (e: Event): void => {
            e.preventDefault();
            mw.loader.using('ext.gadget.docsbrowser').then(
                () => { (window as any).openDocsBrowser?.(); },
                () => { mw.notify('The template docs could not be loaded. Please try again.', { type: 'error' }); });
        };
        $(() => {
            const link: Element | null = mw.util.addPortletLink('p-tb', {
                href: '#',
                text: 'Template docs',
                id: 't-docs-browser',
                tooltip: 'Search and read the documentation of all templates',
            });
            link?.addEventListener('click', openDocs);
        });
        // Ctrl+Shift+D is also a browser shortcut (bookmark all tabs), so only staff, who
        // are used to it, have it here.
        if (['bureaucrat', 'content-moderator', 'sysop', 'interface-admin'].some(g => groups.indexOf(g) !== -1)) {
            document.addEventListener('keydown', (e) => {
                if (e.ctrlKey && e.shiftKey && e.code === 'KeyD') openDocs(e);
            });
        }
    }

    // The wiki only sends people the gadgets they may use; the others stay "registered"
    const isComing = (name: string): boolean => ['loading', 'loaded', 'executing', 'ready'].indexOf(mw.loader.getState('ext.gadget.' + name)) !== -1;

    // Special:CustomIcon: no button for people who don't get its editor
    $(() => {
        const button = document.querySelector<HTMLElement>('.id-edit-icons-btn');
        if (button && !isComing('CustomIconManager')) button.style.display = 'none';
    });

    // Special:Backstage and Special:BatchUpload: say when no tool is coming
    $(() => {
        const root = document.getElementById('backstage-root');
        if (!root) return;
        const names = root.getAttribute('data-tool') === 'upload' ? ['Upload'] : ['Categories', 'Delete', 'Move', 'Upload'];
        if (!names.some((name) => isComing('Backstage' + name))) root.className = 'bs-is-denied';
        else mw.loader.using('ext.gadget.BackstageCore').then(undefined, () => { root.className = 'bs-is-failed'; });
    });

    // {{SonglistTable}}
    let songlists = false;
    mw.hook('wikipage.content').add(function ($content: any) {
        if (songlists || !$content.find('.songlist-views, .songlist-desktop, .songlist-dt').length) return;
        songlists = true;
        load('SonglistCRUD');
    });

    // The birthday calendar link in {{MP-Birthdays}}
    mw.hook('wikipage.content').add(function ($content: any) {
        if ($content.find('.js-birthday-calendar').length) load('BirthdayCalendar');
    });

    // The search box on [[Utaite Wiki:Find an account]]
    mw.hook('wikipage.content').add(function ($content: any) {
        if ($content.find('.js-account-finder').length) load('AccountFinder');
    });

    // Search and filters of {{UtaiteGroupGallery}}
    mw.hook('wikipage.content').add(function ($content: any) {
        if ($content.find('.js-group-gallery').length) load('GroupGallery');
    });

    // {{Navbox}} on phones, where sections are folded
    mw.hook('wikipage.content').add(function ($content: any) {
        if ($content.find('.unav').length) load('Navbox');
    });

    // Names on the season pages of Utaodo Collection, for people signed in
    if (mw.config.get('wgUserName')) {
        mw.hook('wikipage.content').add(function ($content: any) {
            if ($content.find('.js-utaodo-names').length) load('UtaodoNames');
        });
    }
})(mediaWiki);

export {};
