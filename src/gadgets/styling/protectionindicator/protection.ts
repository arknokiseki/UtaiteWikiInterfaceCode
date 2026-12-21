/** The parts of ProtectionIndicator that need no page. Pure: no `mw`, no DOM. */

/**
 * Whether a page can have a protection worth asking the API about, from the config
 * the page already carries. Cascading protection isn't in wgRestriction*; it reaches
 * the templates and modules a protected page is built from, so those are always asked.
 */
export function mayBeProtected(config: Record<string, unknown>, namespace: number): boolean {
    if (namespace === 10 || namespace === 828) return true;
    return Object.keys(config).some(key =>
        key.indexOf('wgRestriction') === 0 && Array.isArray(config[key]) && (config[key] as unknown[]).length > 0);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];

export function formatTime(date: Date): string {
    const two = (n: number): string => ('0' + n).slice(-2);
    return two(date.getHours()) + ':' + two(date.getMinutes()) + ', '
        + date.getDate() + ' ' + MONTHS[date.getMonth()] + ' ' + date.getFullYear();
}

export function formatExpiry(expiry: string): string {
    if (!expiry || expiry === 'infinity' || expiry === 'infinite') return 'infinite';
    const date = new Date(expiry);
    return isNaN(date.getTime()) ? expiry : formatTime(date);
}

/** The user in the protection log; the API leaves the name out when it is hidden. */
export function userLink(user: string | undefined, getUrl: (title: string) => string, escape: (s: string) => string): string {
    if (!user) return '(username hidden)';
    return '<a href="' + escape(getUrl('User:' + user)) + '">' + escape(user) + '</a>';
}
