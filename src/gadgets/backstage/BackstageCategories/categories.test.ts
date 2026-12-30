import * as titles from '../BackstageCore/titles.js';
import type { Api, Row } from '../BackstageCore/types.js';
import { applyChanges, cleanName, diffLines } from './category-text.js';
import type { CategoryChange } from './category-text.js';
import { createTool } from './tool.js';

const page = { template: false };
const add = (name: string): CategoryChange => ({ mode: 'add', name });
const remove = (name: string): CategoryChange => ({ mode: 'remove', name });
const replace = (name: string, to: string): CategoryChange => ({ mode: 'replace', name, to });
const text = (t: string, c: CategoryChange[], o = page) => applyChanges(t, c, o).text;

describe('category text', () => {
  it('writes names as MediaWiki does', () => {
    expect([' category:foo_bar ', ':Category: x', 'foo', '歌い手', 'ß'].map(cleanName)).toEqual(['Foo bar', 'X', 'Foo', '歌い手', 'ß']);
  });

  it('ignores case in the first letter only', () => {
    expect(applyChanges('[[Category:UTAITE]]', [remove('Utaite')], page).missing).toHaveLength(1);
    expect(text('[[category:utaite]]\n', [remove('Utaite')])).toBe('');
  });

  it('finds any spelling and keeps the sort key', () => {
    expect(text('x\n[[ category : old_name |Key]]\n', [replace('Old name', 'New')])).toBe('x\n[[Category:New|Key]]\n');
  });

  it('makes no duplicate when the new category is already there', () => {
    expect(text('[[Category:Old|a]]\n[[Category:New|b]]\n', [replace('Old', 'New')])).toBe('[[Category:New|b]]\n');
    expect(text('[[Category:Old]]\n[[Category:Old]]\n', [replace('Old', 'New')])).toBe('[[Category:New]]\n');
  });

  it('leaves links and shown text alone', () => {
    const shown = '[[:Category:Old]] <nowiki>[[Category:Old]]</nowiki> <!-- [[Category:Old]] -->\n'
      + '<pre class="a>b">[[Category:Old]]</pre><syntaxhighlight lang="text">[[Category:Old]]</syntaxhighlight>';
    expect(text(shown, [remove('Old')])).toBe(shown);
    expect(text(shown + '\n[[Category:Old]]', [remove('Old')])).toBe(shown + '\n');
    expect(text('a<nowiki />[[Category:Old]]b', [remove('Old')])).toBe('a<nowiki />b');
  });

  it('takes names with $ as plain text', () => {
    expect(text('[[Category:Old]]', [replace('Old', 'A$&B')])).toBe('[[Category:A$&B]]');
  });

  it('adds once, at the end, and inside noinclude on templates', () => {
    expect(text('Text', [add('A'), add('B')])).toBe('Text\n[[Category:A]]\n[[Category:B]]\n');
    expect(text('Text\n[[Category:a]]', [add('A')])).toBe('Text\n[[Category:a]]');
    expect(text('T<noinclude>\n{{doc}}\n</noinclude>', [add('A')], { template: true })).toBe('T<noinclude>\n{{doc}}\n[[Category:A]]\n</noinclude>');
    expect(text('T', [add('A')], { template: true })).toBe('T<noinclude>\n[[Category:A]]\n</noinclude>');
  });

  it('keeps other categories on the same line', () => {
    expect(text('[[Category:A]][[Category:Old]] [[Category:B]]\n', [remove('Old')])).toBe('[[Category:A]] [[Category:B]]\n');
  });

  it('keeps every branch of a template', () => {
    const tpl = { template: true };
    expect(text('{{#if:x|[[Category:Old]]||[[Category:Old]]}}', [replace('Old', 'New')], tpl)).toBe('{{#if:x|[[Category:New]]||[[Category:New]]}}');
    expect(text('{{#if:x|[[Category:Old]]|[[Category:New]]}}', [replace('Old', 'New')], tpl)).toBe('{{#if:x|[[Category:New]]|[[Category:New]]}}');
  });

  it('leaves a category link that was never closed, and what follows it, alone', () => {
    const open = 'x\n[[Category:Old|Ado\n[[Category:Singers]]\n\nText. See [[Link]] now';
    expect(applyChanges(open, [remove('Old')], page)).toMatchObject({ text: open, done: [] });
  });

  it('adds nothing behind a comment that never ends', () => {
    expect(applyChanges('Text\n<!-- todo', [add('A')], page)).toMatchObject({ text: 'Text\n<!-- todo', done: [], open: true });
    expect(applyChanges('Text <!-- a --> <nowiki/>', [add('A')], page).open).toBe(false);
  });

  it('leaves no line that starts with a blank', () => {
    expect(text('a\n[[Category:Old]] Some text', [remove('Old')])).toBe('a\nSome text');
    // Whatever odd characters the page has, they stay
    const odd = String.fromCharCode(0xFFFD, 32, 0xFFFF, 32, 0xE000, 32, 0xE001);
    expect(text(`[[Category:Old]] ${odd} x`, [remove('Old')])).toBe(`${odd} x`);
  });

  it('shows only the changed lines with one around', () => {
    expect(diffLines('1\n2\n3\n4\n5\n6\n7', '1\nB\n3\n4\n5\n6\nZ').map((l) => l.kind[0] + l.text)).toEqual(['s1', 'r2', 'aB', 's3', 'g…', 's6', 'r7', 'aZ']);
  });
});

describe('Edit categories', () => {
  const tool = createTool(titles);
  let pages: Record<string, any>;
  let writes: any[];
  let rights: string[];
  let members: string[];
  const api: Api = {
    upload: async () => ({}), user: 'Mod', dryRun: false, pause: async () => false,
    can: (r) => rights.indexOf(r) !== -1,
    getAll: async () => members.map((title) => ({ title })),
    get: async (p) => ({ query: { pages: (p.titles as string[]).map((t) => {
      const q = pages[t];
      if (!q) return { title: t, missing: true };
      return {
        title: t, ns: q.ns || 0, contentmodel: q.model || 'wikitext', lastrevid: q.rev || 10, redirect: q.redirect, actions: { edit: true, move: q.move !== false },
        revisions: [{ revid: q.rev || 10, slots: { main: { content: q.text || '' } } }],
        categories: (q.cats || []).map((c: string) => ({ title: 'Category:' + c })),
      };
    }) } }),
    write: async (p) => {
      writes.push(p);
      return p.action === 'edit' ? { edit: { result: 'Success', newrevid: 11 } } : { move: {} };
    },
  };
  const form = (changes: CategoryChange[], more: any = {}) => Object.assign(tool.newForm(), { changes }, more);
  const renaming = { what: 'rename', from: 'Old', to: 'New' };

  beforeEach(() => { pages = {}; writes = []; rights = ['move-categorypages']; members = []; });

  it('shows each change before saving, and why a page is left out', async () => {
    pages = {
      A: { text: 'x\n[[Category:Old]]' }, Data: { model: 'json' }, B: { text: 'y' }, C: { text: '{{T}}', cats: ['Old'] },
      'User blog:X/1': { ns: 3000, text: '[[Category:Old]]' },
    };
    const rows = await tool.check(['A', 'Data', 'B', 'C', 'User blog:X/1'], form([remove('Old')]), api);
    expect(rows.map((r) => [r.state, r.selected, r.notes[0]])).toEqual([
      ['ready', true, undefined],
      ['blocked', false, 'Not a wikitext page (json)'],
      ['skipped', false, 'Nothing to change'],
      ['skipped', false, 'Old comes from a template, so it can’t be changed on this page'],
      ['warning', true, 'A blog: a filter may refuse edits to other people’s blogs'],
    ]);
    expect(rows[0].data.diff).toContainEqual({ kind: 'removed', text: '[[Category:Old]]' });
    expect(writes).toEqual([]);
  });

  it('warns about templates, and blocks pages where an addition could not work', async () => {
    pages = { 'Template:T': { ns: 10, text: '[[Category:Old]]' }, Open: { text: 'x <!-- y' } };
    const [t] = await tool.check(['Template:T'], form([remove('Old')]), api);
    expect(t.notes[0]).toContain('every page that uses it');
    expect((await tool.check(['Open'], form([add('B')]), api))[0].state).toBe('blocked');
  });

  it('saves against the checked revision, with a clear summary', async () => {
    pages = { A: { text: 'x' } };
    const f = form([add('B')], { note: 'cleanup' });
    const [row] = await tool.check(['A'], f, api);
    expect(row.data.diff).toEqual([{ kind: 'same', text: 'x' }, { kind: 'added', text: '[[Category:B]]' }]);
    expect(await tool.run(row, f, api)).toEqual({ undo: { kind: 'edit', revid: 11 } });
    expect(writes[0]).toMatchObject({ action: 'edit', title: 'A', text: 'x\n[[Category:B]]\n', baserevid: 10, nocreate: true, minor: true,
      summary: 'Backstage: added [[:Category:B]] (cleanup)' });
  });

  it('does not save over an edit made after the check', async () => {
    pages = { A: { text: 'x' } };
    const [row] = await tool.check(['A'], form([add('B')]), api);
    pages.A.rev = 12;
    await expect(tool.run(row, form([add('B')]), api)).rejects.toThrow('changed after the check');
    expect(writes).toEqual([]);
  });

  it('undoes its own edit, but not when the page changed since', async () => {
    pages = { A: { rev: 11 } };
    const row = { title: 'A', data: {}, result: { undo: { kind: 'edit', revid: 11 } } } as unknown as Row;
    await tool.undo!(row, api);
    expect(writes[0]).toMatchObject({ action: 'edit', undo: 11, baserevid: 11 });
    pages.A.rev = 12;
    await expect(tool.undo!(row, api)).rejects.toThrow('by hand');
    expect(writes).toHaveLength(1);
  });

  it('renames the category page first, then its members', async () => {
    pages = { 'Category:Old': { ns: 14 }, A: { text: '[[Category:Old|k]]' } };
    members = ['A'];
    const f = form([], renaming);
    const rows = await tool.check([], f, api);
    expect(rows.map((r) => [r.id, r.title, !!r.haltOnFail])).toEqual([[0, 'Category:Old', true], [1, 'A', false]]);
    await tool.run(rows[0], f, api);
    await tool.run(rows[1], f, api);
    expect(writes[0]).toMatchObject({ action: 'move', from: 'Category:Old', to: 'Category:New', noredirect: false });
    expect(writes[1].text).toBe('[[Category:New|k]]');
  });

  it('a rename can be finished later, or merge into an existing category', async () => {
    pages = { 'Category:New': { ns: 14 }, A: { text: '[[Category:Old]]' } };
    members = ['A'];
    expect((await tool.check([], form([], renaming), api)).map((r) => r.state)).toEqual(['skipped', 'ready']);
    pages['Category:Old'] = { ns: 14 };
    expect((await tool.check([], form([], renaming), api))[0].notes[0]).toContain('already exists');
  });

  it('does not touch the members when the category page can’t be moved', async () => {
    pages = { 'Category:Old': { ns: 14, move: false } };
    await expect(tool.check([], form([], renaming), api)).rejects.toThrow('You can’t move this page');
  });

  it('says what is wrong with the form', () => {
    const problem = (f: any) => tool.problem(f, api);
    expect(problem(form([add('')]))).toBe('Fill in every category name');
    expect(problem(form([add('A'), remove('category:a')]))).toBe('“A” is in more than one change');
    expect(problem(form([replace('A', 'a')]))).toBe('The old and the new category are the same');
    expect(problem(form([add('A|B')]))).toBe('“A|B” is not a valid category name');
    expect(problem(form([add('A')]))).toBeNull();
    rights = [];
    expect(problem(form([], renaming))).toBe('Only people who can move category pages can rename one');
  });
});
