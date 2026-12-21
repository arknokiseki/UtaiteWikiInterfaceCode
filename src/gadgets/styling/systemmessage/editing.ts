/**
 * Edit Page Header Customizer
 * Replaces the default "Editing $1" title
 */

// --- Type Definitions ---

declare const mw: {
    config: {
        get: <T>(key: string) => T;
    };
    util: {
        getUrl: (title: string) => string;
    };
    loader: {
        using: (modules: string[]) => JQuery.Promise<void>;
    };
};

declare const mediaWiki: typeof mw;

// --- Implementation ---

(function (mw: typeof mediaWiki, $: JQueryStatic): void {
    'use strict';

    const action = mw.config.get<string>('wgAction');
    if (action !== 'edit' && action !== 'submit') return;

    mw.loader.using(['mediawiki.util']).then(function (): void {
        $(function (): void {
            const heading = document.querySelector('.citizen-page-heading');
            if (!heading) return;
            // The page keeps its <h1>: screen readers and other scripts look for it.
            const title = heading.querySelector('h1') || document.createElement('h1');

            const pageName = mw.config.get<string>('wgPageName');
            const label = document.createElement('div');
            label.style.cssText = 'font-size: 12px; font-weight: 700;';
            label.innerHTML = '<i class="fa-regular fa-pen-to-square"></i>&nbsp;EDIT PAGE';

            // Linked if the page exists, plain text if it is new
            const name = pageName.replace(/_/g, ' ');
            if (mw.config.get<number>('wgArticleId') !== 0) {
                const link = document.createElement('a');
                link.href = mw.util.getUrl(pageName);
                link.textContent = name;
                title.replaceChildren(link);
            } else {
                title.textContent = name;
            }
            title.style.cssText = 'margin: 0; font: inherit; font-size: 1.15em; font-weight: 700;';

            heading.classList.add('edit-header');
            heading.replaceChildren(label, title);
        });
    });
})(mediaWiki, jQuery);