// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditDialog
 * A small modal: title, body (text or a node), and buttons. Resolves with
 * the id of the button pressed, or opts.cancelId on Escape.
 * opts.onReady receives { dialog, footer, close(id) }.
 */
(function (root: any) {
    'use strict';

    function el(tag: string, cls?: string | null, text?: string | null): any {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }

    function open(opts: any): Promise<string> {
        return new Promise(function (resolve) {
            const prev: any = document.activeElement;
            const overlay = el('div', 'sle-overlay');
            overlay.setAttribute('role', 'presentation');
            const dlg = el('div', 'sle-dialog');
            dlg.setAttribute('role', 'dialog');
            dlg.setAttribute('aria-modal', 'true');
            dlg.setAttribute('aria-label', opts.title);
            dlg.appendChild(el('h3', 'sle-dialog-title', opts.title));
            const body = el('div', 'sle-dialog-body');
            if (typeof opts.body === 'string') body.textContent = opts.body;
            else if (opts.body) body.appendChild(opts.body);
            dlg.appendChild(body);
            const foot = el('div', 'sle-dialog-foot');

            let closed = false;
            function done(id: string) {
                if (closed) return;
                closed = true;
                document.removeEventListener('keydown', onKey, true);
                overlay.remove();
                if (prev && prev.focus) prev.focus();
                resolve(id);
            }
            function onKey(e: any) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    done(opts.cancelId || 'cancel');
                }
            }

            (opts.buttons || []).forEach(function (b: any) {
                const btn = el('button', 'sle-btn' + (b.primary ? ' sle-btn--primary' : '') + (b.danger ? ' sle-btn--danger' : ''), b.label);
                btn.type = 'button';
                btn.dataset.id = b.id;
                if (b.disabled) btn.disabled = true;
                btn.addEventListener('click', function () { done(b.id); });
                foot.appendChild(btn);
            });
            dlg.appendChild(foot);
            overlay.appendChild(dlg);
            document.body.appendChild(overlay);
            document.addEventListener('keydown', onKey, true);
            const first = foot.querySelector('.sle-btn--primary:not([disabled])') || foot.querySelector('button');
            if (first) first.focus();
            if (opts.onReady) opts.onReady({ dialog: dlg, footer: foot, close: done });
        });
    }

    root.SonglistEditDialog = { open: open, el: el };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
