// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditGrid
 * The Edit-mode grid: toolbar, bulk bar, table and commit bar.
 *
 * Cells are plain text until focused; only the focused cell becomes an
 * input. A cell edit repaints that cell only. Filters and sort are applied
 * again only when the editor uses a filter, the search or a column header,
 * so rows never move or vanish while someone types.
 */
(function (root: any) {
    'use strict';

    const GRID = [
        { key: 'title', label: 'Title', kind: 'wikitext' },
        { key: 'youtube_id', label: 'YouTube', kind: 'id' },
        { key: 'niconico_id', label: 'NicoNico', kind: 'id' },
        { key: 'song_type', label: 'Type', kind: 'enum' },
        { key: 'featured_artists', label: 'Featured', kind: 'chips' },
        { key: 'upload_date', label: 'Date', kind: 'date' },
    ];
    const FIELD: Record<string, any> = {};
    GRID.forEach(function (f) { FIELD[f.key] = f; });
    const SITE_ID: Record<string, string> = { yt: 'youtube_id', nnd: 'niconico_id', bb: 'bilibili_id' };
    const SITES = [['yt', 'YouTube'], ['nnd', 'NicoNico'], ['bb', 'Bilibili']];
    const SORTABLE: Record<string, boolean> = { title: true, song_type: true, upload_date: true };

    function S() { return root.SonglistSchema; }
    function el(tag: string, cls?: string | null, text?: string | null): any {
        return root.SonglistEditDialog.el(tag, cls, text);
    }
    function option(value: string, text: string) {
        const o = el('option', null, text);
        o.value = value;
        return o;
    }

    function today() {
        const d = new Date();
        const p = function (n: number) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }

    function renderDisplay(span: any, f: any, value: any) {
        span.textContent = '';
        if (f.kind === 'wikitext') {
            // parseWikiMarkup escapes every plain slice and allows only http(s) links.
            span.innerHTML = root.SonglistRenderer.parseWikiMarkup(String(value || ''));
            return;
        }
        if (f.kind === 'chips') {
            (Array.isArray(value) ? value : []).forEach(function (a: any) {
                const c = el('span', 'sle-chip');
                c.innerHTML = root.SonglistRenderer.parseWikiMarkup(String(a));
                span.appendChild(c);
            });
            return;
        }
        span.textContent = value === null || value === undefined ? '' : String(value);
    }

    function textEditor(value: any) {
        const input = el('input', 'sle-input');
        input.type = 'text';
        input.value = value === null || value === undefined ? '' : String(value);
        return { root: input, focus: function () { input.focus(); }, getValue: function () { return input.value; } };
    }

    function enumEditor(value: any) {
        const select = el('select', 'sle-input');
        S().SONG_TYPE_ENUM.forEach(function (v: string) { select.appendChild(option(v, v)); });
        select.value = value || 'cover';
        return { root: select, focus: function () { select.focus(); }, getValue: function () { return select.value; } };
    }

    function chipEditor(values: any) {
        const box = el('div', 'sle-chips-edit');
        const list: string[] = (Array.isArray(values) ? values : []).map(String);
        const input = el('input', 'sle-input sle-chips-input');
        input.type = 'text';
        input.setAttribute('list', 'sle-names');
        input.setAttribute('aria-label', 'Add featured artist');
        box.appendChild(input);
        function paint() {
            Array.prototype.slice.call(box.querySelectorAll('.sle-chip')).forEach(function (c: any) { c.remove(); });
            list.forEach(function (v, i) {
                const c = el('span', 'sle-chip', v);   // raw wikitext while editing
                const x = el('button', 'sle-chip-x', '×');
                x.type = 'button';
                x.setAttribute('aria-label', 'Remove ' + v);
                x.addEventListener('mousedown', function (e: any) {
                    e.preventDefault();   // keep focus inside the editor
                    list.splice(i, 1);
                    paint();
                    input.focus();
                });
                c.appendChild(x);
                box.insertBefore(c, input);
            });
        }
        input.addEventListener('keydown', function (e: any) {
            if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) {
                e.preventDefault();
                e.stopPropagation();
                list.push(input.value.trim());
                input.value = '';
                paint();
            } else if (e.key === 'Backspace' && !input.value && list.length) {
                list.pop();
                paint();
            }
        });
        paint();
        return {
            root: box,
            focus: function () { input.focus(); },
            getValue: function () {
                const extra = input.value.trim();
                return extra ? list.concat([extra]) : list.slice();
            },
        };
    }

    function normalize(f: any, raw: any) {
        if (f.kind === 'chips' || f.kind === 'enum') return raw;
        const s = String(raw);
        if (f.kind === 'id') {
            const t = s.trim();
            if (!t) return null;
            const x = root.SonglistPaste.extractId(t);
            return x && x.field === f.key ? x.id : t;
        }
        if (f.kind === 'wikitext') return s.trim() ? s : null;
        return s.trim();
    }

    function createGrid(container: any, ctx: any) {
        const model = ctx.model;
        const T = root.SonglistToolbar;
        const view = { q: '', type: 'all', year: 'all', sort: 'index', dir: 1 };
        const selected: Record<string, boolean> = {};
        let visible: Record<string, boolean> = {};
        let editing: any = null;
        let quiet = false;
        let draftOk = true;
        let saving = false;
        let searchTimer: any = null;

        // ── toolbar ───────────────────────────────────────────────────
        const toolbar = el('div', 'sle-toolbar');
        const search = el('input', 'sltb-search');
        search.type = 'search';
        search.placeholder = 'Search songs';
        search.setAttribute('aria-label', 'Search songs');
        const chips = el('div', 'sltb-types');
        chips.setAttribute('role', 'radiogroup');
        chips.setAttribute('aria-label', 'Song type');
        T.TYPES.forEach(function (t: string[]) {
            const b = el('button', 'sltb-chip', t[1]);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.dataset.type = t[0];
            chips.appendChild(b);
        });
        const year = el('select', 'sltb-year');
        year.setAttribute('aria-label', 'Year');
        year.appendChild(option('all', 'All years'));
        ctx.years.forEach(function (y: string) { year.appendChild(option(y, y)); });
        const addBtn = el('button', 'sle-btn sle-btn-add', '+ Add row');
        addBtn.type = 'button';
        const pasteBtn = el('button', 'sle-btn', 'Paste rows');
        pasteBtn.type = 'button';
        const count = el('span', 'sle-count');
        toolbar.append(search, chips, year, addBtn, pasteBtn, count);

        // ── bulk bar ──────────────────────────────────────────────────
        const bulk = el('div', 'sle-bulk');
        bulk.hidden = true;
        const bulkCount = el('b');
        function bulkSelect(label: string, action: string, opts: string[][]) {
            const s = el('select', 'sle-bulk-select');
            s.dataset.action = action;
            s.setAttribute('aria-label', label);
            s.appendChild(option('', label));
            opts.forEach(function (o) { s.appendChild(option(o[0], o[1])); });
            return s;
        }
        const delBtn = el('button', 'sle-btn sle-btn--danger', 'Delete rows');
        delBtn.type = 'button';
        bulk.append(bulkCount,
            bulkSelect('Mark deleted on…', 'deleted', SITES),
            bulkSelect('Mark privated on…', 'privated', SITES),
            bulkSelect('Set type…', 'type', S().SONG_TYPE_ENUM.map(function (v: string) { return [v, v]; })),
            delBtn);

        const names = el('datalist');
        names.id = 'sle-names';
        ctx.names.forEach(function (n: string) { names.appendChild(option(n, n)); });

        // ── table ─────────────────────────────────────────────────────
        const table = el('table', 'sle-grid');
        const thead = el('thead');
        const htr = el('tr');
        const allBox = el('input');
        allBox.type = 'checkbox';
        allBox.setAttribute('aria-label', 'Select all visible rows');
        const thSel = el('th', 'sle-sel');
        thSel.appendChild(allBox);
        htr.appendChild(thSel);
        htr.appendChild(sortHeader('index', 'No.'));
        htr.lastChild.classList.add('sle-col-no');
        GRID.forEach(function (f) {
            const th = SORTABLE[f.key] ? sortHeader(f.key, f.label) : el('th', null, f.label);
            th.classList.add('sle-col-' + f.key);   // fixed layout takes column widths from these
            htr.appendChild(th);
        });
        htr.appendChild(el('th', 'sle-more'));
        thead.appendChild(htr);
        const tbody = el('tbody');
        table.append(thead, tbody);

        function sortHeader(key: string, label: string) {
            const th = el('th');
            const b = el('button', 'sle-sort', label);
            b.type = 'button';
            b.dataset.sort = key;
            th.appendChild(b);
            return th;
        }

        // ── commit bar ────────────────────────────────────────────────
        const bar = el('div', 'sle-commitbar');
        bar.hidden = true;
        const barText = el('span', 'sle-commitbar-text');
        const showAll = el('button', 'sle-link', 'Show all');
        showAll.type = 'button';
        showAll.hidden = true;
        const summary = el('input', 'sle-input sle-summary');
        summary.type = 'text';
        summary.maxLength = root.SonglistEditModel.SUMMARY_MAX;
        summary.title = 'Edit summary';
        summary.setAttribute('aria-label', 'Edit summary');
        let shownSummary = '';   // the default last put in the box
        const discardBtn = el('button', 'sle-btn', 'Discard');
        discardBtn.type = 'button';
        const reviewBtn = el('button', 'sle-btn', 'Review');
        reviewBtn.type = 'button';
        const commitBtn = el('button', 'sle-btn sle-btn--primary', 'Commit');
        commitBtn.type = 'button';
        bar.append(barText, showAll, summary, discardBtn, reviewBtn, commitBtn);

        container.textContent = '';
        const scroller = el('div', 'sle-grid-scroll');   // sideways scroll when the space beside the infobox is narrow
        scroller.appendChild(table);
        // Shown under the header when there is no row to draw. Same wording as Table view.
        const empty = el('div', 'sle-empty');
        const emptyText = el('span');
        const clearBtn = el('button', 'sle-link', 'Clear filters');
        clearBtn.type = 'button';
        empty.append(emptyText, clearBtn);
        container.append(toolbar, bulk, names, scroller, empty, bar);

        // ── rows ──────────────────────────────────────────────────────
        function sortKey(r: any): any {
            if (view.sort === 'index') return r.index;
            if (view.sort === 'upload_date') return S().dateSortKey(r.cur);
            const v = r.cur[view.sort];
            return v === null || v === undefined ? '' : String(v).toLowerCase();
        }

        function visibleRows() {
            const q = view.q.trim().toLowerCase();
            const rows = model.list().filter(function (r: any) {
                if (r.isNew) return true;
                if (!T.matchesType(r.cur, view.type)) return false;
                if (view.year !== 'all' && T.yearOf(r.cur) !== view.year) return false;
                if (q) {
                    const hay = Object.keys(r.cur).map(function (k) { return JSON.stringify(r.cur[k]); }).join(' ').toLowerCase();
                    if (hay.indexOf(q) === -1) return false;
                }
                return true;
            });
            if (view.sort === 'index' && view.dir === 1) return rows;
            const fresh = rows.filter(function (r: any) { return r.isNew; });
            const old = rows.filter(function (r: any) { return !r.isNew; });
            old.sort(function (a: any, b: any) {
                const ka = sortKey(a);
                const kb = sortKey(b);
                return (ka < kb ? -1 : ka > kb ? 1 : a.index - b.index) * view.dir;
            });
            return fresh.concat(old);
        }

        function paintCell(td: any, r: any) {
            const f = FIELD[td.dataset.field];
            renderDisplay(td.querySelector('.sle-cell'), f, r.cur[f.key]);
            const err = model.errorOf(r.key, f.key);
            td.classList.toggle('sle-td--error', !!err && err.level === 'error');
            td.classList.toggle('sle-td--warn', !!err && err.level === 'warning');
            td.classList.toggle('sle-td--changed', model.changedFields(r.key).indexOf(f.key) !== -1);
            td.title = err ? err.message : '';
        }

        function renderRow(r: any) {
            const st = model.status(r.key);
            const tr = el('tr', 'sle-row sle-row--' + st);
            tr.dataset.key = r.key;
            const tdSel = el('td', 'sle-sel');
            const cb = el('input');
            cb.type = 'checkbox';
            cb.checked = !!selected[r.key];
            cb.setAttribute('aria-label', 'Select row');
            tdSel.appendChild(cb);
            tr.appendChild(tdSel);
            tr.appendChild(el('td', 'sle-no', r.isNew ? 'new' : String(r.index + 1)));
            GRID.forEach(function (f) {
                const td = el('td', 'sle-td');
                td.dataset.field = f.key;
                const span = el('span', 'sle-cell');
                span.tabIndex = 0;
                td.appendChild(span);
                tr.appendChild(td);
                paintCell(td, r);
            });
            const tdM = el('td', 'sle-more');
            const btn = st === 'deleted'
                ? el('button', 'sle-restore-btn', 'Restore')
                : el('button', 'sle-more-btn', '⋯');
            btn.type = 'button';
            btn.setAttribute('aria-label', st === 'deleted' ? 'Restore row' : 'Details and actions');
            tdM.appendChild(btn);
            tr.appendChild(tdM);
            return tr;
        }

        function rowEl(key: string) {
            return tbody.querySelector('tr[data-key="' + key + '"]');
        }

        function refreshRow(key: string) {
            const tr = rowEl(key);
            if (!tr) { updateBars(); return; }
            const r = model.get(key);
            if (!r) {
                tr.remove();
                delete visible[key];
                delete selected[key];
            } else {
                tr.replaceWith(renderRow(r));
            }
            updateBars();
        }

        function render() {
            if (editing) finishEdit(true);
            const rows = visibleRows();
            visible = {};
            const frag = document.createDocumentFragment();
            rows.forEach(function (r: any) { visible[r.key] = true; frag.appendChild(renderRow(r)); });
            tbody.textContent = '';
            tbody.appendChild(frag);
            // Songs already in the list; new rows show under every filter.
            const saved = function (r: any) { return !r.isNew; };
            const total = model.list().filter(saved).length;
            const shown = rows.filter(saved).length;
            count.textContent = (shown === total ? '' : shown + ' of ') + total + (total === 1 ? ' song' : ' songs');
            Array.prototype.forEach.call(chips.children, function (b: any) {
                const on = b.dataset.type === view.type;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-checked', on ? 'true' : 'false');
            });
            allBox.checked = false;
            updateBars();
        }

        function viewChanged() {
            Object.keys(selected).forEach(function (k) { delete selected[k]; });
            render();
        }

        function resetView() {
            view.q = '';
            view.type = 'all';
            view.year = 'all';
            search.value = '';
            year.value = 'all';
            viewChanged();
        }

        function addRows(entries: any[]) {
            const keys = entries.slice().reverse().map(function (e: any) { return model.addRow(e); });
            keys.forEach(function (k: string) {
                visible[k] = true;
                tbody.insertBefore(renderRow(model.get(k)), tbody.firstChild);
            });
            updateBars();
            return keys.reverse();
        }

        function setValue(key: string, field: string, v: any) {
            const r = model.get(key);
            if (!r) return;
            const probe = Object.assign({}, r.cur);
            probe[field] = v;
            const res = S().sanitizeValue(field, v, probe);
            model.set(key, field, res.error ? v : res.value);
            root.SonglistEditCommit.check(model, key, field);
        }

        // ── editing ───────────────────────────────────────────────────
        function startEdit(td: any) {
            if (editing && editing.td === td) return;
            if (editing) finishEdit(true);
            const key = td.parentElement.dataset.key;
            const r = model.get(key);
            if (!r || r.deleted) return;
            const f = FIELD[td.dataset.field];
            const value = r.cur[f.key];
            const editor = f.kind === 'enum' ? enumEditor(value) : f.kind === 'chips' ? chipEditor(value) : textEditor(value);
            const span = td.querySelector('.sle-cell');
            span.hidden = true;
            td.appendChild(editor.root);
            editing = { td: td, key: key, f: f, editor: editor, span: span, initial: JSON.stringify(editor.getValue()) };
            editor.root.addEventListener('keydown', onEditorKey);
            editor.root.addEventListener('focusout', function () {
                setTimeout(function () {
                    if (editing && editing.editor === editor && !editor.root.contains(document.activeElement)) finishEdit(true);
                }, 0);
            });
            editor.focus();
        }

        function finishEdit(commit: boolean) {
            const e = editing;
            if (!e) return;
            editing = null;
            if (commit && JSON.stringify(e.editor.getValue()) !== e.initial) {
                setValue(e.key, e.f.key, normalize(e.f, e.editor.getValue()));
            }
            e.editor.root.remove();
            e.span.hidden = false;
            const r = model.get(e.key);
            if (r) {
                paintCell(e.td, r);
                e.td.parentElement.className = 'sle-row sle-row--' + model.status(e.key);
            }
            updateBars();
        }

        function focusSpan(td: any, isQuiet: boolean) {
            const s = td && td.querySelector('.sle-cell');
            if (!s) return;
            quiet = isQuiet;
            s.focus();
            quiet = false;
        }

        function moveVertical(td: any, step: number) {
            let tr = td.parentElement;
            for (;;) {
                tr = step > 0 ? tr.nextElementSibling : tr.previousElementSibling;
                if (!tr) { focusSpan(td, true); return; }
                const next = tr.querySelector('td[data-field="' + td.dataset.field + '"]');
                if (next) { focusSpan(next, true); return; }
            }
        }

        function moveTab(td: any, step: number) {
            const cells = Array.prototype.slice.call(tbody.querySelectorAll('.sle-cell'));
            const i = cells.indexOf(td.querySelector('.sle-cell'));
            const next = cells[i + step];
            if (next) next.focus();
        }

        function onEditorKey(e: any) {
            if (!editing) return;
            const td = editing.td;
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                finishEdit(false);
                focusSpan(td, true);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                finishEdit(true);
                moveVertical(td, 1);
            } else if (e.key === 'Tab') {
                e.preventDefault();
                finishEdit(true);
                moveTab(td, e.shiftKey ? -1 : 1);
            }
        }

        function focusCell(key: string, field: string, isQuiet: boolean) {
            if (!rowEl(key)) resetView();
            const tr = rowEl(key);
            if (!tr) return;
            const td = tr.querySelector('td[data-field="' + field + '"]');
            if (td) focusSpan(td, isQuiet);
            else ctx.onAction('details', key, field);   // the field is only in the details panel
        }

        // While a commit runs nothing here can be clicked or typed in: a second
        // commit would add the new rows twice, and edits would be lost on reload.
        function setSaving(on: boolean) {
            saving = on;
            container.toggleAttribute('inert', on);
            updateBars();
        }

        // ── bars ──────────────────────────────────────────────────────
        // Keeps the default summary up to date until the editor writes their own.
        // An emptied box is only filled again once they leave it.
        function updateSummary() {
            const text = model.defaultSummary();
            const left = summary.value.trim() === '' && document.activeElement !== summary;
            summary.placeholder = text;
            if (!left && summary.value !== shownSummary) return;
            shownSummary = text;
            summary.value = text;
        }

        function updateBars() {
            const nSel = Object.keys(selected).length;
            bulk.hidden = nSel === 0;
            bulkCount.textContent = nSel + ' selected';
            const hasSongs = model.list().length > 0;
            empty.hidden = Object.keys(visible).length > 0;
            emptyText.textContent = hasSongs ? 'No matching songs' : 'No songs yet';
            clearBtn.hidden = !hasSongs;
            const c = model.counts();
            const parts = [];
            if (c.changed) parts.push(c.changed + ' changed');
            if (c.added) parts.push(c.added + ' added');
            if (c.deleted) parts.push(c.deleted + ' deleted');
            const hidden = model.list().filter(function (r: any) {
                return model.status(r.key) !== 'same' && !visible[r.key];
            }).length;
            bar.hidden = parts.length === 0;
            barText.textContent = parts.join(' · ') +
                (hidden ? ' · ' + hidden + ' hidden by the current filter' : '') +
                (draftOk ? ' · draft saved on this device' : ' · draft can\'t be saved on this device');
            showAll.hidden = hidden === 0;
            updateSummary();
            const errors = ctx.blockers().length;
            commitBtn.disabled = saving || errors > 0;
            commitBtn.textContent = saving ? 'Saving…' : 'Commit';
            commitBtn.title = errors ? errors + ' error(s) to fix first' : '';
        }

        // ── events ────────────────────────────────────────────────────
        tbody.addEventListener('focusin', function (e: any) {
            const span = e.target.closest && e.target.closest('.sle-cell');
            if (span && !quiet) startEdit(span.parentElement);
        });
        tbody.addEventListener('keydown', function (e: any) {
            const span = e.target.closest && e.target.closest('.sle-cell');
            if (span && e.key === 'Enter' && (!editing || editing.span !== span)) {
                e.preventDefault();
                startEdit(span.parentElement);
            }
        });
        tbody.addEventListener('click', function (e: any) {
            if (e.target.closest('.sle-cell a')) e.preventDefault();   // links are not followed in Edit mode
            const span = e.target.closest('.sle-cell');
            if (span && !editing) startEdit(span.parentElement);
            const more = e.target.closest('.sle-more-btn');
            if (more) ctx.onAction('details', more.closest('tr').dataset.key);
            const restore = e.target.closest('.sle-restore-btn');
            if (restore) {
                const key = restore.closest('tr').dataset.key;
                model.restore(key);
                refreshRow(key);
            }
        });
        tbody.addEventListener('change', function (e: any) {
            if (!e.target.matches('.sle-sel input')) return;
            const key = e.target.closest('tr').dataset.key;
            if (e.target.checked) selected[key] = true;
            else delete selected[key];
            updateBars();
        });
        allBox.addEventListener('change', function () {
            Object.keys(visible).forEach(function (k) {
                if (allBox.checked) selected[k] = true;
                else delete selected[k];
            });
            Array.prototype.forEach.call(tbody.querySelectorAll('.sle-sel input'), function (cb: any) { cb.checked = allBox.checked; });
            updateBars();
        });
        thead.addEventListener('click', function (e: any) {
            const b = e.target.closest('.sle-sort');
            if (!b) return;
            if (view.sort === b.dataset.sort) view.dir = -view.dir;
            else { view.sort = b.dataset.sort; view.dir = 1; }
            viewChanged();
        });
        search.addEventListener('input', function () {
            if (searchTimer) clearTimeout(searchTimer);
            searchTimer = setTimeout(function () { view.q = search.value; viewChanged(); }, 200);
        });
        chips.addEventListener('click', function (e: any) {
            const b = e.target.closest('.sltb-chip');
            if (!b) return;
            view.type = b.dataset.type;
            viewChanged();
        });
        year.addEventListener('change', function () { view.year = year.value; viewChanged(); });
        addBtn.addEventListener('click', function () {
            const k = addRows([Object.assign(S().blankEntry(), { upload_date: today() })])[0];
            focusCell(k, 'title', false);
        });
        pasteBtn.addEventListener('click', function () { ctx.onAction('paste'); });
        bulk.addEventListener('change', function (e: any) {
            const s = e.target;
            if (!s.matches('.sle-bulk-select') || !s.value) return;
            const v = s.value;
            s.value = '';
            const keys = Object.keys(selected);
            let skipped = 0;
            keys.forEach(function (k) {
                const r = model.get(k);
                if (!r) return;
                if (s.dataset.action === 'type') { setValue(k, 'song_type', v); return; }
                if (!r.cur[SITE_ID[v]]) { skipped++; return; }
                const field = s.dataset.action === 'deleted' ? 'deleted_sites' : 'privated_sites';
                const list = (Array.isArray(r.cur[field]) ? r.cur[field] : []).slice();
                if (list.indexOf(v) === -1) list.push(v);
                setValue(k, field, list);
            });
            keys.forEach(function (k) { refreshRow(k); });
            if (skipped) ctx.notify(skipped + ' selected song(s) have no link on that site and were left alone.');
        });
        delBtn.addEventListener('click', function () {
            Object.keys(selected).forEach(function (k) {
                delete selected[k];
                model.remove(k);
                refreshRow(k);
            });
        });
        showAll.addEventListener('click', resetView);
        clearBtn.addEventListener('click', function () { resetView(); search.focus(); });   // the button is gone now
        summary.addEventListener('input', function () {
            model.setSummary(summary.value === shownSummary ? '' : summary.value);
        });
        summary.addEventListener('blur', updateSummary);
        discardBtn.addEventListener('click', function () { ctx.onAction('discard'); });
        reviewBtn.addEventListener('click', function () { ctx.onAction('review'); });
        commitBtn.addEventListener('click', function () { ctx.onAction('commit'); });

        render();

        return {
            render: render,
            refreshRow: refreshRow,
            addRows: addRows,
            setValue: setValue,
            focusCell: focusCell,
            finishEdit: finishEdit,
            setSaving: setSaving,
            setDraftState: function (ok: boolean) { draftOk = ok; updateBars(); },
        };
    }

    root.SonglistEditGrid = { createGrid: createGrid, GRID: GRID };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
