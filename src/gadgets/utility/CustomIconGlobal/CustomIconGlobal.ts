/**
 * CustomIconGlobal.js
 * Generates and injects CSS masks for custom SVG icons based on MediaWiki:CustomIcon.json.
 * Caches the CSS in localStorage for 15 minutes.
 */
mw.loader.using(['mediawiki.api', 'mediawiki.util']).then(function () {
    // Count up when the styles below change, or browsers go on with the ones they saved.
    // CustomIconManager clears the same two keys after a save.
    const CACHE_KEY = 'uw_custom_icons_css_2';
    const CACHE_TIME_KEY = 'uw_custom_icons_time_2';
    const CACHE_TTL = 900000;

    const BATCH = 50; // titles per request

    // localStorage can be missing or full (private windows, blocked storage).
    function readCache(): string | null {
        try {
            const time = parseInt(localStorage.getItem(CACHE_TIME_KEY) || '', 10);
            return Date.now() - time < CACHE_TTL ? localStorage.getItem(CACHE_KEY) : null;
        } catch (e) {
            return null;
        }
    }

    function writeCache(css: string) {
        try {
            localStorage.setItem(CACHE_KEY, css);
            localStorage.setItem(CACHE_TIME_KEY, Date.now().toString());
        } catch (e) { /* the styles still work, they are just made again next time */ }
    }

    /** 'File:…' as written in the config -> image URL */
    function fetchUrls(titles: string[]): Promise<Record<string, string>> {
        const parts = [];
        for (let i = 0; i < titles.length; i += BATCH) parts.push(titles.slice(i, i + BATCH));
        const urls: Record<string, string> = Object.create(null);
        return Promise.all(parts.map(part => new mw.Api().get({
            action: 'query',
            titles: part.join('|'),
            prop: 'imageinfo',
            iiprop: 'url',
            formatversion: 2
        }).then(function (data) {
            const query = data.query || {};
            // The answer names files the wiki's way ("A b.svg" for "a_b.svg").
            const names: Record<string, string> = Object.create(null);
            (query.normalized || []).forEach((n: any) => { names[n.from] = n.to; });
            const found: Record<string, string> = Object.create(null);
            (query.pages || []).forEach(function (page: any) {
                if (page.imageinfo && page.imageinfo[0]) found[page.title] = page.imageinfo[0].url;
            });
            part.forEach(title => { urls[title] = found[names[title] || title]; });
        }))).then(() => urls);
    }

    // An icon only has the color of the text around it. TmBox (SVG by Ark) also has rings of a
    // second color: yellow on light pages, blue on dark ones, as in TmBox's own two logos.
    // They are drawn over the text color; the shape still comes from File:Tmbox.svg.
    const TMBOX_RINGS = 'M 39.6 28.5 C 38.8 25.3 40.4 19.8 44.7 21.4 C 48.1 24.1 43.6 30.6 39.6 28.5 M 41.3 26.7 C 43.2 26.5 44.2 24.8 43.6 23.1 C 41.9 23.6 41.4 25.1 41.3 26.7 Z M 43.0 29.9 C 45.1 29.6 48.0 29.6 48.9 31.9 C 51.3 36.2 49.0 41.6 45.8 44.8 C 43.3 47.4 38.1 48.4 36.0 44.9 C 34.1 39.1 37.1 32.0 43.0 29.9 M 42.2 32.3 C 39.5 33.4 38.1 36.3 37.2 38.9 C 36.3 41.4 37.6 45.6 40.9 45.1 C 46.2 44.6 49.3 38.0 47.5 33.3 C 46.3 31.7 43.9 31.5 42.2 32.3 Z M 41.3 37.2 L 42.0 36.5 C 45.3 34.6 44.9 40.0 42.6 40.7 C 40.5 41.4 40.3 38.3 41.3 37.2 Z';
    const rings = (color: string): string => '{ background-image: url("data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><path fill="' + color + '" d="' + TMBOX_RINGS + '"/></svg>') + '"); }';
    const TMBOX_CSS = `
            .uw-icon.uw-tmbox { background-position: center; background-size: contain; background-repeat: no-repeat; }
            .uw-icon.uw-tmbox ${rings('#c9a100')}
            .skin-theme-clientpref-night .uw-icon.uw-tmbox, .skin-theme-clientpref-black .uw-icon.uw-tmbox, .skin-theme-clientpref-ocean .uw-icon.uw-tmbox ${rings('#1944ff')}
            @media (prefers-color-scheme: dark) { .skin-theme-clientpref-os .uw-icon.uw-tmbox ${rings('#1944ff')} }
    `;

    function injectCSS(cssString: any) {
        const style = document.createElement('style');
        style.id = 'uw-custom-icon-styles';
        style.textContent = cssString;
        document.head.appendChild(style);
    }

    function generateAndCacheCSS(jsonData: any) {
        let css = `
            .uw-icon {
                display: inline-block;
                background-color: currentColor;
                -webkit-mask-size: contain; mask-size: contain;
                -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
                -webkit-mask-position: center; mask-position: center;
                width: 1em;   
                height: 1em;  
                vertical-align: -0.125em;
            }
            
            .uw-2xs { font-size: 0.625em; }
            .uw-xs  { font-size: 0.75em; }
            .uw-sm  { font-size: 0.875em; }
            .uw-lg  { font-size: 1.25em; }
            .uw-xl  { font-size: 1.5em; }
            .uw-2xl { font-size: 2em; }

            .uw-flip-horizontal { transform: scaleX(-1); }
            .uw-flip-vertical   { transform: scaleY(-1); }
            .uw-flip-both       { transform: scale(-1, -1); }
            .uw-rotate-90       { transform: rotate(90deg); }
            .uw-rotate-180      { transform: rotate(180deg); }
            .uw-rotate-270      { transform: rotate(270deg); }
            .uw-rotate-by       { transform: rotate(var(--uw-rotate-angle, 0deg)); }

            .uw-spin          { animation: uw-spin         var(--uw-anim-duration, 2s) var(--uw-anim-iteration, infinite) linear; }
            .uw-spin-reverse  { animation: uw-spin-reverse var(--uw-anim-duration, 2s) var(--uw-anim-iteration, infinite) linear; }
            .uw-spin-pulse    { animation: uw-spin         var(--uw-anim-duration, 1s) var(--uw-anim-iteration, infinite) steps(8); }
            .uw-beat          { animation: uw-beat         var(--uw-anim-duration, 1s) var(--uw-anim-iteration, infinite) ease-in-out; }
            .uw-beat-fade     { animation: uw-beat-fade    var(--uw-anim-duration, 1s) var(--uw-anim-iteration, infinite) ease-in-out; }
            .uw-bounce        { animation: uw-bounce       var(--uw-anim-duration, 1s) var(--uw-anim-iteration, infinite) ease-in-out; }
            .uw-fade          { animation: uw-fade         var(--uw-anim-duration, 1s) var(--uw-anim-iteration, infinite) ease-in-out; }
            .uw-flip          { animation: uw-flip         var(--uw-anim-duration, 3s) var(--uw-anim-iteration, infinite) ease-in-out; }
            .uw-shake         { animation: uw-shake        var(--uw-anim-duration, 1s) var(--uw-anim-iteration, infinite) ease-in-out; }

            @keyframes uw-spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
            @keyframes uw-spin-reverse { 0% { transform: rotate(360deg); } 100% { transform: rotate(0deg); } }
            @keyframes uw-beat { 0%, 90% { transform: scale(1); } 45% { transform: scale(1.25); } }
            @keyframes uw-beat-fade { 0%, 100% { opacity: 0.4; transform: scale(1); } 50% { opacity: 1; transform: scale(1.125); } }
            @keyframes uw-bounce { 0%, 20%, 50%, 80%, 100% { transform: translateY(0); } 40% { transform: translateY(-0.25em); } 60% { transform: translateY(-0.125em); } }
            @keyframes uw-fade { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
            @keyframes uw-flip { 50% { transform: rotate3d(0, 1, 0, -180deg); } 100% { transform: rotate3d(0, 1, 0, -360deg); } }
            @keyframes uw-shake { 0%, 100% { transform: rotate(0deg); } 20%, 60% { transform: rotate(-8deg); } 40%, 80% { transform: rotate(8deg); } }
        ` + TMBOX_CSS;

        const entries = Object.entries(jsonData && typeof jsonData === 'object' && !Array.isArray(jsonData) ? jsonData : {})
            .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '')
            .map(([name, file]) => [name.replace(/[^a-zA-Z0-9_-]/g, ''), 'File:' + file.replace(/^File:/i, '')]);
        fetchUrls(entries.map(entry => entry[1])).then(function (urls) {
            entries.forEach(function ([className, title]) {
                const url = urls[title];
                if (url) {
                    css += '.' + className + ' { -webkit-mask-image: url("' + url + '"); mask-image: url("' + url + '"); }\n';
                }
            });
            writeCache(css);
            injectCSS(css);
        }, function (err) {
            // The shared sizes and animations don't need the files. Not cached, so the
            // next page asks again.
            console.error('[CustomIconGlobal] Failed to look up the icon files:', err);
            injectCSS(css);
        });
    }

    const cachedCSS = readCache();

    if (cachedCSS) {
        injectCSS(cachedCSS);
    } else {
        new mw.Api().get({
            action: 'query',
            titles: 'MediaWiki:CustomIcon.json',
            prop: 'revisions',
            rvprop: 'content',
            rvslots: 'main',
            formatversion: 2
        }).then(data => {
            const page = data.query.pages[0];
            if (!page.missing) {
                try {
                    generateAndCacheCSS(JSON.parse(page.revisions[0].slots.main.content));
                } catch (e) {
                    console.error('[CustomIconGlobal] Failed to parse JSON:', e);
                }
            } else {
                generateAndCacheCSS({});
            }
        }).catch(err => console.error('[CustomIconGlobal] Failed to fetch JSON:', err));
    }
});

export {};
