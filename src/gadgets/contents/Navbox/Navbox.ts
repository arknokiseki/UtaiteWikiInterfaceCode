/**
 * {{Navbox}} on phones. Sections are folded there, and the boxes at the end of an article are
 * part of the last one: this moves them below it, where they can be seen. It also scrolls a
 * row of covers to the page the reader is on.
 */
(function (mw: any): void {
    'use strict';

    const SECTION = 'section[class*="mf-section-"]';

    /** The boxes at the very end of the last section, in order. A box in the middle of a text stays there. */
    function lastBoxes(section: Element): Element[] {
        const boxes: Element[] = [];
        for (let el = section.lastElementChild; el; el = el.previousElementSibling) {
            if (el.matches('.unav')) boxes.unshift(el);
            // What the parser leaves around boxes: styles and empty paragraphs
            else if (!el.matches('style, link') && (el.textContent!.trim() || el.querySelector('img, iframe, video, audio'))) break;
        }
        return boxes;
    }

    function unfold(output: Element): void {
        const sections = Array.from(output.children).filter((el) => el.matches(SECTION));
        // Only a lead means that nothing is folded
        if (sections.length < 2) return;
        const last = sections[sections.length - 1];
        last.after(...lastBoxes(last));
    }

    function showCurrent(list: HTMLElement): void {
        const here = list.querySelector<HTMLElement>('.unav__item--here');
        if (!here || list.scrollWidth <= list.clientWidth) return;
        const [a, b] = [list.getBoundingClientRect(), here.getBoundingClientRect()];
        list.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
    }

    mw.hook('wikipage.content').add(function ($content: any) {
        const boxes: HTMLElement[] = $content.find('.unav').get();
        new Set(boxes.map((box) => box.closest('.mw-parser-output'))).forEach((output) => { if (output) unfold(output); });
        boxes.forEach((box) => {
            const list = box.querySelector<HTMLElement>('.unav__list--covers');
            if (!list) return;
            showCurrent(list);
            // A closed box has no width to scroll in
            $(box).on('afterExpand.mw-collapsible', () => showCurrent(list));
        });
    });
})(mediaWiki);

export {};
