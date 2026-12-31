// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditModel
 * In-memory state of Edit mode: the songs as loaded (base), the editor's
 * current values, new and deleted rows, cell errors and placements, plus
 * the three-way merge used at commit time. Pure: no DOM, no mw, no network.
 *
 * Row keys: 'b<index>' for songs in the loaded file, 'n<count>' for new
 * ones. They are stable while Edit mode is open, so sorting and filtering
 * never move an edit onto another song.
 */
(function (root: any) {
    'use strict';

    const SEP = String.fromCharCode(31);
    const FP_FIELDS = ['title', 'youtube_id', 'niconico_id', 'upload_date', 'version'];

    // Starts every summary, so an edit made here can be told apart in the history.
    const SUMMARY_TAG = '[SonglistCRUD] ';
    const SUMMARY_MAX = 500 - SUMMARY_TAG.length;   // the wiki stores 500 characters

    // One line of plain text: no control characters, no marks that turn the text
    // around in the history, no half emoji (it can't be sent). HTML needs nothing
    // here: the summary is only ever shown as text, and the wiki escapes it.
    function cleanSummary(text: any): string {
        const s = String(text === null || text === undefined ? '' : text)
            .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ')
            .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
            .replace(/[\uD800-\uDFFF]/gu, '')
            .replace(/\s+/g, ' ')
            .trim();
        return Array.from(s).slice(0, SUMMARY_MAX).join('').trim();
    }

    function clone(x: any) {
        return x === undefined ? undefined : JSON.parse(JSON.stringify(x));
    }

    function same(a: any, b: any) {
        return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    }

    function rowJson(song: any) {
        return JSON.stringify(song);
    }

    function fingerprint(song: any) {
        return FP_FIELDS.map(function (f) {
            const v = song && song[f];
            return v === null || v === undefined ? '' : String(v);
        }).join(SEP);
    }

    // A song's own data, for spotting a new row that is already saved. Saving
    // adds sort_index, and order when songs of one day are placed.
    function savedKey(song: any) {
        return JSON.stringify(Object.keys(song).filter(function (k) {
            return k !== 'sort_index' && k !== 'order';
        }).sort().map(function (k) { return [k, song[k]]; }));
    }

    function createModel(baseSongs: any[]) {
        const rows: any[] = (baseSongs || []).map(function (s: any, i: number) {
            return { key: 'b' + i, index: i, base: clone(s), cur: clone(s), deleted: false, isNew: false };
        });
        const byKey: Record<string, any> = {};
        rows.forEach(function (r) { byKey[r.key] = r; });
        const errors: Record<string, Record<string, any>> = {};
        const placement: Record<string, string> = {};
        const listeners: Array<() => void> = [];
        let newCount = 0;
        let ownSummary = '';

        function changed() {
            listeners.slice().forEach(function (fn) { fn(); });
        }

        function get(key: string) {
            return byKey[key] || null;
        }

        function changedFields(key: string): string[] {
            const r = byKey[key];
            if (!r || r.isNew) return [];
            const keys: Record<string, boolean> = {};
            Object.keys(r.base).forEach(function (k) { keys[k] = true; });
            Object.keys(r.cur).forEach(function (k) { keys[k] = true; });
            return Object.keys(keys).filter(function (k) { return !same(r.base[k], r.cur[k]); });
        }

        function status(key: string): string {
            const r = byKey[key];
            if (!r) return 'same';
            if (r.isNew) return 'new';
            if (r.deleted) return 'deleted';
            return changedFields(key).length || placement[key] ? 'changed' : 'same';
        }

        function set(key: string, field: string, value: any) {
            const r = byKey[key];
            if (!r) return;
            if (value === undefined) delete r.cur[field];
            else r.cur[field] = clone(value);
            changed();
        }

        function setError(key: string, field: string, message: any, level?: string) {
            if (!message) {
                if (errors[key]) delete errors[key][field];
                return;
            }
            (errors[key] = errors[key] || {})[field] = { message: String(message), level: level || 'error' };
        }

        function errorOf(key: string, field: string) {
            return (errors[key] && errors[key][field]) || null;
        }

        function allErrors() {
            const out: any[] = [];
            Object.keys(errors).forEach(function (key) {
                if (!byKey[key]) return;
                Object.keys(errors[key]).forEach(function (field) {
                    const e = errors[key][field];
                    out.push({ key: key, field: field, message: e.message, level: e.level });
                });
            });
            return out;
        }

        function addRow(entry: any) {
            newCount += 1;
            const key = 'n' + newCount;
            const r = { key: key, index: -1, base: null, cur: clone(entry || {}), deleted: false, isNew: true };
            rows.unshift(r);
            byKey[key] = r;
            changed();
            return key;
        }

        function remove(key: string) {
            const r = byKey[key];
            if (!r) return;
            if (r.isNew) {
                rows.splice(rows.indexOf(r), 1);
                delete byKey[key];
                delete errors[key];
                delete placement[key];
            } else {
                r.deleted = true;
            }
            changed();
        }

        function restore(key: string) {
            const r = byKey[key];
            if (!r) return;
            r.deleted = false;
            changed();
        }

        function revertRow(key: string) {
            const r = byKey[key];
            if (!r) return;
            if (r.isNew) { remove(key); return; }
            r.cur = clone(r.base);
            r.deleted = false;
            delete errors[key];
            delete placement[key];
            changed();
        }

        function setPlacement(key: string, afterKey: any) {
            if (!byKey[key]) return;
            if (afterKey) placement[key] = String(afterKey);
            else delete placement[key];
            changed();
        }

        function placements() {
            return Object.assign({}, placement);
        }

        function counts() {
            const c = { added: 0, changed: 0, deleted: 0 };
            rows.forEach(function (r) {
                const s = status(r.key);
                if (s === 'new') c.added++;
                else if (s === 'changed') c.changed++;
                else if (s === 'deleted') c.deleted++;
            });
            return c;
        }

        function isDirty() {
            const c = counts();
            return c.added + c.changed + c.deleted > 0;
        }

        function titleOf(r: any) {
            return String((r.cur && r.cur.title) || (r.base && r.base.title) || '(untitled)');
        }

        function diffLines() {
            const out: any[] = [];
            rows.forEach(function (r) {
                const st = status(r.key);
                if (st === 'same') return;
                const line: any = { key: r.key, kind: st, title: titleOf(r), fields: [], placed: !!placement[r.key] };
                if (st === 'changed') {
                    line.fields = changedFields(r.key).map(function (f) {
                        return { field: f, from: r.base[f], to: r.cur[f] };
                    });
                }
                out.push(line);
            });
            return out;
        }

        function defaultSummary() {
            const c = counts();
            const parts = [];
            if (c.added) parts.push(c.added + ' added');
            if (c.changed) parts.push(c.changed + ' changed');
            if (c.deleted) parts.push(c.deleted + ' deleted');
            const lines = diffLines();
            const names = lines.slice(0, 3).map(function (l: any) {
                const t = String(l.title);
                return t.length > 40 ? t.slice(0, 39) + '…' : t;   // mark the cut so it does not read as a typo
            });
            return cleanSummary(parts.join(', ') +
                ' (' + names.join(', ') + (lines.length > 3 ? ', …' : '') + ')');
        }

        // The editor's own summary; empty text goes back to the default.
        function setSummary(text: any) {
            ownSummary = cleanSummary(text);
        }

        function summary() {
            return SUMMARY_TAG + (ownSummary || defaultSummary());
        }

        function toDraft(baseTimestamp: any) {
            const changedList: any[] = [];
            const added: any[] = [];
            rows.forEach(function (r) {
                if (r.isNew) {
                    added.push({ row: clone(r.cur), place: placement[r.key] || null });
                    return;
                }
                const fields: Record<string, any> = {};
                changedFields(r.key).forEach(function (f) { fields[f] = r.cur[f] === undefined ? null : clone(r.cur[f]); });
                if (r.deleted || Object.keys(fields).length || placement[r.key]) {
                    changedList.push({ base: clone(r.base), fields: fields, deleted: r.deleted, place: placement[r.key] || null });
                }
            });
            return { v: 1, baseTimestamp: baseTimestamp || null, changed: changedList, added: added };
        }

        function findBase(song: any) {
            const json = rowJson(song);
            const exact = rows.filter(function (r) { return !r.isNew && rowJson(r.base) === json; });
            if (exact.length) return exact[0];
            const fp = fingerprint(song);
            const loose = rows.filter(function (r) { return !r.isNew && fingerprint(r.base) === fp; });
            return loose.length === 1 ? loose[0] : null;
        }

        function applyDraft(draft: any) {
            const lost: any[] = [];
            (draft.changed || []).forEach(function (c: any) {
                const r = findBase(c.base);
                if (!r) { lost.push(c); return; }
                Object.keys(c.fields || {}).forEach(function (f) { r.cur[f] = clone(c.fields[f]); });
                if (c.deleted) r.deleted = true;
                if (c.place) placement[r.key] = c.place;
            });
            // toDraft lists new rows newest first; re-add oldest first so
            // the order on screen comes back the same.
            (draft.added || []).slice().reverse().forEach(function (a: any) {
                const k = addRow(a.row);
                if (a.place) placement[k] = a.place;
            });
            changed();
            return lost;
        }

        function on(fn: () => void) {
            listeners.push(fn);
            return function () {
                const i = listeners.indexOf(fn);
                if (i !== -1) listeners.splice(i, 1);
            };
        }

        return {
            get: get, list: function () { return rows.slice(); },
            changedFields: changedFields, status: status, set: set,
            setError: setError, errorOf: errorOf, allErrors: allErrors,
            addRow: addRow, remove: remove, restore: restore, revertRow: revertRow,
            setPlacement: setPlacement, placements: placements,
            counts: counts, isDirty: isDirty, diffLines: diffLines,
            summary: summary, defaultSummary: defaultSummary, setSummary: setSummary,
            toDraft: toDraft, applyDraft: applyDraft, on: on,
        };
    }

    function setField(target: any, field: string, value: any) {
        if (value === undefined) delete target[field];
        else target[field] = clone(value);
    }

    /**
     * Three-way merge: base = file when Edit opened, mine = base + edits,
     * theirs = the file now. Returns the merged songs (not yet normalised),
     * the conflicts still needing a choice, and placements whose target is
     * gone. `resolutions` maps a conflict id to 'mine' or 'theirs'.
     */
    function merge(model: any, theirs: any[], resolutions: any, place?: any) {
        resolutions = resolutions || {};
        const out = (theirs || []).map(clone);
        const used = out.map(function () { return false; });
        const byJson: Record<string, number[]> = {};
        const byFp: Record<string, number[]> = {};
        (theirs || []).forEach(function (s: any, i: number) {
            (byJson[rowJson(s)] = byJson[rowJson(s)] || []).push(i);
            (byFp[fingerprint(s)] = byFp[fingerprint(s)] || []).push(i);
        });

        // A song both sides changed in a fingerprint field matches by its
        // edited fingerprint, so the same change made on both sides merges.
        function match(baseRow: any, curRow: any) {
            const a = (byJson[rowJson(baseRow)] || []).filter(function (i) { return !used[i]; });
            if (a.length) return a[0];
            const b = (byFp[fingerprint(baseRow)] || []).filter(function (i) { return !used[i]; });
            if (b.length === 1) return b[0];
            const c = (byFp[fingerprint(curRow)] || []).filter(function (i) { return !used[i]; });
            return c.length === 1 ? c[0] : -1;
        }

        const conflicts: any[] = [];
        const toRemove: number[] = [];
        const objOf: Record<string, any> = {};

        model.list().forEach(function (r: any) {
            if (r.isNew || model.status(r.key) === 'same') return;
            const i = match(r.base, r.cur);
            if (i !== -1) used[i] = true;

            if (r.deleted) {
                if (i === -1) return;   // already gone on the wiki
                if (rowJson(theirs[i]) === rowJson(r.base)) { toRemove.push(i); return; }
                const id = r.key + ':deleted';
                if (resolutions[id] === 'mine') toRemove.push(i);
                else if (resolutions[id] !== 'theirs') conflicts.push({ id: id, key: r.key, kind: 'deleted-changed', title: r.base.title });
                return;
            }

            if (i === -1) {
                const id = r.key + ':gone';
                if (resolutions[id] === 'mine') {
                    const o = clone(r.cur);
                    out.push(o);
                    objOf[r.key] = o;
                } else if (resolutions[id] !== 'theirs') {
                    conflicts.push({ id: id, key: r.key, kind: 'gone', title: r.cur.title });
                }
                return;
            }

            const target = out[i];
            model.changedFields(r.key).forEach(function (f: string) {
                const mine = r.cur[f];
                const their = theirs[i][f];
                if (same(their, r.base[f]) || same(their, mine)) { setField(target, f, mine); return; }
                const id = r.key + ':' + f;
                if (resolutions[id] === 'mine') setField(target, f, mine);
                else if (resolutions[id] !== 'theirs') {
                    conflicts.push({ id: id, key: r.key, kind: 'field', field: f, title: r.cur.title, mine: mine, theirs: their });
                }
            });
            objOf[r.key] = target;
        });

        // A new row the wiki already has, field for field, was saved by an
        // earlier commit whose reply was lost, or comes from a draft of one.
        // Adding it again would double it.
        const saved: Record<string, number[]> = {};
        (theirs || []).forEach(function (s: any, i: number) {
            if (!used[i]) (saved[savedKey(s)] = saved[savedKey(s)] || []).push(i);
        });

        const songs = out.filter(function (_s: any, i: number) { return toRemove.indexOf(i) === -1; });
        model.list().forEach(function (r: any) {
            if (!r.isNew) return;
            const there = saved[savedKey(r.cur)];
            if (there && there.length) { objOf[r.key] = out[there.shift() as number]; return; }
            const o = clone(r.cur);
            songs.push(o);
            objOf[r.key] = o;
        });

        const lostPlacements: string[] = [];
        if (place) {
            const pl = model.placements();
            Object.keys(pl).forEach(function (k) {
                const o = objOf[k];
                if (o && !place(songs, o, pl[k])) lostPlacements.push(k);
            });
        }
        return { songs: songs, conflicts: conflicts, lostPlacements: lostPlacements };
    }

    root.SonglistEditModel = { createModel: createModel, merge: merge, fingerprint: fingerprint, same: same, SUMMARY_MAX: SUMMARY_MAX };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
