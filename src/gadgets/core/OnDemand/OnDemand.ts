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

    // Staff tools: the same groups ModalBuilder draws for. (No single user right
    // covers exactly these four, so the definition's rights= can't do this.)
    if (['bureaucrat', 'content-moderator', 'sysop', 'interface-admin'].some(g => groups.indexOf(g) !== -1)) {
        load('docsbrowser');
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
