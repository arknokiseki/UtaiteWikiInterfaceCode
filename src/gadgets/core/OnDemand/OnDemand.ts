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
        load('sandbox');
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
})(mediaWiki);

export {};
