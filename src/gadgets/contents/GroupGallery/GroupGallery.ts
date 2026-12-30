/**
 * The bar above the gallery of {{UtaiteGroupGallery}}: search, filters by status, and a
 * switch between members as faces and as names. The cards come from Module:GroupGallery
 * and are complete without this. Loaded by OnDemand.
 */
(function (mw: any): void {
    'use strict';

    const LOOK = 'uw-group-gallery-look';
    const STATUSES = ['Active', 'Inactive', 'Hiatus', 'Disbanded'];

    /** The same for full-width letters, half-width kana, and upper and lower case. */
    const fold = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

    /** Buttons of which one is pressed. */
    function choice(label: string, options: { value: string; text: string; count?: number }[], first: string,
        pick: (value: string) => void): HTMLElement {
        const group = document.createElement('div');
        group.className = 'group-gallery-choice';
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', label);
        for (const option of options) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = option.text;
            if (option.count !== undefined) {
                const count = document.createElement('span');
                count.className = 'group-gallery-number';
                count.textContent = ` ${option.count}`;
                button.append(count);
            }
            button.setAttribute('aria-pressed', String(option.value === first));
            button.addEventListener('click', () => {
                group.querySelectorAll('button').forEach((b) => { b.setAttribute('aria-pressed', String(b === button)); });
                pick(option.value);
            });
            group.append(button);
        }
        return group;
    }

    function setUp(root: HTMLElement): void {
        const bar = root.querySelector<HTMLElement>('.ugg-bar');
        const cards = Array.from(root.querySelectorAll<HTMLElement>('.ugg-card'));
        if (!bar || !cards.length || root.dataset.ready) return;
        root.dataset.ready = 'yes';

        const texts = cards.map((card) => fold(card.dataset.search ?? ''));
        const word = root.dataset.word || 'group';
        let status = '';

        const input = document.createElement('input');
        input.type = 'search';
        input.className = 'group-gallery-search';
        input.placeholder = `Find a ${word}, member or agency`;
        input.setAttribute('aria-label', input.placeholder);
        input.autocomplete = 'off';
        input.spellcheck = false;

        const summary = document.createElement('p');
        summary.className = 'group-gallery-summary';
        summary.setAttribute('role', 'status');

        const update = (): void => {
            const words = fold(input.value).split(' ');
            let shown = 0;
            cards.forEach((card, i) => {
                const fits = (!status || card.dataset.status === status) && words.every((word) => texts[i].includes(word));
                card.hidden = !fits;
                if (fits) shown++;
            });
            summary.textContent = shown ? `${shown} ${word}${shown === 1 ? '' : 's'}`
                : status ? `No ${status.toLowerCase()} ${word} matches.` : `No ${word} matches.`;
        };

        const count = (value: string): number => cards.filter((card) => card.dataset.status === value).length;
        const filters = choice('Status', [
            { value: '', text: 'All', count: cards.length },
            ...STATUSES.map((value) => ({ value, text: value, count: count(value) })).filter((option) => option.count),
        ], '', (value) => { status = value; update(); });

        const show = (look: string): void => { root.classList.toggle('ugg-names', look === 'names'); };
        const look = mw.storage.get(LOOK) === 'names' ? 'names' : 'faces';
        show(look);
        const looks = choice('Members', [{ value: 'faces', text: 'Faces' }, { value: 'names', text: 'Names' }], look, (value) => {
            show(value);
            mw.storage.set(LOOK, value);
        });
        looks.classList.add('group-gallery-looks');

        input.addEventListener('input', update);
        bar.classList.add('group-gallery-bar');
        bar.replaceChildren(input, filters, looks);
        bar.after(summary);
        update();
    }

    mw.hook('wikipage.content').add(($content: any) => {
        $content.find('.js-group-gallery').each((_: number, el: HTMLElement) => { setUp(el); });
    });
})(mediaWiki);

export {};
