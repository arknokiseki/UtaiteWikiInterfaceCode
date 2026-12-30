/**
 * Opens [[Birthday Calendar]] in a dialog, one month at a time, from a link like the
 * one in {{MP-Birthdays}}:
 *
 *   <div class="js-birthday-calendar" data-cat="Utaite">[[Birthday Calendar|...]]</div>
 *
 * data-cat is the |cat= of {{Birthday Calendar}} (Utaite when left out). Without this
 * gadget, or on ctrl/middle click, the link simply opens the full page.
 *
 * Only the month on screen is fetched: the full page runs a query for each day of the
 * year and can take seconds. Loaded by OnDemand. Not built on ModalBuilder, which
 * draws for staff only.
 */
(function (mw: any): void {
    'use strict';

    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
        'August', 'September', 'October', 'November', 'December'];
    const CACHE_SECONDS = 1800;

    const api = new mw.Api();
    const fetched: Record<string, Promise<string>> = Object.create(null);

    /** The calendar follows Japan time, like the birthday list itself. */
    const monthInJapan = (): number => new Date(Date.now() + 9 * 3600 * 1000).getUTCMonth();

    function fetchMonth(month: number, cat: string): Promise<string> {
        const wikitext = `{{Birthday Calendar|month=${String(month + 1).padStart(2, '0')}|cat=${cat}}}`;
        if (!(wikitext in fetched)) {
            fetched[wikitext] = Promise.resolve(api.get({
                action: 'parse',
                // The template leaves out its "Full calendar here" footer on this page
                title: 'Birthday Calendar',
                text: wikitext,
                contentmodel: 'wikitext',
                prop: 'text',
                disablelimitreport: true,
                formatversion: 2,
                maxage: CACHE_SECONDS,
                smaxage: CACHE_SECONDS,
            })).then((reply: any) => reply.parse.text);
            // A failed month can be asked for again
            fetched[wikitext].catch(() => { delete fetched[wikitext]; });
        }
        return fetched[wikitext];
    }

    function button(className: string, label: string, icon: string): HTMLButtonElement {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = className;
        el.setAttribute('aria-label', label);
        el.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i>`;
        return el;
    }

    function open(cat: string, pageUrl: string): void {
        const dialog = document.createElement('dialog');
        dialog.className = 'bday-dialog';
        dialog.setAttribute('aria-labelledby', 'bday-dialog-title');
        dialog.innerHTML = `
            <div class="bday-dialog-box">
                <div class="bday-dialog-head">
                    <h2 class="bday-dialog-title" id="bday-dialog-title">Birthday calendar</h2>
                    <div class="bday-dialog-nav"><select class="bday-dialog-month" aria-label="Month">${
                        MONTHS.map((name, i) => `<option value="${i}">${name}</option>`).join('')
                    }</select></div>
                </div>
                <div class="bday-dialog-body" aria-live="polite"></div>
                <div class="bday-dialog-foot"><a>Open the full page →</a></div>
            </div>`;

        const select = dialog.querySelector('select')!;
        const body = dialog.querySelector<HTMLElement>('.bday-dialog-body')!;
        dialog.querySelector('a')!.href = pageUrl;

        const previous = button('bday-dialog-button', 'Previous month', 'fa-chevron-left');
        const next = button('bday-dialog-button', 'Next month', 'fa-chevron-right');
        const close = button('bday-dialog-button bday-dialog-close', 'Close', 'fa-xmark');
        select.before(previous);
        select.after(next);
        dialog.querySelector('.bday-dialog-head')!.append(close);

        let current = monthInJapan();

        function show(month: number): void {
            current = (month + 12) % 12;
            const asked = current;
            select.value = String(asked);
            body.setAttribute('aria-busy', 'true');
            if (!body.firstChild) body.innerHTML = '<p class="bday-dialog-note">Loading…</p>';

            fetchMonth(asked, cat).then((html) => {
                if (asked !== current) return; // another month was picked meanwhile
                body.innerHTML = html;
                body.scrollTop = 0;
            }, () => {
                if (asked !== current) return;
                body.innerHTML = `<p class="bday-dialog-note">${MONTHS[asked]} could not be loaded. <button type="button">Try again</button></p>`;
                body.querySelector('button')!.addEventListener('click', () => { show(asked); });
            }).then(() => {
                if (asked === current) body.removeAttribute('aria-busy');
            });
        }

        previous.addEventListener('click', () => { show(current - 1); });
        next.addEventListener('click', () => { show(current + 1); });
        select.addEventListener('change', () => { show(Number(select.value)); });
        close.addEventListener('click', () => { dialog.close(); });
        // The box covers the whole dialog, so only the backdrop is the dialog itself
        dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
        dialog.addEventListener('close', () => { dialog.remove(); });

        document.body.append(dialog);
        dialog.showModal();
        show(current);
    }

    document.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        const link = (e.target as Element).closest<HTMLAnchorElement>('.js-birthday-calendar a');
        if (!link || typeof HTMLDialogElement === 'undefined') return;
        e.preventDefault();
        const cat = link.closest<HTMLElement>('.js-birthday-calendar')!.dataset.cat || '';
        // It goes into wikitext, so nothing but a plain category name
        open(/^[\w -]+$/.test(cat) ? cat : 'Utaite', link.href);
    });
})(mediaWiki);

export {};
