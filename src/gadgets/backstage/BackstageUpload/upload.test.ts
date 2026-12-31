import * as Vue from 'vue';
import type { Api, Row } from '../BackstageCore/types.js';
import { createFields } from './fields.js';
import { fileName, nameOf, pageText, parseLicenses, renamed } from './names.js';
import { dropped, typeOf, visible } from './prepare.js';
import { createTool } from './tool.js';
import type { Card, Prepare, Store } from './types.js';

const LICENSES = '* Creative Commons:\n** Cc-by-4.0|Creative Commons Attribution\n* Media categories:\n** Utaite\n*** Official Avatars|OFFICIAL avatars\n** Media\n*** Single and Album Covers|Single & ALBUM covers\n* Other:\n** Self|Own work';
const card = (more: Partial<Card> = {}): Card => ({
  key: 'k1', name: 'Cover', ext: 'webp', source: 'https://a.example/1', license: 'Self', description: '', from: 'cover.webp', fromSize: 9, size: 9,
  note: '9 bytes', sha1: 'aa', problem: '', preparing: false, ...more,
});

describe('names and text', () => {
  it('reads licenses with their headings', () => {
    expect(parseLicenses(LICENSES)).toEqual([
      { label: 'Creative Commons', items: [{ value: 'Cc-by-4.0', label: 'Creative Commons Attribution' }] },
      { label: 'Media categories · Utaite', items: [{ value: 'Official Avatars', label: 'OFFICIAL avatars' }] },
      { label: 'Media categories · Media', items: [{ value: 'Single and Album Covers', label: 'Single & ALBUM covers' }] },
      { label: 'Other', items: [{ value: 'Self', label: 'Own work' }] },
    ]);
    expect(parseLicenses('-')).toEqual([]);
  });

  it('makes names a file can have', () => {
    expect(nameOf('歌い手_a:b [1].JPG')).toEqual({ name: '歌い手 a-b -1-', ext: 'jpg' });
    expect(nameOf('no ending')).toEqual({ name: 'no ending', ext: '' });
    expect(fileName(card({ name: ' A/B.webp ' }))).toBe('A-B.webp');
    expect(fileName(card({ name: 'Vol. 2' }))).toBe('Vol. 2.webp');
    // The type comes from the content, so another ending stays part of the name
    expect(fileName(card({ name: 'A.png' }))).toBe('A.png.webp');
  });

  it('renames in front, plainly and by pattern', () => {
    expect(renamed('IMG_1', '', 'Trip ', false)).toBe('Trip IMG_1');
    expect(renamed('a.b a.b', 'a.b', '$&', false)).toBe('$& $&');
    expect(renamed('IMG_12', '^IMG_(\\d+)', 'Trip-$1', true)).toBe('Trip-12');
    expect(() => renamed('x', '(', '', true)).toThrow();
  });

  it('writes the page as the wiki’s own form does', () => {
    expect(pageText(' [https://x X] ', 'By **', 'Self')).toBe('== Summary ==\nSource: [https://x X]\n\nBy **\n\n== Licensing ==\n{{Self}}');
    expect(pageText('', '', 'Self')).toBe('== Licensing ==\n{{Self}}');
    expect(pageText('', '', '')).toBe('');
  });

  it('knows a file by its first bytes', () => {
    const b = (s: string) => Uint8Array.from(Array.from(s).map((c) => c.charCodeAt(0)));
    expect([b('\xff\xd8\xff\xe0'), b('\x89PNG\r\n'), b('GIF89a'), b('RIFF1234WEBPVP8 '), b('RIFF1234WAVE'), b('<svg')].map(typeOf))
      .toEqual(['jpg', 'png', 'gif', 'webp', '', '']);
  });

  it('finds the files in folders, however many parts they come in', async () => {
    const file = (name: string) => ({ isFile: true, file: (ok: any) => ok({ name }) });
    const folder = (...parts: any[][]) => ({ isFile: false, createReader: () => { const p = parts.slice(); return { readEntries: (ok: any) => ok(p.shift() || []) }; } });
    const item = (entry: any) => ({ kind: 'file', webkitGetAsEntry: () => entry });
    const found = await dropped({ files: [], items: [item(file('a')), item(folder([file('b'), file('.DS_Store')], [folder([file('c')])])), { kind: 'string' }] } as any);
    expect(found.map((f) => f.name)).toEqual(['a', 'b', 'c']);
    expect(visible([{ name: 'Thumbs.db' }, { name: 'x' }] as File[])).toHaveLength(1);
  });
});

describe('check and upload', () => {
  let store: Store;
  let rights: string[];
  let files: Record<string, { sha1: string; timestamp: string; repo?: string }>;
  let more: Record<string, any>;
  let deleted: string[];
  let archived: string[];
  let pauses: number[];
  let during: () => void;
  let sent: any[];
  let written: any[];
  let answer: any;
  let dryRun: boolean;
  const tool = () => createTool(store, async () => { throw new Error('unused'); });

  const api = (): Api => ({
    user: 'Ed', dryRun, can: (r) => rights.indexOf(r) !== -1, getAll: async () => [], pause: async (s) => { pauses.push(s); return true; },
    get: async (p: any) => {
      if (p.meta) return { query: { fileextensions: [{ ext: 'png' }, { ext: 'webp' }], allmessages: [{ name: 'licenses', content: LICENSES }] } };
      if (p.list) {
        return { query: {
          allimages: p.aisha1 ? Object.keys(files).filter((t) => files[t].sha1 === p.aisha1).map((title) => ({ title })) : undefined,
          filearchive: p.fasha1 && archived.indexOf(p.fasha1) !== -1 ? [{ name: 'Gone.webp' }] : undefined,
          logevents: deleted.indexOf(p.letitle) !== -1 ? [{ timestamp: 'x' }] : [],
        } };
      }
      const normalized: any[] = [];
      const pages = p.titles.map((from: string) => {
        const name = from.slice(5);
        const title = 'File:' + name[0].toUpperCase() + name.slice(1);
        if (title !== from) normalized.push({ from, to: title });
        const f = files[title];
        return { ns: 6, title, missing: !f || !!f.repo, imagerepository: f ? f.repo || 'local' : '', imageinfo: f && [{ ...f, thumburl: 'https://wiki/t.png' }], actions: { edit: true, upload: true }, ...more[title] };
      });
      return { query: { normalized, pages } };
    },
    write: async (p) => { written.push(p); return { upload: { result: 'Success' } }; },
    upload: async (blob, p) => { if (dryRun) throw new Error('sent in a dry run'); sent.push([blob, p]); during(); return { upload: answer }; },
  });
  const form = (cards: Card[], o: any = {}) => ({ files: cards, license: '', source: '', description: '', note: '', ...o });
  const check = (cards: Card[], o: any = {}) => {
    cards.forEach((c) => { if (!store[c.key]) store[c.key] = { blob: new Blob([c.key]), picture: 'blob:' + c.key }; });
    return tool().check([], form(cards, o), api());
  };
  const run = (row: Row, cards: Card[], o: any = {}) => tool().run(row, form(cards, o), api());

  beforeEach(() => { store = {}; rights = ['upload', 'reupload']; files = {}; more = {}; deleted = []; archived = []; pauses = []; during = () => undefined; sent = []; written = []; answer = { result: 'Success' }; dryRun = false; });

  it('uploads with the card’s own words before those for all files', async () => {
    const cards = [card({ name: 'one', key: 'a', sha1: '1' }), card({ name: 'two', key: 'b', sha1: '2', source: '', license: '', description: 'D' })];
    const all = { source: 'S', license: 'Official Avatars', description: 'All' };
    const rows = await check(cards, all);
    expect(rows.map((r) => [r.title, r.state])).toEqual([['File:One.webp', 'ready'], ['File:Two.webp', 'ready']]);
    expect(rows[1].notes).toEqual(['License: OFFICIAL avatars', 'Source: S']);
    for (const row of rows) expect(await run(row, cards, all)).toEqual({ message: 'Uploaded' });
    expect(sent[0][0]).toBe(store.a.blob);
    expect(sent[0][1]).toEqual({ filename: 'One.webp', comment: 'Source: https://a.example/1 (via Backstage)', text: pageText('https://a.example/1', 'All', 'Self') });
    expect(sent[1][1].text).toBe(pageText('S', 'D', 'Official Avatars'));
    // Never on the first try: the wiki's warnings are the last guard
    expect(sent.some(([, p]) => 'ignorewarnings' in p)).toBe(false);
  });

  it.each([
    [{ ext: 'jpg' }, /doesn’t take \.jpg/], [{ license: '' }, /Choose a license/], [{ license: 'Gone' }, /no longer/], [{ problem: 'Broken' }, /^Broken$/],
    [{ name: '' }, /Give this file a name/], [{ name: '歌'.repeat(80) }, /too long/], [{ ext: '' }, /no ending/],
  ])('blocks %j', async (o, why) => {
    const [row] = await check([card(o)]);
    expect([row.state, row.selected]).toEqual(['blocked', false]);
    expect(row.notes[0]).toMatch(why);
  });

  it('blocks a file the browser lost, a double name and a name that is not allowed', async () => {
    store = {};
    expect((await tool().check([], form([card()]), api()))[0].notes[0]).toMatch(/no longer has this file/);
    const twice = await check([card({ key: 'a', name: 'x' }), card({ key: 'b', name: 'X', sha1: 'bb' })]);
    expect(twice.map((r) => r.state)).toEqual(['blocked', 'blocked']);
    more['File:Cover.webp'] = { actions: { edit: true, upload: false } };
    expect((await check([card()]))[0].state).toBe('blocked');
    more['File:Cover.webp'] = { invalid: true };
    expect((await check([card()]))[0].state).toBe('blocked');
  });

  it('leaves replacing and doubtful files to the user, but not a missing source', async () => {
    files['File:Cover.webp'] = { sha1: 'old', timestamp: 't1' };
    files['File:Twin.webp'] = { sha1: 'cc', timestamp: 't1' };
    deleted = ['File:Was.webp'];
    const cards = [card(), card({ key: 'b', name: 'B', sha1: 'cc' }), card({ key: 'c', name: 'Was', sha1: 'dd' }), card({ key: 'd', name: 'D', sha1: 'ee', source: '' }), card({ key: 'e', name: 'E', sha1: 'ee' })];
    const rows = await check(cards);
    const ticked = tool().warningsSelected as (row: Row) => boolean;
    expect(rows.map((r) => [r.state, ticked(r)])).toEqual([['warning', false], ['warning', false], ['warning', false], ['warning', true], ['warning', false]]);
    expect(rows[0].data.pictures).toEqual([{ src: 'https://wiki/t.png', label: 'Now on the wiki' }, { src: 'blob:k1', label: 'New' }]);
    expect(rows[1].notes.join()).toContain('File:Twin.webp');
    expect(rows[4].notes.join()).toContain('same file as “File:D.webp”');
    expect(tool().action(5, rows)).toBe('Upload 4 files, replace 1');
    expect(tool().action(1, rows.slice(0, 1))).toBe('Replace 1 file');
    expect(tool().action(1, rows.slice(1, 2))).toBe('Upload 1 file');
  });

  it('never offers to replace what the user may not replace', async () => {
    files['File:Cover.webp'] = { sha1: 'old', timestamp: 't1' };
    rights = ['upload'];
    expect((await check([card()]))[0].state).toBe('blocked');
    files['File:Cover.webp'].repo = 'commons';
    rights = ['upload', 'reupload'];
    expect((await check([card()]))[0].state).toBe('blocked');
  });

  it('skips a file that is there already', async () => {
    files['File:Cover.webp'] = { sha1: 'aa', timestamp: 't1' };
    const [row] = await check([card()]);
    expect(row.state).toBe('skipped');
    expect(await run(row, [card()])).toMatchObject({ skipped: true });
    expect(sent).toEqual([]);
  });

  it('replaces only the version that was shown', async () => {
    files['File:Cover.webp'] = { sha1: 'old', timestamp: 't1' };
    const cards = [card()];
    const [row] = await check(cards);
    answer = { result: 'Warning', filekey: 'f1', warnings: { exists: 'Cover.webp' } };
    expect(await run(row, cards, { note: 'Sharper' })).toEqual({ message: 'Replaced' });
    expect(written).toEqual([expect.objectContaining({ action: 'upload', filekey: 'f1', ignorewarnings: true, filename: 'Cover.webp', comment: 'Sharper (via Backstage)' })]);
    files['File:Cover.webp'] = { sha1: 'newer', timestamp: 't2' };
    await expect(run(row, cards)).rejects.toThrow(/changed since the check/);
    delete files['File:Cover.webp'];
    await expect(run(row, cards)).rejects.toThrow(/changed since the check/);
    expect(sent).toHaveLength(1);
  });

  it('never writes over a file that came meanwhile', async () => {
    const cards = [card()];
    const [row] = await check(cards);
    // Seen just before
    files['File:Cover.webp'] = { sha1: 'zz', timestamp: 't9' };
    await expect(run(row, cards)).rejects.toThrow(/meanwhile/);
    expect(sent).toEqual([]);
    // Or only by the wiki
    files = {};
    for (const warnings of [{ exists: 'Cover.webp' }, { 'was-deleted': 'x', exists: 'Cover.webp' }, { nochange: {} }, { badfilename: 'Cover-.webp' }, { duplicate: ['Other.webp'] }, { unheard: 1 }]) {
      answer = { result: 'Warning', filekey: 'f', warnings };
      await expect(run(row, cards)).rejects.toThrow();
    }
    expect(written).toEqual([]);
  });

  it('goes on over warnings that were shown, or do no harm, and names those', async () => {
    files['File:Twin a.webp'] = { sha1: 'aa', timestamp: 't' };
    const cards = [card()];
    const [row] = await check(cards);
    answer = { result: 'Warning', filekey: 'f', warnings: { duplicate: ['Twin_a.webp'], 'bad-prefix': 'IMG' } };
    expect((await run(row, cards)).message).toMatch(/^Uploaded\. The name looks like one a camera gave it$/);
    answer.warnings.duplicate.push('Third.webp');
    await expect(run(row, cards)).rejects.toThrow(/Third/);
  });

  it('takes the same file twice when both were ticked', async () => {
    const cards = ['a', 'b', 'c'].map((key) => card({ key, name: key }));
    const rows = await check(cards);
    expect(rows.map((r) => r.state)).toEqual(['ready', 'warning', 'warning']);
    answer = { result: 'Warning', filekey: 'f', warnings: { duplicate: ['A.webp', 'B.webp'] } };
    expect((await run(rows[2], cards)).message).toBe('Uploaded');
    await expect(run(rows[1], cards)).rejects.toThrow(/B\.webp/);
  });

  it('never takes a name that forwards for the file it leads to', async () => {
    files['File:Cover.webp'] = { sha1: 'other', timestamp: 't1' };
    const cards = [card()];
    const [row] = await check(cards);
    more['File:Cover.webp'] = { redirect: true };
    expect((await check(cards))[0]).toMatchObject({ state: 'blocked', notes: [expect.stringMatching(/forwards/)] });
    await expect(run(row, cards)).rejects.toThrow(/forwards/);
    expect(sent).toEqual([]);
    // And when only the wiki notices that there is no file to replace
    more = {};
    answer = { result: 'Warning', filekey: 'f', warnings: { 'page-exists': 'Cover.webp' } };
    await expect(run(row, cards)).rejects.toThrow(/no longer finds the file/);
    expect(written).toEqual([]);
  });

  it('can go back to an older version of a file, and says so', async () => {
    files['File:Cover.webp'] = { sha1: 'old', timestamp: 't1' };
    const cards = [card()];
    const [row] = await check(cards);
    answer = { result: 'Warning', filekey: 'f', warnings: { exists: 'Cover.webp', duplicateversions: ['2024'] } };
    expect((await run(row, cards)).message).toBe('Replaced. The file had this content before');
  });

  it('asks before a deleted file comes back', async () => {
    archived = ['aa'];
    const cards = [card()];
    rights.push('deletedhistory');
    const [seen] = await check(cards);
    expect([seen.state, (tool().warningsSelected as any)(seen)]).toEqual(['warning', false]);
    answer = { result: 'Warning', filekey: 'f', warnings: { 'duplicate-archive': 'Gone.webp' } };
    expect((await run(seen, cards)).message).toBe('Uploaded. The same file was deleted before');
  });

  it('asks at the next check about what only the wiki could know', async () => {
    const t = tool();
    const cards = [card()];
    store.k1 = { blob: new Blob(['x']), picture: '' };
    const again = async () => (await t.check([], form(cards), api()))[0];
    const first = await again();
    expect(first.state).toBe('ready');
    answer = { result: 'Warning', filekey: 'f', warnings: { duplicate: ['On_Commons.webp'], 'duplicate-archive': '' } };
    await expect(t.run(first, form(cards), api())).rejects.toThrow(/On Commons\.webp\. Check again/);
    const second = await again();
    expect(second.notes.join()).toMatch(/File:On Commons\.webp.*deleted before/);
    expect((await t.run(second, form(cards), api())).message).toBe('Uploaded. The same file was deleted before');
  });

  it('looks again before the wiki stops objecting, and keeps to its pace', async () => {
    files['File:Cover.webp'] = { sha1: 'old', timestamp: 't1' };
    const cards = [card()];
    const [row] = await check(cards);
    answer = { result: 'Warning', filekey: 'f', warnings: { exists: 'Cover.webp' } };
    during = () => { files['File:Cover.webp'] = { sha1: 'somebody', timestamp: 't2' }; };
    await expect(run(row, cards)).rejects.toThrow(/changed since the check/);
    expect(written).toEqual([]);
    expect(pauses).toEqual([4, 4]);
  });

  it('knows when there is something to lose, and lets go of it', () => {
    (URL as any).revokeObjectURL = jest.fn();
    const t = tool();
    expect(t.holds!(form([card()]))).toBe(false);
    expect(t.holds!(form([], { reading: true }))).toBe(true);
    store.k1 = { blob: new Blob(['x']), picture: 'blob:p' };
    expect(t.holds!(form([card()]))).toBe(true);
    t.clear!();
    expect(store).toEqual({});
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:p');
  });

  it('sends nothing in a dry run', async () => {
    dryRun = true;
    const cards = [card()];
    expect(await run((await check(cards))[0], cards)).toEqual({ message: 'Would be uploaded' });
    expect(written).toEqual([]);
  });

  it('does not call an unclear answer a success', async () => {
    const cards = [card()];
    const [row] = await check(cards);
    answer = { result: 'Poll' };
    await expect(run(row, cards)).rejects.toThrow(/Look for it/);
  });

  it('limits people who can’t delete, and waits for files in preparation', () => {
    const t = tool();
    const many = form(Array.from({ length: 51 }, (_, i) => card({ key: 'k' + i })));
    expect(t.problem(many, api())).toBe('At most 50 files at a time. Remove 1');
    rights.push('delete');
    expect(t.problem(many, api())).toBeNull();
    expect(t.problem(form([card({ preparing: true })]), api())).toMatch(/still being prepared/);
    expect(t.problem(form([]), api())).toBe('Add at least one file');
    expect(t.gap!(api())).toBe(7600);
  });
});

describe('the cards', () => {
  const input = (tag: string) => ({ props: ['modelValue'], emits: ['update:modelValue'], render(this: any) { return Vue.h(tag, { value: this.modelValue, onInput: (e: any) => this.$emit('update:modelValue', e.target.value) }); } });
  const box = (tag: string) => ({ render(this: any) { return Vue.h(tag, Object.values(this.$slots).map((s: any) => s())); } });
  let store: Store;
  let form: any;
  let view: any;
  let can: boolean;
  const settle = async () => { for (let i = 0; i < 40; i++) { await Promise.resolve(); await Vue.nextTick(); } };
  const file = (name: string, size = 3) => new File(['x'.repeat(size)], name);

  async function open(prepare: Prepare, files: Card[] = []) {
    store = {};
    form = Vue.reactive({ files, license: '', source: '', description: '', note: '' });
    const api = { can: () => can, get: async () => ({ query: { fileextensions: [{ ext: 'webp' }], allmessages: [{ content: LICENSES }] } }) };
    document.body.innerHTML = '<div id="r"></div>';
    const app = Vue.createApp({ render: () => Vue.h(createFields(store, prepare), { form, api, ref: (v: any) => { view = v; } }) });
    ['CdxTextInput', 'CdxTextArea'].forEach((n) => app.component(n, input(n === 'CdxTextArea' ? 'textarea' : 'input')));
    ['CdxField', 'CdxMessage'].forEach((n) => app.component(n, box('div')));
    app.component('CdxButton', box('button'));
    app.component('CdxCheckbox', box('label'));
    app.component('CdxSelect', { props: ['selected', 'menuItems'], render: () => Vue.h('select') });
    app.mount('#r');
    await settle();
  }
  const good: Prepare = async (f) => ({ blob: new Blob(['made']), ext: 'webp', sha1: 'h' + f.name, picture: 'blob:x', note: 'JPG → WebP' });
  beforeEach(() => { can = true; (URL as any).revokeObjectURL = jest.fn(); });

  it('prepares one file at a time and shows a file name as text', async () => {
    let now = 0;
    let most = 0;
    await open(async (f) => { most = Math.max(most, ++now); await Promise.resolve(); now--; return good(f); });
    const evil = '<img src=x onerror=alert(1)>.jpg';
    view.add([file('a.jpg'), file(evil)]);
    await settle();
    expect(most).toBe(1);
    expect(form.files.map((c: Card) => [c.name, c.ext, c.preparing, c.sha1])).toEqual([['a', 'webp', false, 'ha.jpg'], ['-img src=x onerror=alert(1)-', 'webp', false, 'h' + evil]]);
    expect(document.querySelector('img[onerror]')).toBeNull();
    // Only text in the form: it is copied and saved
    expect(JSON.parse(JSON.stringify(form.files))).toEqual(form.files);
  });

  it('keeps a file that can’t be read on the list, with the reason', async () => {
    await open(async () => { throw new Error('Damaged'); });
    view.add([file('a.jpg')]);
    await settle();
    expect(document.body.textContent).toContain('Damaged');
    expect(form.files[0].problem).toBe('Damaged');
  });

  it('gives a card from the history its file back', async () => {
    await open(good, [card({ from: 'old.jpg', fromSize: 3, name: 'Kept name' })]);
    expect(document.body.textContent).toContain('no longer has old.jpg');
    view.add([file('old.jpg', 4), file('old.jpg', 3)]);
    await settle();
    expect(form.files.map((c: Card) => c.name)).toEqual(['Kept name', 'old']);
    expect(store.k1).toBeTruthy();
    expect(document.body.textContent).not.toContain('no longer has');
  });

  it('takes 50 files from people who can’t delete', async () => {
    can = false;
    await open(good);
    view.add(Array.from({ length: 52 }, (_, i) => file(i + '.jpg')));
    await settle();
    expect(form.files).toHaveLength(50);
    expect(document.body.textContent).toContain('2 were left out');
  });

  it('renames all files, and says when the pattern is wrong', async () => {
    await open(good);
    view.add([file('IMG_1.jpg'), file('b.jpg')]);
    await settle();
    Object.assign(view, { find: 'IMG (\\d)', put: 'Trip $1', regex: true });
    expect(view.changes).toBe(1);
    view.rename();
    expect(form.files.map((c: Card) => c.name)).toEqual(['Trip 1', 'b']);
    Object.assign(view, { find: '(', put: '', regex: true });
    view.rename();
    await settle();
    expect(document.body.textContent).toContain('not a valid regular expression');
  });

  it('leaves text dragged into a field to the browser', async () => {
    await open(good);
    for (const name of ['dragenter', 'dragover', 'drop']) {
      const e: any = new Event(name, { bubbles: true, cancelable: true });
      e.dataTransfer = { files: [], items: [], types: ['text/plain'] };
      document.querySelector('.bs-drop')!.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    }
    expect(view.over).toBe(0);
  });

  it('forgets a file that was removed while it was prepared', async () => {
    let finish: any;
    await open((f) => new Promise((resolve) => { finish = async () => resolve(await good(f)); }));
    view.add([file('a.jpg')]);
    await settle();
    view.remove(form.files[0]);
    await finish();
    await settle();
    expect(store).toEqual({});
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('takes no drops while the page is busy', async () => {
    await open(good);
    const drop = async () => {
      const e: any = new Event('drop', { bubbles: true, cancelable: true });
      e.dataTransfer = { files: [file('a.jpg')], items: [], types: ['Files'] };
      document.querySelector('.bs-drop')!.dispatchEvent(e);
      await settle();
      return e.defaultPrevented;
    };
    const set = document.createElement('fieldset');
    const root = document.getElementById('r')!;
    root.parentNode!.insertBefore(set, root);
    set.appendChild(root);
    set.disabled = true;
    // Still kept from the browser, which would open the file instead of the page
    expect(await drop()).toBe(true);
    expect(form.files).toHaveLength(0);
    set.disabled = false;
    await drop();
    expect(form.files).toHaveLength(1);
  });

  it('lets go of a removed file', async () => {
    await open(good);
    view.add([file('a.jpg')]);
    await settle();
    view.remove(form.files[0]);
    await settle();
    expect(form.files).toEqual([]);
    expect(store).toEqual({});
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});
