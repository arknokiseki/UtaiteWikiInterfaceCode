/**
 * {{Spoiler}}: hidden until clicked, or opened with Enter or Space. #spoilerbtn shows
 * or hides them all. Message boxes with the class "spoiler" are warnings, not spoilers.
 */
declare const mw: any;

// Cached gadgets can run before <body> exists, so this waits for the page
jQuery(function (): void {
    'use strict';

    const SPOILER = '.spoiler:not(.mbox)';
    const shown = (el: Element): boolean => el.classList.contains('off') || el.classList.contains('showall');

    /** While hidden it is one button; its text is for nobody, screen readers included. */
    function describe(el: Element): void {
        if (shown(el)) {
            el.removeAttribute('role');
            el.removeAttribute('aria-label');
        } else {
            el.setAttribute('role', 'button');
            el.setAttribute('aria-label', 'Spoiler, press to show');
        }
    }

    function toggle(el: Element): void {
        el.classList.toggle('off');
        describe(el);
    }

    document.body.addEventListener('click', function (e) {
        const target = e.target as Element;
        const btn = target.closest('#spoilerbtn');
        if (btn) {
            const all = btn.classList.toggle('hide');
            btn.textContent = all ? 'Hide all spoilers' : 'Show all spoilers';
            document.querySelectorAll(SPOILER).forEach(el => {
                el.classList.toggle('showall', all);
                describe(el);
            });
            return;
        }
        const el = target.closest(SPOILER);
        if (!el) return;
        const link = target.closest('a');
        if (link && el.contains(link)) {
            if (shown(el)) return;  // an ordinary link by now
            e.preventDefault();     // nobody could see that this was a link
        }
        toggle(el);
    });

    document.body.addEventListener('keydown', function (e) {
        const el = e.target as Element;
        if ((e.key !== 'Enter' && e.key !== ' ') || !el.matches || !el.matches(SPOILER)) return;
        e.preventDefault();
        toggle(el);
    });

    mw.hook('wikipage.content').add(function () {
        document.querySelectorAll(SPOILER).forEach(el => {
            if (el.hasAttribute('tabindex')) return;
            el.setAttribute('tabindex', '0');
            describe(el);
        });
        const btn = document.getElementById('spoilerbtn');
        if (btn && !btn.classList.contains('hide')) btn.textContent = 'Show all spoilers';
    });
});

export {};
