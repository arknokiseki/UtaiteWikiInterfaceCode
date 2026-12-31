/**
 * Birthday Effects Gadget
 * Adds rainbow text and confetti to pages in the "Today's Birthdays" category.
 */

// --- Type Definitions ---

interface ConfettiOptions {
    particleCount?: number;
    angle?: number;
    spread?: number;
    startVelocity?: number;
    decay?: number;
    gravity?: number;
    drift?: number;
    ticks?: number;
    origin?: { x: number; y: number };
    colors?: string[];
    shapes?: string[];
    scalar?: number;
    zIndex?: number;
    disableForReducedMotion?: boolean;
}

type ConfettiFunction = (options?: ConfettiOptions) => Promise<null> | null;

declare global {
    interface Window {
        confetti?: ConfettiFunction;
    }
}

declare const mw: {
    config: {
        get: <T>(key: string) => T;
    };
    loader: {
        getScript: (url: string) => JQuery.Promise<void>;
    };
};

declare const mediaWiki: typeof mw;

// --- Implementation ---

(function (mw: typeof mediaWiki, $: JQueryStatic): void {
    'use strict';

    const CONFETTI_GADGET_URL = '/w/index.php?title=MediaWiki:Gadget-confetti.js&action=raw&ctype=text/javascript';

    /** Loads the confetti library, once per page view. */
    function ensureConfettiLib(): Promise<void> {
        return new Promise((resolve, reject) => {
            if (window.confetti) return resolve();
            mw.loader.getScript(CONFETTI_GADGET_URL).then(() => resolve(), reject);
        });
    }

    /**
     * Generates a random number within a range.
     */
    function randomInRange(min: number, max: number): number {
        return Math.random() * (max - min) + min;
    }

    $(function () {
        // Cached gadgets can run before <body> exists, so the check waits for the page
        if (document.body.classList.contains('mw-mf') || window.innerWidth < 768) return;

        // mw.config.get('wgCategories') returns null if no categories exist, or string[]
        const categories = mw.config.get<string[] | null>('wgCategories');

        if (categories && categories.indexOf("Today's Birthdays") !== -1) {

            // 1. Apply Rainbow Text Effect
            let $heading = $('.firstHeading');
            if (!$heading.length) $heading = $('h1').first();

            let $titleText = $heading.find('.mw-page-title-main');
            if (!$titleText.length) $titleText = $heading;

            // Note: Styles should be loaded via ResourceLoader/Gadget definition (BirthdayEffects.less)
            $titleText.addClass('fx-rainbow-text');

            // 2. Trigger Confetti
            ensureConfettiLib().then(() => {
                if (!window.confetti) return;

                const duration = 5000;
                const animationEnd = Date.now() + duration;
                const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 9999 };

                const interval = window.setInterval(function () {
                    const timeLeft = animationEnd - Date.now();

                    if (timeLeft <= 0) {
                        return clearInterval(interval);
                    }

                    const particleCount = 50 * (timeLeft / duration);

                    // Left side burst
                    window.confetti!($.extend({}, defaults, {
                        particleCount: particleCount,
                        origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 }
                    }));

                    // Right side burst
                    window.confetti!($.extend({}, defaults, {
                        particleCount: particleCount,
                        origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 }
                    }));
                }, 250);
            }).catch((err: unknown) => { console.error('Failed to load Confetti gadget:', err); });
        }
    });

})(mediaWiki, jQuery);