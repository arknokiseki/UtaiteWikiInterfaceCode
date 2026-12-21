export {};

(function ($, mw) {
    'use strict';

    const MAX_CHARS = 120;
    const BATCH_SIZE = 20;

    class TextExtractsLoader {
        private $placeholders: JQuery;

        constructor() {
            this.$placeholders = $('.js-text-extract');
            
            if (this.$placeholders.length > 0) {
                this.init();
            }
        }

        private init() {
            const pagesToFetch: string[] = [];
            const self = this;

            this.$placeholders.each(function (_: number, el: HTMLElement) {
                // Not .data(): that would turn a title like "25" into a number
                const page = el.getAttribute('data-page');
                if (page && pagesToFetch.indexOf(page) === -1) {
                    pagesToFetch.push(page);
                }
            });

            const next = function (from: number) {
                const batch = pagesToFetch.slice(from, from + BATCH_SIZE);
                if (batch.length) self.fetchExtracts(batch, function () { next(from + BATCH_SIZE); });
            };
            next(0);
        }

        private fetchExtracts(titles: string[], done: () => void) {
            const self = this;

            new mw.Api().get({
                action: 'query',
                prop: 'extracts',
                titles: titles.join('|'),
                exchars: MAX_CHARS,
                exintro: true,
                explaintext: true,
                exsectionformat: 'plain',
                formatversion: 2
            }).then(function (response) {
                const query = (response && response.query) || {};
                // The answer names pages the wiki's way ("User blog:A b" for "user blog:A_b").
                const names: Record<string, string> = Object.create(null);
                (query.normalized || []).forEach(function (n: any) { names[n.from] = n.to; });
                const texts: Record<string, string> = Object.create(null);
                (query.pages || []).forEach(function (page: any) {
                    texts[page.title] = page.missing ? '(Page not found)' : page.extract || '';
                });
                titles.forEach(function (title) {
                    self.updatePlaceholder(title, texts[names[title] || title] || '');
                });
                done();
            }, function (error) {
                console.error('[TextExtractsLoader] API Error:', error);
                titles.forEach(function (title) { self.updatePlaceholder(title, '(Preview unavailable)'); });
                done();
            });
        }

        private updatePlaceholder(title: string, text: string) {
            const finalText = text + (text.length >= MAX_CHARS ? '...' : '');
            this.$placeholders.each(function (_: number, el: HTMLElement) {
                if (el.getAttribute('data-page') === title) el.textContent = finalText;
            });
        }
    }

    $(function () {
        new TextExtractsLoader();
    });

})(jQuery, mediaWiki);