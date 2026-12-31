/**
 * A lock next to the page title for each protection, with the details in a Codex popover.
 * The ProtectionIndicator extension draws its own locks on most pages; this covers the
 * pages it leaves out, such as the main page.
 */

import { mayBeProtected, formatExpiry, formatTime, parseProtections } from './protection.js';
import type { Protection } from './protection.js';

declare const mw: any;

interface LogEntry {
    user?: string;
    timestamp: string;
    comment?: string;
}

(function (): void {
    'use strict';

    // Cached gadgets can run before <body> exists, so nothing touches the page before this
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    function init(): void {
        if (document.body.classList.contains('mw-mf') || window.innerWidth < 768) return;

        const namespace: number = mw.config.get('wgNamespaceNumber');
        if (namespace === -1 || mw.config.get('wgAction') !== 'view') return;
        if (!mayBeProtected(mw.config.get(), namespace)) return;
        // The second one is the extension's own lock
        if (document.querySelector('.suppressProtectionIndicator, #suppressProtectionIndicator, .protectionindicator-icon')) return;

        const box = document.querySelector('.mw-indicators');
        if (!box) return;

        ask({ prop: 'info', inprop: 'protection', titles: mw.config.get('wgPageName') }).then(query => {
            parseProtections(query.pages[0].protection).forEach(protection => box.append(createLock(protection)));
        }, () => { /* no locks, then */ });
    }

    function ask(params: Record<string, unknown>): Promise<any> {
        return Promise.resolve(mw.loader.using('mediawiki.api'))
            .then(() => new mw.Api().get({ action: 'query', formatversion: 2, ...params }))
            .then((data: any) => data.query);
    }

    let log: Promise<LogEntry | null> | undefined;

    /** The newest entry in the page's protection log, asked for once. The popover does without it if that fails. */
    function lastLogEntry(): Promise<LogEntry | null> {
        log = log || ask({
            list: 'logevents', letype: 'protect', letitle: mw.config.get('wgPageName'), lelimit: 1, leprop: 'user|timestamp|comment'
        }).then(query => query.logevents[0] || null, () => null);
        return log;
    }

    function createLock(protection: Protection): HTMLElement {
        const lock = document.createElement('button');
        lock.type = 'button';
        lock.className = 'uw-lock';
        lock.title = 'Protected page - click for details';
        lock.setAttribute('aria-label', 'Protected from ' + protection.action + ', show details');
        lock.setAttribute('aria-expanded', 'false');

        let toggle: (() => void) | undefined;
        let loading = false;

        // Vue and Codex are over 100 KB, so they wait for the first click
        lock.addEventListener('click', () => {
            if (toggle) { toggle(); return; }
            if (loading) return;
            loading = true;
            Promise.all([mw.loader.using(['vue', '@wikimedia/codex', 'mediawiki.util']), lastLogEntry()]).then(([load, entry]) => {
                toggle = mountPopover(load('vue'), load('@wikimedia/codex').CdxPopover, lock, protection, entry);
                toggle();
            }).catch(e => { mw.log.warn('ProtectionIndicator: the popover did not load', e); }).then(() => { loading = false; });
        });

        return lock;
    }

    /** Returns the function that opens and closes it. */
    function mountPopover(Vue: any, CdxPopover: any, lock: HTMLElement, protection: Protection, entry: LogEntry | null): () => void {
        const h = Vue.h;
        const open = Vue.ref(false);
        const setOpen = (value: boolean): void => {
            open.value = value;
            lock.setAttribute('aria-expanded', String(value));
        };

        const app = Vue.createMwApp({
            render: () => h(CdxPopover, {
                class: 'uw-lock-popover',
                anchor: lock,
                open: open.value,
                title: protection.cascading ? 'Cascading Protection' : 'Page Protection',
                useCloseButton: true,
                placement: 'bottom-start',
                'onUpdate:open': setOpen
            }, { default: () => [...explain(h, protection), ...describeLog(h, entry)] })
        });
        app.mount(document.createElement('div'));

        return () => setOpen(!open.value);
    }

    function explain(h: any, { action, level, expiry, cascading }: Protection): unknown[] {
        const until = formatExpiry(expiry);
        const only = ['Only users with ', h('strong', level), ' rights can ' + action + ' this page'];
        if (cascading) {
            return [
                h('p', ['This page is protected from ', h('strong', action), ' because it is transcluded on a cascading protected page.']),
                h('p', [...only, '.'])
            ];
        }
        return [h('p', [
            'This page is protected from ', h('strong', action), '. ', ...only,
            ...(until === 'infinite' ? [] : [' until ', h('strong', until)]), '.'
        ])];
    }

    function describeLog(h: any, entry: LogEntry | null): unknown[] {
        // The API leaves the name out when it is hidden
        const user = entry && (entry.user ? h('a', { href: mw.util.getUrl('User:' + entry.user) }, entry.user) : '(username hidden)');
        return [h('div', { class: 'uw-lock-popover__log' }, [
            h('p', [h('strong', 'Protection log:')]),
            h('p', entry
                ? [formatTime(new Date(entry.timestamp)) + ' ', user, ...(entry.comment ? [' (', h('em', entry.comment), ')'] : [])]
                : 'No recent log entries.')
        ])];
    }
})();
