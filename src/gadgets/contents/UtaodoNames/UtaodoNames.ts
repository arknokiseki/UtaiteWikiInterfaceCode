/**
 * Romanized names and titles on the season pages of Utaodo Collection: a button above the
 * rankings puts a pencil on each row, and the pencil opens a small dialog. The changes are
 * collected in the browser, also over several seasons, until "Save" in the bar below saves
 * all of them in one edit of Module:Utaodo Collection/names.json; see names.ts for the rules.
 * Module:Utaodo Collection leaves a place for the button (.js-utaodo-names) and says in each
 * row whose it is (data-user, data-video). Loaded by OnDemand, for people signed in.
 */
import {
    addChanges, afterSaving, clean, conflicts, describe, fieldsOf, LONGEST, parseChanges, parseNames, same, summaryOf, toText, withChanges,
    type Change, type Fields, type Names, type Row,
} from './names.js';

(($: any, mw: any): void => {
    const PAGE = 'Module:Utaodo Collection/names.json';
    const HERE: string = mw.config.get('wgPageName');
    /** In the browser, for each person: closing the page or opening another season loses nothing. */
    const STORE = `utaodo-names:${mw.config.get('wgUserName')}`;
    const api = new mw.Api();

    let changes: Change[] = [];
    /** The names as they were last read. */
    let base: Names = { singers: {}, videos: {} };
    /** The browser keeps nothing (full, or not allowed): then they are only on this page. */
    let onlyHere = false;

    /** Another tab may have changed them. */
    function load(): void {
        if (onlyHere) return;
        try { changes = parseChanges(localStorage.getItem(STORE)); } catch { onlyHere = true; }
    }

    function store(next: Change[]): void {
        changes = next;
        try {
            if (next.length) localStorage.setItem(STORE, JSON.stringify(next));
            else localStorage.removeItem(STORE);
            onlyHere = false;
        } catch { onlyHere = true; }
    }

    /** A failed request as text; mw.Api rejects with the code first. */
    const why = (e: any): string => (e instanceof Error ? e.message : typeof e === 'string' ? e : 'unknown error');

    async function read(): Promise<{ names: Names; revid: number }> {
        const { query } = await api.get({
            action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', titles: PAGE, formatversion: 2,
        });
        const revision = query.pages[0].revisions?.[0];
        if (!revision) throw new Error(`${PAGE} doesn't exist`);
        return { names: parseNames(revision.slots.main.content), revid: revision.revid };
    }

    /**
     * Saves all of them in one edit. Reads the page again first, so that nothing somebody
     * saved in the meantime is lost, and gives back what somebody else changed too: then
     * nothing was saved.
     */
    async function save(all: Change[]): Promise<Change[]> {
        for (let attempt = 1; ; attempt++) {
            const { names, revid } = await read();
            const clashes = conflicts(names, all);
            if (clashes.length) return clashes;
            const next = withChanges(names, all);
            try {
                const reply = await api.postWithToken('csrf', {
                    action: 'edit', title: PAGE, text: toText(next), summary: summaryOf(all),
                    baserevid: revid, nocreate: true, assert: 'user', formatversion: 2,
                });
                // A captcha is not an error for the API: it answers, but saves nothing
                if (reply?.edit?.result !== 'Success') throw new Error(reply?.edit?.captcha ? 'the wiki asks for a captcha' : 'the wiki refused it');
                base = next;
                return [];
            } catch (e) {
                if (e !== 'editconflict' || attempt === 3) throw e;
            }
        }
    }

    /** The real name of a page: "ado" or a redirect gives Ado. Null if it doesn't exist. */
    async function findPage(name: string): Promise<string | null> {
        const { query } = await api.get({ action: 'query', titles: name, redirects: true, formatversion: 2 });
        const page = query?.pages?.length === 1 ? query.pages[0] : null;
        return page && !page.missing && !page.invalid ? page.title : null;
    }

    async function countPlaces(user: string): Promise<number> {
        const reply = await api.get({ action: 'bucket', query: `bucket('utaodo_results').select('place').where('account','${user}').limit(500).run()` });
        return (reply.bucket ?? []).filter((r: any) => r.place).length;
    }

    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
        const e = document.createElement(tag);
        if (className) e.className = className;
        if (text) e.textContent = text;
        return e;
    };

    const rowOf = (tr: HTMLElement): Row => ({
        video: /^[sn][mo]\d+$/.test(tr.dataset.video ?? '') ? tr.dataset.video! : '',
        user: /^\d+$/.test(tr.dataset.user ?? '') ? tr.dataset.user! : '',
    });
    const singerCell = (tr: HTMLElement): HTMLElement | null => tr.querySelector('.udc-singer');

    /** The name on Nico Nico. Beside a link it is in the line below, unless it is the same. */
    function uploaderOf(cell: HTMLElement): string {
        const japanese = cell.querySelector('.udc-sub[lang]');
        if (japanese) return japanese.textContent!.trim();
        const link = cell.querySelector('a');
        return (link ?? cell.firstChild)?.textContent?.trim() ?? '';
    }

    function sub(text: string, japanese = false): HTMLElement {
        const line = el('div', 'udc-sub', text);
        if (japanese) line.lang = 'ja';
        return line;
    }

    /** Every row of the page, also those on other pages of a table. */
    function allRows(): HTMLTableRowElement[] {
        return [...document.querySelectorAll<HTMLTableElement>('.udc-table, .udc-winners')].flatMap((table) => (
            $.fn.DataTable?.isDataTable(table) ? $(table).DataTable().rows().nodes().toArray() : [...table.rows]
        )) as HTMLTableRowElement[];
    }

    /** A link that nobody typed comes from the account in the infobox, and stays. */
    const linksByAccount = (tr: HTMLElement): boolean => (
        !tr.dataset.drawn && !!singerCell(tr)?.querySelector('a') && !fieldsOf(base, rowOf(tr)).article
    );

    /** Shows the rows of these changes as they are now, saved or not. */
    function show(touched: Change[]): void {
        const names = withChanges(base, changes);
        const has = (list: Change[], where: Change['list'], id: string, titles: boolean): boolean => (
            !!id && list.some((c) => c.list === where && c.id === id && (c.key === 'title') === titles)
        );
        for (const tr of allRows()) {
            const row = rowOf(tr);
            const fields = fieldsOf(names, row);
            const cell = singerCell(tr);
            const [list, id] = row.user ? ['singers', row.user] as const : ['videos', row.video] as const;
            let drawn = false;
            if (cell && has(touched, list, id, false) && !linksByAccount(tr)) {
                const pencil = cell.querySelector('.udn-pencil');
                const uploader = uploaderOf(cell);
                const parts: Node[] = [];
                if (fields.article) {
                    const link = el('a', '', fields.article);
                    link.href = mw.util.getUrl(fields.article);
                    parts.push(link);
                    if (uploader !== fields.article) parts.push(sub(uploader, true));
                } else {
                    parts.push(document.createTextNode(uploader));
                    if (fields.name) parts.push(sub(fields.name));
                }
                cell.replaceChildren(...parts, ...(pencil ? [pencil] : []));
                cell.classList.toggle('udn-unsaved', has(changes, list, id, false));
                tr.dataset.drawn = 'yes';
                drawn = true;
            }
            const video = tr.querySelector('.udc-video');
            if (video && has(touched, 'videos', row.video, true)) {
                video.querySelector('.udc-sub')?.remove();
                if (fields.title) video.append(sub(fields.title));
                video.classList.toggle('udn-unsaved', has(changes, 'videos', row.video, true));
                drawn = true;
            }
            const table = tr.closest('table') ?? null;
            if (drawn && table && $.fn.DataTable?.isDataTable(table)) $(table).DataTable().row(tr).invalidate('dom');
        }
    }

    // --- The bar with what is not saved yet ---

    const plural = (n: number): string => `${n} ${n === 1 ? 'change' : 'changes'}`;
    const bar = el('section', 'udn-bar');
    bar.setAttribute('aria-label', 'Names not saved yet');
    const list = el('details', 'udn-list');
    const total = el('summary');
    const items = el('ul');
    list.append(total, items);
    const status = el('p', 'udn-message');
    status.setAttribute('role', 'alert');
    const discard = el('button', 'udn-button', 'Discard');
    const commit = el('button', 'udn-button udn-button--primary');
    discard.type = commit.type = 'button';
    const barButtons = el('div', 'udn-buttons');
    barButtons.append(discard, commit);
    const warning = el('p', 'udn-warning', 'Only you can see these. Press Save to put them on the wiki.');
    bar.append(list, warning, status, barButtons);
    let saving = false;

    /** What somebody else saved since, by change; shown in the list until the next try. */
    let theirs: Change[] = [];

    function drawBar(): void {
        document.documentElement.classList.toggle('udn-has-changes', changes.length > 0);
        if (!changes.length) {
            bar.remove();
            return;
        }
        total.textContent = `${plural(changes.length)} not saved yet`;
        commit.textContent = saving ? 'Saving…' : `Save ${plural(changes.length)}`;
        commit.disabled = discard.disabled = saving;
        items.replaceChildren(...changes.map((change) => {
            const item = el('li');
            const text = el('span', '', describe(change));
            const clash = theirs.find((c) => same(c, change));
            if (clash) text.append(el('span', 'udn-clash', ` Now saved by somebody else: ${clash.before || '(empty)'}`));
            const remove = el('button', 'udn-remove', '×');
            remove.type = 'button';
            remove.disabled = saving;
            remove.setAttribute('aria-label', `Remove: ${describe(change)}`);
            remove.addEventListener('click', () => {
                load();
                update(changes.filter((c) => !same(c, change)));
                if (changes.length) total.focus();
            });
            item.append(text, remove);
            return item;
        }));
        if (!bar.isConnected) document.body.append(bar);
    }

    /** Keeps these changes and shows them, with what they were before. */
    function update(next: Change[]): void {
        const touched = [...changes, ...next];
        store(next);
        show(touched);
        drawBar();
    }

    discard.addEventListener('click', () => {
        // eslint-disable-next-line no-alert
        if (!window.confirm(`Discard ${plural(changes.length)}?`)) return;
        theirs = [];
        status.textContent = '';
        update([]);
    });

    commit.addEventListener('click', async () => {
        if (saving) return;
        load();
        const all = changes;
        saving = true;
        status.textContent = '';
        drawBar();
        try {
            theirs = all.length ? await save(all) : [];
            load();
            if (theirs.length) {
                // Saving again is then meant to replace theirs
                store(changes.map((c) => ({ ...c, before: theirs.find((t) => same(t, c))?.before ?? c.before })));
                status.textContent = 'Nothing was saved yet: somebody else changed some of these. Check the list, then save again to use yours.';
                list.open = true;
            } else if (all.length) {
                const touched = [...all, ...changes];
                store(afterSaving(changes, all));
                show(touched);
                mw.notify(`Saved ${plural(all.length)} in one edit. Other seasons show it within an hour.`);
                // For the next reader; nothing is lost if it fails
                const pages = [...new Set([HERE, ...all.map((c) => c.page)])].slice(0, 50);
                Promise.resolve(api.post({ action: 'purge', titles: pages.join('|') })).catch(() => {});
            }
        } catch (e) {
            status.textContent = `It was not saved (${why(e)}). Your changes are still here, please try again.`;
        } finally {
            saving = false;
            drawBar();
        }
    });

    let count = 0;
    /** Whether the open dialog has something that isn't added yet. */
    let typed = (): boolean => false;

    async function openDialog(tr: HTMLElement, pencil: HTMLButtonElement): Promise<void> {
        const row = rowOf(tr);
        const cell = singerCell(tr)!;
        const uploader = uploaderOf(cell);
        pencil.disabled = true;
        let before: Fields;
        try {
            base = (await read()).names;
            load();
            before = fieldsOf(withChanges(base, changes), row);
        } catch (e) {
            mw.notify(`The names could not be loaded (${why(e)}). Please try again.`, { type: 'error' });
            return;
        } finally {
            pencil.disabled = false;
        }
        const byAccount = linksByAccount(tr);

        const id = `udn-${++count}`;
        const dialog = el('dialog', 'udn-dialog');
        dialog.setAttribute('aria-labelledby', `${id}-title`);
        const form = el('form', 'udn-form');
        const heading = el('h2', 'udn-title', uploader);
        heading.id = `${id}-title`;
        heading.lang = 'ja';
        form.append(heading);

        const everywhere = row.user ? 'In all places of this account, in every season.' : 'Only for this video: its account is not known any more.';
        const inputs: Partial<Record<keyof Fields, HTMLInputElement>> = {};
        const field = (key: keyof Fields, label: string, hint: string): void => {
            const box = el('div', 'udn-field');
            const text = el('label', '', label);
            const input = el('input');
            input.type = 'text';
            input.id = text.htmlFor = `${id}-${key}`;
            input.value = before[key];
            input.maxLength = LONGEST[key];
            input.autocomplete = 'off';
            input.spellcheck = false;
            const note = el('p', 'udn-hint', hint);
            note.id = `${input.id}-hint`;
            input.setAttribute('aria-describedby', note.id);
            box.append(text, input, note);
            form.append(box);
            inputs[key] = input;
        };
        if (byAccount) form.append(el('p', 'udn-hint', `Links to "${cell.querySelector('a')!.textContent}" by the Nico Nico account in the infobox, so there is no name to fill in.`));
        else {
            field('name', 'Romanized name', everywhere);
            field('article', 'Article', `Only if there is one, and its infobox doesn't have this account. ${everywhere}`);
        }
        if (row.video) field('title', 'Romanized title of this video', tr.querySelector('.udc-video a, .udc-video')?.textContent?.trim() ?? '');

        const message = el('p', 'udn-message');
        message.setAttribute('role', 'alert');
        const buttons = el('div', 'udn-buttons');
        const cancel = el('button', 'udn-button', 'Cancel');
        cancel.type = 'button';
        const submit = el('button', 'udn-button udn-button--primary', 'Add change');
        submit.type = 'submit';
        buttons.append(cancel, submit);
        form.append(el('p', 'udn-warning', 'This is not saved on the wiki until you press Save in the bar at the bottom of the page.'), message, buttons);
        dialog.append(form);

        typed = () => (Object.keys(inputs) as (keyof Fields)[]).some((key) => clean(inputs[key]!.value) !== before[key]);
        // eslint-disable-next-line no-alert
        const mayClose = (): boolean => !typed() || window.confirm('Close without adding this change?');
        cancel.addEventListener('click', () => { if (mayClose()) dialog.close(); });
        dialog.addEventListener('cancel', (e) => { if (!mayClose()) e.preventDefault(); });
        dialog.addEventListener('close', () => { typed = () => false; dialog.remove(); pencil.focus(); });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (submit.disabled) return;
            message.textContent = '';
            const value = (key: keyof Fields): string => (inputs[key] ? clean(inputs[key]!.value) : before[key]);
            const after: Fields = { name: value('name'), article: value('article'), title: value('title') };
            submit.disabled = true;
            try {
                if (after.article && after.article !== before.article) {
                    const page = await findPage(after.article);
                    if (!page) {
                        message.textContent = `There is no page "${after.article}".`;
                        inputs.article!.focus();
                        return;
                    }
                    after.article = page;
                }
                // Closed while the article was looked up
                if (!dialog.isConnected) return;
                load();
                update(addChanges(changes, row, before, after, uploader, HERE));
                dialog.close();
            } catch (error) {
                message.textContent = `The article could not be checked (${why(error)}). Please try again.`;
            } finally {
                submit.disabled = false;
            }
        });

        document.body.append(dialog);
        dialog.showModal();
        (inputs.name ?? inputs.title)?.focus();
        if (row.user) {
            countPlaces(row.user).then((places) => { if (places) heading.append(el('span', 'udn-places', ` · ${places} ${places === 1 ? 'place' : 'places'}`)); }, () => {});
        }
    }

    function decorate(): void {
        document.querySelectorAll<HTMLElement>('.udc-table tr[data-video], .udc-table tr[data-user]').forEach((tr) => {
            const cell = singerCell(tr);
            if (!cell || cell.querySelector('.udn-pencil')) return;
            const pencil = el('button', 'udn-pencil', '✎');
            pencil.type = 'button';
            pencil.setAttribute('aria-label', `Edit the names of ${uploaderOf(cell)}`);
            pencil.addEventListener('click', () => { void openDialog(tr, pencil); });
            cell.append(pencil);
        });
    }

    /** Shows what was not saved on an earlier visit, on another season or in another tab. */
    async function restore(): Promise<void> {
        const old = changes;
        load();
        if (!old.length && !changes.length) return;
        base = (await read()).names;
        show([...old, ...changes]);
        drawBar();
    }

    async function setUp(host: HTMLElement): Promise<void> {
        if (host.dataset.ready) return;
        host.dataset.ready = 'yes';
        const { query } = await api.get({ action: 'query', prop: 'info', titles: PAGE, intestactions: 'edit', formatversion: 2 });
        const page = query.pages[0];
        if (page.missing || !page.actions?.edit) return;

        const toggle = el('button', 'udn-button udn-toggle', 'Edit names');
        toggle.type = 'button';
        toggle.setAttribute('aria-pressed', 'false');
        toggle.addEventListener('click', () => {
            const on = document.documentElement.classList.toggle('udn-on');
            toggle.setAttribute('aria-pressed', String(on));
            if (on) decorate();
        });
        // A table shows other rows after a search or on its next page, and tabs get ready late
        $(document).on('draw.dt', () => { if (document.documentElement.classList.contains('udn-on')) decorate(); });
        host.append(toggle);
        await restore();
    }

    window.addEventListener('storage', (e) => {
        if (e.key === STORE && !saving && document.querySelector('.udn-toggle')) restore().catch((error) => { console.error('UtaodoNames:', error); });
    });
    // The browser asks with its own words, and only somebody who clicked on the page
    window.addEventListener('beforeunload', (e) => { if (changes.length || typed()) e.preventDefault(); });

    mw.hook('wikipage.content').add(($content: any) => {
        $content.find('.js-utaodo-names').each((_i: number, host: HTMLElement) => {
            setUp(host).catch((e) => { console.error('UtaodoNames:', e); });
        });
    });
})(jQuery, mediaWiki);
