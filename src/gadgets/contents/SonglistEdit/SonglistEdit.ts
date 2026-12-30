// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEdit
 * Edit mode for {{SonglistTable}}. Loaded by SonglistViewSwitch on the
 * first click of Edit; exposes window.SonglistEdit.open(block, { jsonPage })
 * and requestExit(block). One session per song-list block.
 */
(function ($: any) {
    'use strict';

    const sessions: any[] = [];
    // Blocks whose Edit mode is still loading: { block, container, left, close }
    const loading: any[] = [];
    function W(): any { return window as any; }
    function S() { return W().SonglistSchema; }

    function find(block: any) {
        return sessions.filter(function (s) { return s.block === block; })[0] || null;
    }

    function findLoading(block: any) {
        return loading.filter(function (l) { return l.block === block; })[0] || null;
    }

    function namesOf(model: any) {
        const seen: Record<string, boolean> = {};
        model.list().forEach(function (r: any) {
            (Array.isArray(r.cur.featured_artists) ? r.cur.featured_artists : []).forEach(function (a: any) { seen[String(a)] = true; });
        });
        return Object.keys(seen).sort();
    }

    function revalidate(model: any) {
        model.list().forEach(function (r: any) {
            const fields = r.isNew ? Object.keys(r.cur) : model.changedFields(r.key);
            fields.forEach(function (f: string) { W().SonglistEditCommit.check(model, r.key, f); });
        });
    }

    function teardown(s: any) {
        if (!s) return;
        s.saver.cancel();
        s.unsub();
        window.removeEventListener('beforeunload', s.onUnload);
        W().SonglistEditPanel.close();
        s.container.remove();
        sessions.splice(sessions.indexOf(s), 1);
    }

    function restoreDraft(s: any, l: any): Promise<void> {
        const Draft = W().SonglistEditDraft;
        const Api = W().SonglistCRUDApi;
        const loaded = Draft.load(s.jsonPage, S());
        if (loaded.bad) {
            Draft.clear(s.jsonPage);
            Api.toast('A saved draft for this list could not be read and was dropped.', 'error', 8000);
        }
        if (!loaded.draft) return Promise.resolve();
        const d = loaded.draft;
        const n = d.changed.length + d.added.length;
        return W().SonglistEditDialog.open({
            title: 'Unsaved draft',
            body: 'You have ' + n + ' unsaved change(s) to this list from an earlier visit.',
            buttons: [{ id: 'discard', label: 'Discard', danger: true }, { id: 'restore', label: 'Restore', primary: true }],
            cancelId: 'restore',
            onReady: function (h: any) { l.close = h.close; },
        }).then(function (choice: string) {
            if (l.left) return;   // the draft stays for next time
            if (choice === 'discard') { Draft.clear(s.jsonPage); return; }
            const lost = s.model.applyDraft(d);
            revalidate(s.model);
            if (lost.length) {
                Api.toast(lost.length + ' changed song(s) in your draft are no longer in the list and were left out.', 'error', 8000);
            }
        });
    }

    function start(l: any, jsonPage: string, res: any) {
        const block = l.block;
        const container = l.container;
        const Api = W().SonglistCRUDApi;
        const model = W().SonglistEditModel.createModel(res.songs);
        const s: any = { block: block, container: container, jsonPage: jsonPage, model: model, baseTimestamp: res.timestamp };
        return restoreDraft(s, l).then(function () {
            if (l.left) return;
            sessions.push(s);
            s.grid = W().SonglistEditGrid.createGrid(container, {
                model: model,
                years: W().SonglistToolbar.yearsOf(res.songs),
                names: namesOf(model),
                blockers: function () { return W().SonglistEditCommit.blockers(model); },
                notify: function (msg: string) { Api.toast(msg, 'info', 5000); },
                onAction: function (action: string, key?: string, field?: string) { onAction(s, action, key, field); },
            });
            s.saver = W().SonglistEditDraft.createSaver(jsonPage,
                function () { return model.toDraft(s.baseTimestamp); },
                function (ok: boolean) { s.grid.setDraftState(ok); }, 500);
            s.unsub = model.on(function () { s.saver.schedule(); });
            s.onUnload = function (e: any) {
                if (model.isDirty()) { e.preventDefault(); e.returnValue = ''; }
            };
            window.addEventListener('beforeunload', s.onUnload);
        });
    }

    function open(block: any, opts: any): Promise<void> {
        if (find(block)) return Promise.resolve();
        const already = findLoading(block);
        if (already) return already.done;
        const Api = W().SonglistCRUDApi;
        let container = block.querySelector('.songlist-view-edit');
        if (!container) {
            container = document.createElement('div');
            container.className = 'songlist-view-edit';
            block.appendChild(container);
        }
        container.textContent = 'Loading…';
        const l: any = { block: block, container: container, left: false, close: null };
        function over() {
            const i = loading.indexOf(l);
            if (i !== -1) loading.splice(i, 1);
        }
        loading.push(l);
        l.done = Promise.resolve(Api.readJson(opts.jsonPage)).then(function (res: any) {
            return l.left ? undefined : start(l, opts.jsonPage, res);
        }, function (code: any) {
            if (l.left) return;
            container.remove();
            Api.toast(Api.apiErrorMessage(code, null, 'Could not load the song list'), 'error', 8000);
            throw new Error('SonglistEdit: load failed');
        }).then(over, function (err: any) { over(); throw err; });
        return l.done;
    }

    // Leaving before Edit mode is up: nothing has been edited yet, so just stop.
    function abandon(l: any) {
        l.left = true;
        loading.splice(loading.indexOf(l), 1);
        if (l.close) l.close('restore');
        l.container.remove();
    }

    function reload(s: any) {
        const block = s.block;
        const jsonPage = s.jsonPage;
        teardown(s);
        return open(block, { jsonPage: jsonPage });
    }

    function review(s: any) {
        const C = W().SonglistEditCommit;
        let handle: any = null;
        const body = C.reviewBody(s.model, function (key: string, field: string) {
            if (handle) handle.close('jump');
            s.grid.focusCell(key, field, false);
        });
        const blocked = C.blockers(s.model).length > 0;
        W().SonglistEditDialog.open({
            title: 'Review changes',
            body: body,
            buttons: [{ id: 'close', label: 'Close' }, { id: 'commit', label: 'Commit', primary: true, disabled: blocked }],
            cancelId: 'close',
            onReady: function (h: any) { handle = h; },
        }).then(function (choice: string) {
            if (choice === 'commit') commit(s, {}, true);
        });
    }

    function resolveConflicts(s: any, conflicts: any[], choices: any, reopen: boolean): Promise<boolean> {
        const ch = Object.assign({}, choices);
        let handle: any = null;
        const body = W().SonglistEditCommit.conflictBody(conflicts, ch, function () {
            if (handle) {
                handle.footer.querySelector('[data-id="commit"]').disabled =
                    !conflicts.every(function (c: any) { return !!ch[c.id]; });
            }
        });
        return W().SonglistEditDialog.open({
            title: 'Someone else changed this list',
            body: body,
            buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'commit', label: 'Commit', primary: true, disabled: true }],
            cancelId: 'cancel',
            onReady: function (h: any) { handle = h; },
        }).then(function (choice: string) {
            return choice === 'commit' ? commit(s, ch, reopen) : false;
        });
    }

    function setSaving(s: any, on: boolean) {
        s.saving = on;
        s.grid.setSaving(on);
    }

    function commit(s: any, choices: any, reopen: boolean): Promise<boolean> {
        const C = W().SonglistEditCommit;
        const Api = W().SonglistCRUDApi;
        if (s.saving) return Promise.resolve(false);
        s.grid.finishEdit(true);
        if (C.blockers(s.model).length) { review(s); return Promise.resolve(false); }
        s.saver.flush();
        W().SonglistEditPanel.close();
        setSaving(s, true);
        return C.run({ model: s.model, jsonPage: s.jsonPage, choices: choices }).then(null, function (err: any) {
            return { status: 'error', message: Api.apiErrorMessage(err, null, 'Commit failed') };
        }).then(function (res: any) {
            if (res.status !== 'saved') setSaving(s, false);
            if (res.status === 'conflicts') return resolveConflicts(s, res.conflicts, choices, reopen);
            if (res.status === 'error') { Api.toast(res.message, 'error', 8000); return false; }
            const summary = s.model.summary().replace(/^\[SonglistCRUD\] /, '');
            W().SonglistEditDraft.clear(s.jsonPage);
            Api.toast('Saved: ' + summary, 'success', 5000);
            if (res.lostPlacements.length) {
                Api.toast(res.lostPlacements.length + ' placement(s) pointed at a song that is gone, so those songs were placed by date only.', 'error', 8000);
            }
            const table = s.block.querySelector('table.songlist-dt');
            if (table) Api.refreshTable($(table));
            if (reopen) reload(s);
            else teardown(s);
            return true;
        });
    }

    function pasteDialog(s: any) {
        const P = W().SonglistPaste;
        const el = W().SonglistEditDialog.el;
        const body = el('div', 'sle-paste');
        const ta = el('textarea', 'sle-textarea');
        ta.rows = 6;
        ta.placeholder = '# "Title" {{yt|dQw4w9WgXcQ}}{{nnd|sm12345}} {{feat|[[Artist]]}} (2020.05.05) {{Orikyoku}}';
        const help = el('div', 'sle-paste-help');
        const forms = el('ul');
        [
            ['Song lines', ' written as usual, like the example in the box. Lines copied from an old song list work.'],
            ['Spreadsheet cells', ' copied from Excel or Google Sheets: title, video links, date and so on. You can choose what each column is.'],
            ['Video links', ' from YouTube, Niconico or Bilibili. You fill in the titles afterwards.'],
        ].forEach(function (x) {
            const li = el('li');
            li.append(el('strong', null, x[0]), x[1]);
            forms.appendChild(li);
        });
        help.append(
            el('p', null, 'Adds many songs at once. Paste one song per line, in one of these forms:'),
            forms,
            el('p', null, 'Nothing is saved until you press Commit, so you can check and fix the new rows first.'));
        ta.setAttribute('aria-label', 'Rows to paste');
        const map = el('div', 'sle-paste-map');
        const info = el('p', 'sle-paste-info');
        body.append(help, ta, map, info);
        let parsed: any = { columns: [], rows: [] };
        let built: any = { entries: [], errors: [], duplicates: [] };
        let handle: any = null;
        const existing = s.model.list().filter(function (r: any) { return !r.deleted; }).map(function (r: any) { return r.cur; });

        function rebuild() {
            built = P.build(parsed.rows, parsed.columns, existing, parsed.songs);
            const skipped = parsed.skipped || [];
            info.textContent = built.entries.length + ' row(s) · ' + built.duplicates.length +
                ' look like songs already in the list · ' + built.errors.length + ' problem(s) to fix after adding' +
                (skipped.length ? ' · ' + skipped.length + ' line(s) left out because they don’t look like songs, such as: ' + skipped[0].slice(0, 80) : '');
            if (handle) {
                handle.footer.querySelector('[data-id="add"]').disabled = built.entries.length === 0;
                const skip = handle.footer.querySelector('[data-id="skip"]');
                skip.hidden = built.duplicates.length === 0;
            }
        }
        function drawMap() {
            map.textContent = '';
            parsed.columns.forEach(function (field: string, i: number) {
                const sel = el('select', 'sle-input');
                sel.setAttribute('aria-label', 'Column ' + (i + 1));
                P.FIELD_CHOICES.forEach(function (f: string) {
                    const o = el('option', null, f === 'ignore' ? 'Ignore' : S().BY_KEY[f].label);
                    o.value = f;
                    sel.appendChild(o);
                });
                sel.value = field;
                sel.addEventListener('change', function () { parsed.columns[i] = sel.value; rebuild(); });
                map.appendChild(sel);
            });
        }
        ta.addEventListener('input', function () { parsed = P.parse(ta.value); drawMap(); rebuild(); });

        W().SonglistEditDialog.open({
            title: 'Paste rows',
            body: body,
            buttons: [
                { id: 'cancel', label: 'Cancel' },
                { id: 'skip', label: 'Add, skipping duplicates' },
                { id: 'add', label: 'Add all', primary: true, disabled: true },
            ],
            cancelId: 'cancel',
            onReady: function (h: any) { handle = h; rebuild(); ta.focus(); },
        }).then(function (choice: string) {
            if (choice !== 'add' && choice !== 'skip') return;
            const entries = built.entries.filter(function (_e: any, i: number) {
                return choice === 'add' || built.duplicates.indexOf(i) === -1;
            });
            const keys = s.grid.addRows(entries);
            keys.forEach(function (k: string) {
                Object.keys(s.model.get(k).cur).forEach(function (f: string) { W().SonglistEditCommit.check(s.model, k, f); });
                s.grid.refreshRow(k);
            });
        });
    }

    function onAction(s: any, action: string, key?: string, field?: string) {
        if (action === 'details' && key) {
            W().SonglistEditPanel.open({
                model: s.model,
                key: key,
                focus: field,
                setValue: s.grid.setValue,
                onChange: function (k: string) { s.grid.refreshRow(k); },
                onRevert: function (k: string) { s.model.revertRow(k); s.grid.refreshRow(k); },
                onDelete: function (k: string) { s.model.remove(k); s.grid.refreshRow(k); },
            });
        } else if (action === 'paste') {
            pasteDialog(s);
        } else if (action === 'review') {
            review(s);
        } else if (action === 'commit') {
            commit(s, {}, true);
        } else if (action === 'discard') {
            W().SonglistEditDialog.open({
                title: 'Discard changes?',
                body: 'All unsaved changes to this list will be lost. This cannot be undone.',
                buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'discard', label: 'Discard', danger: true, primary: true }],
                cancelId: 'cancel',
            }).then(function (choice: string) {
                if (choice !== 'discard') return;
                const jsonPage = s.jsonPage;
                reload(s);
                W().SonglistEditDraft.clear(jsonPage);
            });
        }
    }

    function requestExit(block: any): Promise<boolean> {
        const l = findLoading(block);
        if (l) abandon(l);
        const s = find(block);
        if (!s) return Promise.resolve(true);
        if (s.saving) {
            W().SonglistCRUDApi.toast('Still saving. Try again in a moment.', 'info', 5000);
            return Promise.resolve(false);
        }
        s.grid.finishEdit(true);
        if (!s.model.isDirty()) { teardown(s); return Promise.resolve(true); }
        return W().SonglistEditDialog.open({
            title: 'Leave Edit mode?',
            body: 'You have unsaved changes to this list.',
            buttons: [
                { id: 'cancel', label: 'Stay' },
                { id: 'discard', label: 'Discard', danger: true },
                { id: 'keep', label: 'Keep draft' },
                { id: 'commit', label: 'Commit', primary: true },
            ],
            cancelId: 'cancel',
        }).then(function (choice: string) {
            if (choice === 'cancel') return false;
            if (choice === 'discard') { const p = s.jsonPage; teardown(s); W().SonglistEditDraft.clear(p); return true; }
            if (choice === 'keep') { s.saver.flush(); teardown(s); return true; }
            return commit(s, {}, false);
        });
    }

    W().SonglistEdit = { open: open, requestExit: requestExit };
})(jQuery);

export {};
