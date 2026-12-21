// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditPanel
 * Side panel for one song's less common fields, its placement among songs
 * of the same day, and Revert / Delete. Edits go through ctx.setValue, so
 * they land in the same draft as the grid's.
 */
(function (root: any) {
    'use strict';

    const PANEL = ['bilibili_id', 'title_translation', 'title_note', 'version', 'youtube_timestamp',
        'status', 'is_original', 'is_self_cover', 'notes', 'orikyoku_with', 'other_services',
        'deleted_sites', 'privated_sites'];
    const SITES = [['yt', 'YouTube'], ['nnd', 'NicoNico'], ['bb', 'Bilibili']];

    function S() { return root.SonglistSchema; }
    function el(tag: string, cls?: string | null, text?: string | null): any {
        return root.SonglistEditDialog.el(tag, cls, text);
    }

    let current: any = null;

    function close() {
        if (current) { current.remove(); current = null; }
    }

    function ensureStatusList() {
        if (document.getElementById('sle-status')) return;
        const dl = el('datalist');
        dl.id = 'sle-status';
        S().STATUS_SUGGESTIONS.forEach(function (v: string) {
            const o = el('option');
            o.value = v;
            dl.appendChild(o);
        });
        document.body.appendChild(dl);
    }

    function fieldRow(ctx: any, key: string) {
        const f = S().BY_KEY[key];
        const v = ctx.model.get(ctx.key).cur[key];
        const wrap = el('div', 'sle-field');
        wrap.dataset.field = key;
        wrap.appendChild(el('span', 'sle-field-label', f.label));
        const msg = el('span', 'sle-field-error');
        function showError() {
            const err = ctx.model.errorOf(ctx.key, key);
            msg.textContent = err ? err.message : '';
        }
        function commit(value: any) {
            ctx.setValue(ctx.key, key, value);
            ctx.onChange(ctx.key);
            showError();
        }

        let input: any;
        if (f.type === 'bool') {
            input = el('input');
            input.type = 'checkbox';
            input.checked = !!v;
            input.addEventListener('change', function () { commit(input.checked); });
        } else if (f.type === 'sites') {
            input = el('span', 'sle-sites');
            SITES.forEach(function (s) {
                const l = el('label');
                const cb = el('input');
                cb.type = 'checkbox';
                cb.value = s[0];
                cb.checked = Array.isArray(v) && v.indexOf(s[0]) !== -1;
                l.append(cb, document.createTextNode(' ' + s[1]));
                input.appendChild(l);
            });
            input.addEventListener('change', function () {
                commit(Array.prototype.filter.call(input.querySelectorAll('input'), function (c: any) { return c.checked; })
                    .map(function (c: any) { return c.value; }));
            });
        } else if (f.type === 'list' || f.type === 'services') {
            input = el('textarea', 'sle-textarea');
            input.rows = 3;
            input.value = f.type === 'services'
                ? (Array.isArray(v) ? v : []).map(function (s: any) { return (s.service_name || '') + ' ' + (s.video_link || ''); }).join('\n')
                : (Array.isArray(v) ? v : []).join('\n');
            input.placeholder = f.type === 'services' ? 'one per line: soundcloud https://…' : 'one per line';
            input.addEventListener('change', function () {
                const lines = input.value.split(/\r?\n/).map(function (l: string) { return l.trim(); }).filter(Boolean);
                commit(f.type === 'services'
                    ? lines.map(function (l: string) {
                        const i = l.search(/\s/);
                        return i === -1 ? { service_name: l, video_link: '' } : { service_name: l.slice(0, i), video_link: l.slice(i).trim() };
                    })
                    : lines);
            });
        } else {
            input = el('input', 'sle-input');
            input.type = 'text';
            input.value = v === null || v === undefined ? '' : String(v);
            if (key === 'status') { ensureStatusList(); input.setAttribute('list', 'sle-status'); }
            input.addEventListener('change', function () {
                const t = input.value.trim();
                if (f.type === 'id') {
                    const x = t ? root.SonglistPaste.extractId(t) : null;
                    commit(t === '' ? null : (x && x.field === key ? x.id : t));
                } else if (key === 'status') {
                    commit(t);
                } else {
                    commit(t === '' ? null : (f.type === 'int' ? t : input.value));
                }
            });
        }
        input.setAttribute('aria-label', f.label);
        wrap.append(input, msg);
        showError();
        return wrap;
    }

    function placementRow(ctx: any) {
        const Api = root.SonglistCRUDApi;
        const r = ctx.model.get(ctx.key);
        const day = S().dateSortKey(r.cur);
        const wrap = el('div', 'sle-field');
        wrap.dataset.field = 'placement';
        wrap.appendChild(el('span', 'sle-field-label', 'Placement'));
        const sel = el('select', 'sle-input');
        sel.setAttribute('aria-label', 'Placement');
        const keep = el('option', null, 'Keep the current order');
        keep.value = '';
        const first = el('option', null, 'First of the day');
        first.value = Api.PLACE_FIRST;
        sel.append(keep, first);
        ctx.model.list().forEach(function (o: any) {
            if (o.key === ctx.key || o.deleted || S().dateSortKey(o.cur) !== day) return;
            const opt = el('option', null, 'After: ' + String(o.cur.title || '(untitled)'));
            opt.value = Api.identity(o.cur);
            sel.appendChild(opt);
        });
        sel.value = ctx.model.placements()[ctx.key] || '';
        sel.disabled = day === '9999-12-31';
        sel.addEventListener('change', function () {
            ctx.model.setPlacement(ctx.key, sel.value || null);
            ctx.onChange(ctx.key);
        });
        wrap.appendChild(sel);
        return wrap;
    }

    function open(ctx: any) {
        close();
        const r = ctx.model.get(ctx.key);
        if (!r) return;
        const panel = el('aside', 'sle-panel');
        panel.setAttribute('aria-label', 'Song details');
        const head = el('div', 'sle-panel-head');
        head.appendChild(el('b', null, String(r.cur.title || '(untitled)')));
        const x = el('button', 'sle-panel-close', '×');
        x.type = 'button';
        x.setAttribute('aria-label', 'Close details');
        x.addEventListener('click', close);
        head.appendChild(x);
        panel.appendChild(head);
        PANEL.forEach(function (key) { panel.appendChild(fieldRow(ctx, key)); });
        panel.appendChild(placementRow(ctx));
        const actions = el('div', 'sle-panel-actions');
        const rev = el('button', 'sle-btn', 'Revert row');
        rev.type = 'button';
        rev.addEventListener('click', function () { ctx.onRevert(ctx.key); close(); });
        const del = el('button', 'sle-btn sle-btn--danger', 'Delete row');
        del.type = 'button';
        del.addEventListener('click', function () { ctx.onDelete(ctx.key); close(); });
        actions.append(rev, del);
        panel.appendChild(actions);
        panel.addEventListener('keydown', function (e: any) { if (e.key === 'Escape') close(); });
        document.body.appendChild(panel);
        current = panel;
        const at = ctx.focus ? panel.querySelector('.sle-field[data-field="' + ctx.focus + '"]') : null;
        const firstInput = (at || panel).querySelector('input, textarea, select');
        if (firstInput) firstInput.focus();
    }

    root.SonglistEditPanel = { open: open, close: close };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
