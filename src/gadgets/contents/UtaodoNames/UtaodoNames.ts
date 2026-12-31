/**
 * Romanized names and titles on the season pages of Utaodo Collection: a button above the
 * rankings puts a pencil on each row, and the pencil opens a small dialog. Everything is
 * saved in Module:Utaodo Collection/names.json; see names.ts for the rules.
 * Module:Utaodo Collection leaves a place for the button (.js-utaodo-names) and says in each
 * row whose it is (data-user, data-video). Loaded by OnDemand, for people signed in.
 */
import { Changed, clean, fieldsOf, LONGEST, parseNames, toText, withChange, type Fields, type Names, type Row } from './names.js';

(($: any, mw: any): void => {
    const PAGE = 'Module:Utaodo Collection/names.json';
    const api = new mw.Api();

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

    /** Reads the page again, so that nothing somebody saved in the meantime is lost. */
    async function save(row: Row, before: Fields, after: Fields, summary: string): Promise<void> {
        for (let attempt = 1; ; attempt++) {
            const { names, revid } = await read();
            try {
                const reply = await api.postWithToken('csrf', {
                    action: 'edit', title: PAGE, text: toText(withChange(names, row, before, after)), summary,
                    baserevid: revid, nocreate: true, assert: 'user', formatversion: 2,
                });
                // A captcha is not an error for the API: it answers, but saves nothing
                if (reply?.edit?.result !== 'Success') throw new Error(reply?.edit?.captcha ? 'the wiki asks for a captcha' : 'the wiki refused it');
                return;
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

    /** Shows what was saved without loading the page again. */
    function show(row: Row, fields: Fields): void {
        for (const tr of allRows()) {
            const other = rowOf(tr);
            const cell = singerCell(tr);
            const mine = row.user ? other.user === row.user : !other.user && !!row.video && other.video === row.video;
            const pencil = cell?.querySelector('.udn-pencil');
            if (cell && mine && !tr.dataset.byAccount) {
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
            }
            const video = tr.querySelector('.udc-video');
            if (video && row.video && other.video === row.video) {
                video.querySelector('.udc-sub')?.remove();
                if (fields.title) video.append(sub(fields.title));
            }
            const table = tr.closest('table') ?? null;
            if (table && $.fn.DataTable?.isDataTable(table)) $(table).DataTable().row(tr).invalidate('dom');
        }
    }

    let count = 0;

    async function openDialog(tr: HTMLElement, pencil: HTMLButtonElement): Promise<void> {
        const row = rowOf(tr);
        const cell = singerCell(tr)!;
        const uploader = uploaderOf(cell);
        pencil.disabled = true;
        let before: Fields;
        try {
            before = fieldsOf((await read()).names, row);
        } catch (e) {
            mw.notify(`The names could not be loaded (${why(e)}). Please try again.`, { type: 'error' });
            return;
        } finally {
            pencil.disabled = false;
        }
        // A link that nobody typed comes from the account in the infobox
        const link = cell.querySelector('a');
        const byAccount = !!link && !before.article;
        if (byAccount) allRows().filter((other) => row.user && rowOf(other).user === row.user).forEach((other) => { other.dataset.byAccount = 'yes'; });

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
        const hints: Partial<Record<keyof Fields, HTMLElement>> = {};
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
            hints[key] = note;
        };
        if (byAccount) form.append(el('p', 'udn-hint', `Links to "${link!.textContent}" by the Nico Nico account in the infobox, so there is no name to fill in.`));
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
        const submit = el('button', 'udn-button udn-button--primary', 'Save');
        submit.type = 'submit';
        buttons.append(cancel, submit);
        form.append(message, buttons);
        dialog.append(form);

        cancel.addEventListener('click', () => dialog.close());
        dialog.addEventListener('close', () => { dialog.remove(); pencil.focus(); });
        // Not while saving: nobody would know whether it worked
        dialog.addEventListener('cancel', (e) => { if (submit.disabled) e.preventDefault(); });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (submit.disabled) return;
            message.textContent = '';
            const value = (key: keyof Fields): string => (inputs[key] ? clean(inputs[key]!.value) : before[key]);
            const after: Fields = { name: value('name'), article: value('article'), title: value('title') };
            submit.disabled = cancel.disabled = true;
            submit.textContent = 'Saving…';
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
                if ((['name', 'article', 'title'] as const).every((key) => after[key] === before[key])) {
                    dialog.close();
                    return;
                }
                const what = [after.name !== before.name && `name "${after.name}"`, after.article !== before.article && `article "${after.article}"`,
                    after.title !== before.title && `title of ${row.video} "${after.title}"`].filter(Boolean).join(', ');
                await save(row, before, after, `Utaodo Collection, ${uploader}: ${what}`);
                show(row, after);
                dialog.close();
                mw.notify('Saved. Other seasons show it within an hour.');
                // For the next reader; nothing is lost if it fails
                Promise.resolve(api.post({ action: 'purge', titles: mw.config.get('wgPageName') })).catch(() => {});
            } catch (error) {
                if (error instanceof Changed) {
                    before = error.theirs;
                    (Object.keys(inputs) as (keyof Fields)[]).forEach((key) => {
                        if (before[key] !== value(key)) hints[key]!.textContent = `Now saved by somebody else: ${before[key] || '(empty)'}`;
                    });
                    message.textContent = 'Somebody else changed this in the meantime. Check it, then save again to use yours.';
                } else {
                    message.textContent = `It was not saved (${why(error)}). Please try again.`;
                }
            } finally {
                submit.disabled = cancel.disabled = false;
                submit.textContent = 'Save';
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
    }

    mw.hook('wikipage.content').add(($content: any) => {
        $content.find('.js-utaodo-names').each((_i: number, host: HTMLElement) => {
            setUp(host).catch((e) => { console.error('UtaodoNames:', e); });
        });
    });
})(jQuery, mediaWiki);
