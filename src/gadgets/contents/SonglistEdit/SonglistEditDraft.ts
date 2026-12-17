// @keep-use-strict: live runs this strict (see plugins/preserve-use-strict.ts)
/**
 * SonglistEditDraft
 * Edit-mode drafts in localStorage, one per songs.json page. Only changes
 * are stored (see SonglistEditModel.toDraft).
 *
 * localStorage can be written by any script on the site, so a draft is
 * untrusted input: every field must be an editable schema field with a
 * value of the right JSON type, and every value goes through
 * SonglistSchema.sanitizeValue. Anything else drops the whole draft.
 */
(function (root: any) {
    'use strict';

    const PREFIX = 'songlist-draft:';

    function isPlain(x: any) {
        return Object.prototype.toString.call(x) === '[object Object]';
    }

    function storage(): any {
        try { return root.localStorage || null; } catch (_e) { return null; }
    }

    function typeOk(type: string, v: any) {
        switch (type) {
            // A string is an invalid number the editor typed; it is kept so
            // the grid can show it as an error, as when it was typed.
            case 'int': return v === null || typeof v === 'number' || typeof v === 'string';
            case 'bool': return typeof v === 'boolean';
            case 'list':
            case 'sites': return Array.isArray(v) && v.every(function (x: any) { return typeof x === 'string'; });
            case 'services': return Array.isArray(v) && v.every(function (x: any) {
                return isPlain(x) && Object.keys(x).every(function (k) { return typeof x[k] === 'string'; });
            });
            default: return v === null || typeof v === 'string';
        }
    }

    function cleanFields(fields: any, baseRow: any, Schema: any): any {
        if (!isPlain(fields)) return null;
        const entry = Object.assign({}, baseRow || {}, fields);
        const out: Record<string, any> = {};
        const keys = Object.keys(fields);
        for (let i = 0; i < keys.length; i++) {
            const f = Schema.BY_KEY[keys[i]];
            if (!f || f.type === 'derived' || f.readOnly) return null;
            if (!typeOk(f.type, fields[keys[i]])) return null;
            // Invalid values are kept: the grid shows them as errors, exactly
            // as when they were typed.
            out[keys[i]] = Schema.sanitizeValue(keys[i], fields[keys[i]], entry).value;
        }
        return out;
    }

    function validate(raw: any, Schema: any): any {
        if (!isPlain(raw) || raw.v !== 1 || !Array.isArray(raw.changed) || !Array.isArray(raw.added)) return null;
        const out: any = {
            v: 1,
            baseTimestamp: typeof raw.baseTimestamp === 'string' ? raw.baseTimestamp : null,
            changed: [],
            added: [],
        };
        for (let i = 0; i < raw.changed.length; i++) {
            const c = raw.changed[i];
            if (!isPlain(c) || !isPlain(c.base)) return null;
            const fields = cleanFields(c.fields, c.base, Schema);
            if (!fields) return null;
            out.changed.push({ base: c.base, fields: fields, deleted: c.deleted === true, place: typeof c.place === 'string' ? c.place : null });
        }
        for (let i = 0; i < raw.added.length; i++) {
            const a = raw.added[i];
            if (!isPlain(a)) return null;
            const row = cleanFields(a.row, {}, Schema);
            if (!row) return null;
            out.added.push({ row: Object.assign(Schema.blankEntry(), row), place: typeof a.place === 'string' ? a.place : null });
        }
        return out;
    }

    function save(jsonPage: string, draft: any): boolean {
        const s = storage();
        if (!s) return false;
        try {
            if (!draft.changed.length && !draft.added.length) s.removeItem(PREFIX + jsonPage);
            else s.setItem(PREFIX + jsonPage, JSON.stringify(draft));
            return true;
        } catch (_e) {
            return false;
        }
    }

    function load(jsonPage: string, Schema: any): any {
        const s = storage();
        if (!s) return { draft: null, bad: false };
        let text: any = null;
        try { text = s.getItem(PREFIX + jsonPage); } catch (_e) { return { draft: null, bad: false }; }
        if (!text) return { draft: null, bad: false };
        let raw: any;
        try { raw = JSON.parse(text); } catch (_e) { return { draft: null, bad: true }; }
        const d = validate(raw, Schema);
        return d ? { draft: d, bad: false } : { draft: null, bad: true };
    }

    function clear(jsonPage: string) {
        const s = storage();
        if (!s) return;
        try { s.removeItem(PREFIX + jsonPage); } catch (_e) { /* nothing to do */ }
    }

    function createSaver(jsonPage: string, getDraft: () => any, onResult: (ok: boolean) => void, delay?: number) {
        let timer: any = null;
        function flush() {
            if (timer) { clearTimeout(timer); timer = null; }
            onResult(save(jsonPage, getDraft()));
        }
        return {
            schedule: function () {
                if (timer) clearTimeout(timer);
                timer = setTimeout(flush, delay === undefined ? 500 : delay);
            },
            flush: flush,
            cancel: function () {
                if (timer) { clearTimeout(timer); timer = null; }
            },
        };
    }

    root.SonglistEditDraft = { save: save, load: load, clear: clear, createSaver: createSaver, validate: validate };
})(typeof window !== 'undefined' ? window : globalThis);

export {};
