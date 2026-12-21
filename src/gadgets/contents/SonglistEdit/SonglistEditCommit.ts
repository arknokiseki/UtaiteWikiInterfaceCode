// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditCommit
 * Field checks, what blocks Commit, the Review and conflict bodies, and the
 * commit run: re-read the file, merge, normalise, write once.
 * All data reaches the DOM through textContent.
 */
(function (root: any) {
    'use strict';

    function S() { return root.SonglistSchema; }
    function el(tag: string, cls?: string | null, text?: string | null): any {
        return root.SonglistEditDialog.el(tag, cls, text);
    }

    // Video ID field -> its key in deleted_sites / privated_sites.
    const SITE_OF: Record<string, string> = { youtube_id: 'yt', niconico_id: 'nnd', bilibili_id: 'bb' };

    // Re-check one field after an edit. Only fields that differ from the
    // loaded file are checked, so old dirty values never block. A bad date
    // is only a warning. An ID also re-checks the site marks that need it.
    function check(model: any, key: string, field: string) {
        const r = model.get(key);
        if (!r) return;
        if (SITE_OF[field]) checkSiteMarks(model, key, field);
        if (!r.isNew && model.changedFields(key).indexOf(field) === -1) {
            model.setError(key, field, null);
            return;
        }
        const res = S().sanitizeValue(field, r.cur[field], r.cur);
        if (res.error) model.setError(key, field, res.error, field === 'upload_date' ? 'warning' : 'error');
        else model.setError(key, field, res.warning, 'warning');
    }

    // "Deleted on YouTube" makes no sense once the YouTube ID is cleared.
    function checkSiteMarks(model: any, key: string, idField: string) {
        const cur = model.get(key).cur;
        ['deleted_sites', 'privated_sites'].forEach(function (marks) {
            const site = SITE_OF[idField];
            const marked = Array.isArray(cur[marks]) && cur[marks].indexOf(site) !== -1;
            const cleared = model.get(key).isNew || model.changedFields(key).indexOf(idField) !== -1;
            const res = marked && cleared ? S().sanitizeValue(marks, [site], cur) : null;
            if (res && res.error) model.setError(key, marks, res.error, 'error');
            else check(model, key, marks);
        });
    }

    function blockers(model: any) {
        const out = model.allErrors().filter(function (e: any) { return e.level === 'error'; });
        model.list().forEach(function (r: any) {
            if (!r.isNew) return;
            S().validateEntry(r.cur).forEach(function (p: any) {
                if (p.field === 'upload_date') return;
                const dup = out.some(function (e: any) { return e.key === r.key && e.field === p.field; });
                if (!dup) out.push({ key: r.key, field: p.field, message: p.message, level: 'error' });
            });
        });
        return out;
    }

    function fmt(v: any): string {
        if (v === null || v === undefined || v === '') return '(empty)';
        if (Array.isArray(v)) {
            return v.length ? v.map(function (x: any) { return typeof x === 'string' ? x : JSON.stringify(x); }).join(', ') : '(empty)';
        }
        if (typeof v === 'boolean') return v ? 'yes' : 'no';
        return typeof v === 'string' ? v : JSON.stringify(v);
    }

    function label(field: string) {
        const f = S().BY_KEY[field];
        return f ? f.label : field;
    }

    function titleOf(model: any, key: string) {
        const r = model.get(key);
        return String((r && r.cur && r.cur.title) || '(untitled)');
    }

    function reviewBody(model: any, onJump: (key: string, field: string) => void) {
        const body = el('div', 'sle-review');
        const errs = blockers(model);
        if (errs.length) {
            body.appendChild(el('h4', null, 'Fix these first'));
            const ul = el('ul', 'sle-review-errors');
            errs.forEach(function (e: any) {
                const li = el('li');
                const b = el('button', 'sle-link', titleOf(model, e.key) + ' — ' + label(e.field) + ': ' + e.message);
                b.type = 'button';
                b.addEventListener('click', function () { onJump(e.key, e.field); });
                li.appendChild(b);
                ul.appendChild(li);
            });
            body.appendChild(ul);
        }
        const lines = model.diffLines();
        [['new', 'Added'], ['changed', 'Changed'], ['deleted', 'Deleted']].forEach(function (g) {
            const group = lines.filter(function (l: any) { return l.kind === g[0]; });
            if (!group.length) return;
            body.appendChild(el('h4', null, g[1] + ' (' + group.length + ')'));
            const ul = el('ul', 'sle-review-list');
            group.forEach(function (l: any) {
                let text = l.title;
                if (l.kind === 'changed') {
                    const parts = l.fields.map(function (f: any) { return label(f.field) + ': ' + fmt(f.from) + ' → ' + fmt(f.to); });
                    if (l.placed) parts.push('placement changed');
                    text += ' — ' + parts.join('; ');
                }
                ul.appendChild(el('li', null, text));
            });
            body.appendChild(ul);
        });
        if (!lines.length) body.appendChild(el('p', null, 'No changes.'));
        return body;
    }

    function conflictTitle(c: any) {
        const t = String(c.title || '(untitled)');
        if (c.kind === 'field') return t + ' — ' + label(c.field) + ' was also changed on the wiki';
        if (c.kind === 'gone') return t + ' was removed from the wiki after you opened Edit';
        return t + ' was changed on the wiki, and you deleted it';
    }

    function conflictOptions(c: any) {
        if (c.kind === 'field') return [['mine', 'Keep mine: ' + fmt(c.mine)], ['theirs', 'Keep theirs: ' + fmt(c.theirs)]];
        if (c.kind === 'gone') return [['mine', 'Add it back with my changes'], ['theirs', 'Leave it removed']];
        return [['mine', 'Delete it anyway'], ['theirs', 'Keep it']];
    }

    function conflictBody(conflicts: any[], choices: any, onChoice: () => void) {
        const body = el('div', 'sle-review');
        body.appendChild(el('p', null, 'Someone saved this list after you opened Edit. Your other changes merge on their own; choose for these:'));
        conflicts.forEach(function (c: any) {
            const box = el('fieldset', 'sle-conflict');
            box.appendChild(el('legend', null, conflictTitle(c)));
            conflictOptions(c).forEach(function (o: string[]) {
                const l = el('label', 'sle-conflict-opt');
                const radio = el('input');
                radio.type = 'radio';
                radio.name = 'sle-c-' + c.id;
                radio.value = o[0];
                radio.checked = choices[c.id] === o[0];
                radio.addEventListener('change', function () { choices[c.id] = o[0]; onChoice(); });
                l.append(radio, document.createTextNode(' ' + o[1]));
                box.appendChild(l);
            });
            body.appendChild(box);
        });
        return body;
    }

    function run(ctx: any): Promise<any> {
        const Api = root.SonglistCRUDApi;
        let tries = 0;
        function codeOf(err: any) { return typeof err === 'string' ? err : err && err.code; }
        function attempt(): Promise<any> {
            tries += 1;
            return Promise.resolve(Api.readJson(ctx.jsonPage)).then(function (fresh: any) {
                const m = root.SonglistEditModel.merge(ctx.model, fresh.songs, ctx.choices, Api.applyPlacement);
                if (m.conflicts.length) return { status: 'conflicts', conflicts: m.conflicts };
                const songs = S().normalizeForWrite(m.songs);
                return Promise.resolve(Api.writeJson(ctx.jsonPage, songs, ctx.model.summary(),
                    { basetimestamp: fresh.timestamp, starttimestamp: fresh.curtimestamp }))
                    .then(function () {
                        return { status: 'saved', lostPlacements: m.lostPlacements };
                    }, function (code: any, result?: any) {
                        if (codeOf(code) === 'editconflict' && tries < 3) return attempt();
                        return { status: 'error', message: Api.apiErrorMessage(code, result, 'Commit failed') };
                    });
            }, function (code: any, result?: any) {
                return { status: 'error', message: Api.apiErrorMessage(code, result, 'Could not read the song list') };
            });
        }
        return attempt();
    }

    root.SonglistEditCommit = {
        check: check, blockers: blockers, reviewBody: reviewBody,
        conflictBody: conflictBody, run: run, fmt: fmt,
    };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
