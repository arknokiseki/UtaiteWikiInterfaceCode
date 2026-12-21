/**
 * Where a wiki link goes inside the installed app. The app's service worker lives
 * under /w/ and only handles pages there, so /wiki/Page opens as /w/index.php?title=Page.
 * Null for links that should behave as usual.
 */
export function inAppUrl(href: string, scriptPath: string, origin: string): string | null {
    let url: URL;
    try {
        url = new URL(href, origin + scriptPath + '/index.php');
    } catch (e) {
        return null;
    }
    if (url.origin !== origin || url.pathname.indexOf('/wiki/') !== 0) return null;
    const title = url.pathname.slice('/wiki/'.length).replace(/&/g, '%26').replace(/\+/g, '%2B');
    return scriptPath + '/index.php?title=' + title + url.search.replace('?', '&') + url.hash;
}
