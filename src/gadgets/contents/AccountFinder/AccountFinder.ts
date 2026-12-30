/**
 * The search box on [[Utaite Wiki:Find an account]]: type or paste an account, and see
 * which utaite has it. Goes into
 *
 *   <div class="js-account-finder">text for people without JavaScript</div>
 *
 * Module:SNS does the search, so that it understands the same addresses as the infobox.
 * Loaded by OnDemand.
 */
(function (mw: any): void {
    'use strict';

    const api = new mw.Api();

    function setUp(root: HTMLElement): void {
        if (root.dataset.ready) return;
        root.dataset.ready = 'yes';

        const form = document.createElement('form');
        form.className = 'account-finder';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'account-finder-input';
        input.placeholder = '@name or https://x.com/name';
        input.maxLength = 300;
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-label', 'Account');
        const button = document.createElement('button');
        button.type = 'submit';
        button.className = 'account-finder-button';
        button.textContent = 'Find';
        const result = document.createElement('div');
        result.className = 'account-finder-result';
        result.setAttribute('aria-live', 'polite');
        form.append(input, button);
        root.replaceChildren(form, result);

        let asked = 0;
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const text = input.value.trim();
            const mine = ++asked;
            if (!text) {
                result.textContent = '';
                input.focus();
                return;
            }
            result.setAttribute('aria-busy', 'true');
            if (!result.firstChild) result.textContent = 'Searching…';
            Promise.resolve(api.get({
                action: 'parse',
                title: mw.config.get('wgPageName'),
                // Encoded, so that no text can end the call
                text: `{{#invoke:SNS|find|1=${encodeURIComponent(text).replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16))}|encoded=yes}}`,
                contentmodel: 'wikitext',
                prop: 'text',
                disablelimitreport: true,
                formatversion: 2,
            })).then((reply: any) => {
                if (mine === asked) result.innerHTML = reply.parse.text;
            }, () => {
                if (mine === asked) result.textContent = 'The search didn\u2019t work. Please try again.';
            }).then(() => {
                if (mine === asked) result.removeAttribute('aria-busy');
            });
        });
    }

    mw.hook('wikipage.content').add(($content: any) => {
        $content.find('.js-account-finder').each((_: number, el: HTMLElement) => { setUp(el); });
    });
})(mediaWiki);

export {};
