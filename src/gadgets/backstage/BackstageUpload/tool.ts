/** Upload files: what would happen to each file, and the upload itself. */
import type { Api, Form, Row, RowResult, Tool } from '../BackstageCore/types.js';
import { createFields } from './fields.js';
import { known, MOST } from './known.js';
import { fileName, pageText } from './names.js';
import type { Card, Prepare, Store } from './types.js';

const BATCH = 50;
/** 8 a minute, with a little room: MediaWiki's limit for new accounts */
const SLOW = 7600;
/** MediaWiki's limit for the name of a file, in bytes */
const LONGEST = 240;

/** The version that Replace would replace */
interface Current { sha1: string; timestamp: string }

/** What only the wiki knew, until it refused the file for it: copies in shared files, or deleted ones */
interface Told { same: string[]; archived: boolean }

const FORWARDS = 'This name forwards to another file. Choose another name, or change the forwarding on the wiki first';

const several = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const bytes = (text: string): number => unescape(encodeURIComponent(text)).length;
const spaces = (name: string): string => name.replace(/_/g, ' ');

/** What a card says, or else what is said for all files. */
export const settled = (card: Card, form: Form, part: 'source' | 'license' | 'description'): string =>
  String(card[part] || '').trim() || String(form[part] || '').trim();

async function current(title: string, api: Api): Promise<Current | null> {
  const { query } = await api.get({ action: 'query', prop: 'info|imageinfo', iiprop: 'sha1|timestamp', titles: [title] });
  const page = query.pages[0];
  // Asked for a redirect, the wiki shows the file it leads to
  if (page.redirect) throw new Error(FORWARDS);
  const info = page.imagerepository === 'local' && page.imageinfo && page.imageinfo[0];
  return info ? { sha1: info.sha1, timestamp: info.timestamp } : null;
}

const list = (value: any): string[] => (Array.isArray(value) ? value : [value]).map((v) => spaces(String(v)));

/** Harmless: they are said in the result. Everything else stops the row. */
const WORDS: Record<string, (value: any) => string> = {
  'was-deleted': () => 'A file with this name was deleted before',
  'duplicate-archive': () => 'The same file was deleted before',
  duplicateversions: () => 'The file had this content before',
  'page-exists': () => 'The file page was there already, so its text was kept',
  'exists-normalized': (v) => `There is a file with nearly the same name: ${list(v).join(', ')}`,
  'bad-prefix': () => 'The name looks like one a camera gave it',
  'large-file': () => 'This is a big file',
  thumb: () => 'The name looks like the one of a small preview',
  'thumb-name': () => 'The name looks like the one of a small preview',
};

/** Right before writing: nothing but what was shown may be there. */
function unchanged(there: Current | null, replace: Current | undefined): void {
  if (there && !replace) throw new Error('Somebody uploaded a file with this name meanwhile. Check again');
  if (replace && (!there || there.sha1 !== replace.sha1 || there.timestamp !== replace.timestamp)) {
    throw new Error('The file on the wiki changed since the check. Check again');
  }
}

export function createTool(store: Store, prepare: Prepare): Tool {
  const told: Record<string, Told> = Object.create(null);

  return {
    id: 'upload',
    label: 'Upload files',
    noun: 'file',
    needsReason: false,
    // These would put a file where one is, was, or where the same one is already
    warningsSelected: (row) => !row.data.replace && !row.data.doubt,
    gap: (api) => (api.can('noratelimit') ? 1000 : SLOW),
    fields: createFields(store, prepare),
    newForm: () => ({ files: [] as Card[], license: '', source: '', description: '', note: '' }),
    needsList: () => false,
    holds: (form) => !!form.reading || form.files.some((card: Card) => card.preparing || !!store[card.key]),
    clear() {
      Object.keys(store).forEach((key) => {
        if (store[key].picture) URL.revokeObjectURL(store[key].picture);
        delete store[key];
      });
    },
    settings: () => [],
    action(count, rows) {
      const replaced = rows.filter((row) => row.data.replace).length;
      const added = count - replaced;
      const upload = added || !replaced ? `Upload ${several(added, 'file', 'files')}` : '';
      return upload && replaced ? `${upload}, replace ${replaced}` : upload || `Replace ${several(replaced, 'file', 'files')}`;
    },

    problem(form, api) {
      if (form.reading) return 'What you dropped is still being read. Try again in a moment';
      if (!form.files.length) return 'Add at least one file';
      if (form.files.some((card: Card) => card.preparing)) return 'Some files are still being prepared. Try again in a moment';
      const over = form.files.length - MOST;
      return over > 0 && !api.can('delete') ? `At most ${MOST} files at a time. Remove ${over}` : null;
    },

    async check(_inputs, form, api) {
      const { types, licenses } = await known(api);
      const names: Record<string, string> = Object.create(null);
      licenses.forEach((group) => group.items.forEach((item) => { names[item.value] = item.label; }));
      const cards: Card[] = form.files;
      const rows: Row[] = cards.map((card, id) => ({
        id, input: card.from, title: `File:${fileName(card)}`, state: 'ready', notes: [], selected: true, data: { key: card.key },
      }));
      const block = (row: Row, why: string): void => { row.state = 'blocked'; row.selected = false; row.notes = [why]; };
      const skip = (row: Row, why: string): void => { row.state = 'skipped'; row.selected = false; row.notes = [why]; };
      const open = (): Row[] => rows.filter((row) => row.state === 'ready');

      open().forEach((row) => {
        const card = cards[row.id];
        const license = settled(card, form, 'license');
        if (card.problem) return block(row, card.problem);
        if (!store[card.key]) return block(row, 'The browser no longer has this file. Go back and pick it again');
        if (!card.ext) return block(row, 'This file has no ending that says what it is');
        if (types.indexOf(card.ext) === -1) return block(row, `The wiki doesn’t take .${card.ext} files. It takes ${types.join(', ')}`);
        if (!fileName(card).slice(0, -card.ext.length - 1).trim()) return block(row, 'Give this file a name');
        if (bytes(fileName(card)) > LONGEST) return block(row, 'This name is too long');
        if (licenses.length && !license) return block(row, 'Choose a license');
        if (license && licenses.length && !names[license]) block(row, `“${license}” is no longer in the wiki’s list of licenses`);
      });

      const pages: Record<string, any> = Object.create(null);
      for (let i = 0, asked = open(); i < asked.length; i += BATCH) {
        const batch = asked.slice(i, i + BATCH);
        const { query = {} } = await api.get({
          action: 'query', prop: 'info|imageinfo', iiprop: 'sha1|timestamp|url', iiurlwidth: 240, intestactions: 'edit|upload', titles: batch.map((row) => row.title),
        });
        const now: Record<string, string> = Object.create(null);
        (query.normalized || []).forEach((n: any) => { now[n.fromencoded ? decodeURIComponent(n.from) : n.from] = n.to; });
        (query.pages || []).forEach((p: any) => { pages[p.title] = p; });
        batch.forEach((row) => {
          const page = pages[now[row.title] || row.title];
          if (!page || page.invalid || page.ns !== 6) block(row, 'Not a valid name for a file');
          else row.title = page.title;
        });
      }

      const wanted: Record<string, number> = Object.create(null);
      open().forEach((row) => { wanted[row.title] = (wanted[row.title] || 0) + 1; });
      open().forEach((row) => { if (wanted[row.title] > 1) block(row, `${wanted[row.title]} files here have this name. Rename them`); });

      open().forEach((row) => {
        const card = cards[row.id];
        const page = pages[row.title];
        if (page.redirect) return block(row, FORWARDS);
        const info = page.imageinfo && page.imageinfo[0];
        const local = page.imagerepository === 'local' && info;
        const warn = (note: string): void => { row.state = 'warning'; row.notes.push(note); };
        if (page.actions && (page.actions.edit === false || page.actions.upload === false)) return block(row, 'You can’t upload under this name');
        if (local && card.sha1 && info.sha1 === card.sha1) return skip(row, 'Already on the wiki, exactly this file');
        if (local && !api.can('reupload')) return block(row, 'This name is taken, and you can’t replace files');
        if (info && !local && !api.can('reupload-shared')) return block(row, 'A shared file that this wiki uses has this name');

        const license = settled(card, form, 'license');
        const source = settled(card, form, 'source');
        const picture = store[card.key].picture;
        row.data.pictures = picture ? [{ src: picture, label: local ? 'New' : '' }] : [];
        if (local) {
          row.data.replace = { sha1: info.sha1, timestamp: info.timestamp } as Current;
          warn('This name is taken. Tick it to replace the file there. Its page keeps its text, and the old version stays in its history');
          if (info.thumburl) row.data.pictures.unshift({ src: info.thumburl, label: 'Now on the wiki' });
        } else {
          if (license) row.notes.push(`License: ${names[license] || license}`);
          if (source) row.notes.push(`Source: ${source}`);
          else warn('No source given');
          if (info) { row.data.doubt = true; warn('A shared file has this name. Yours would hide it on this wiki'); }
          if (!page.missing) warn('There is a file page without a file. It keeps its text');
        }
        if (/→/.test(card.note)) row.notes.push(card.note);
      });

      const before: Record<string, string[]> = Object.create(null);
      for (const row of open().concat(rows.filter((r) => r.state === 'warning')).sort((a, b) => a.id - b.id)) {
        const { sha1 } = cards[row.id];
        const doubt = (note: string): void => { row.state = 'warning'; row.data.doubt = true; row.notes.push(note); };
        const twins = (sha1 && before[sha1]) || [];
        if (twins.length) doubt(`The same file as “${twins[0]}” in this list`);
        if (sha1) before[sha1] = twins.concat(row.title);
        const archive = sha1 && api.can('deletedhistory');
        const { query } = await api.get(Object.assign(
          { action: 'query', list: ['logevents'].concat(sha1 ? 'allimages' : [], archive ? 'filearchive' : []).join('|'), letype: 'delete', leaction: 'delete/delete', letitle: row.title, lelimit: 1, leprop: 'timestamp' },
          sha1 ? { aisha1: sha1, ailimit: 5, aiprop: '' } : {},
          archive ? { fasha1: sha1, falimit: 1, faprop: '' } : {},
        ));
        const heard: Told = told[sha1] || { same: [], archived: false };
        const same = (query.allimages || []).map((image: any) => image.title).filter((title: string) => title !== row.title);
        heard.same.forEach((title) => { if (same.indexOf(title) === -1) same.push(title); });
        // Those in this list will be on the wiki by the time this one goes up
        row.data.same = same.concat(twins);
        if (same.length) doubt(`The same file is on the wiki already: ${same.join(', ')}`);
        if (!row.data.replace && query.logevents.length) doubt('A file with this name was deleted before');
        if (heard.archived || (query.filearchive || []).length) { row.data.archived = true; doubt('The same file was deleted before'); }
      }
      return rows;
    },

    async run(row, form, api): Promise<RowResult> {
      const card: Card = form.files.filter((c: Card) => c.key === row.data.key)[0];
      const content = card && store[card.key];
      if (!content) throw new Error('The browser no longer has this file. Pick it again');
      const replace: Current | undefined = row.data.replace;
      const there = await current(row.title, api);
      if (there && card.sha1 && there.sha1 === card.sha1) return { skipped: true, message: 'Already on the wiki, exactly this file' };
      unchanged(there, replace);
      if (api.dryRun) return { message: replace ? 'Would replace the file' : 'Would be uploaded' };

      const source = settled(card, form, 'source');
      const said = String(form.note || '').trim() || (source && `Source: ${source}`) || (replace ? 'New version' : 'New file');
      const params = {
        filename: row.title.slice(row.title.indexOf(':') + 1),
        comment: `${said.length > 400 ? said.slice(0, 400) + '…' : said} (via Backstage)`,
        text: pageText(source, settled(card, form, 'description'), settled(card, form, 'license')),
      };
      let { upload } = await api.upload(content.blob, params);
      const notes: string[] = [];
      if (upload.result === 'Warning') {
        const accepted = (name: string, value: any): boolean => {
          if (name === 'exists' || name === 'duplicateversions') return !!replace;
          // Replacing a file whose page alone is there would make a new one
          if (name === 'page-exists') return !replace;
          if (name === 'duplicate-archive') return !!row.data.archived;
          // Also other files with the same content than the ones shown at Check
          if (name === 'duplicate') return list(value).every((file) => (row.data.same || []).some((title: string) => title.slice(title.indexOf(':') + 1) === file));
          return !!WORDS[name];
        };
        if (replace && !('exists' in upload.warnings)) throw new Error('The wiki no longer finds the file to replace. Check again');
        const stop = Object.keys(upload.warnings).filter((name) => !accepted(name, upload.warnings[name]));
        if (stop.length) {
          const name = stop[0];
          const value = upload.warnings[name];
          // So that the next check can ask about it
          if (card.sha1 && (name === 'duplicate' || name === 'duplicate-archive')) {
            told[card.sha1] = {
              same: 'duplicate' in upload.warnings ? list(upload.warnings.duplicate).map((file) => `File:${file}`) : [],
              archived: 'duplicate-archive' in upload.warnings,
            };
          }
          throw new Error(name === 'exists' ? 'Somebody uploaded a file with this name meanwhile. Check again'
            : name === 'duplicate' ? `The same file is on the wiki already: ${list(value).join(', ')}. Check again if you want it twice`
              : name === 'duplicate-archive' ? 'The same file was deleted before. Check again if it may come back'
              : name === 'badfilename' ? `The wiki would change this name to “${spaces(String(value))}”`
                : name === 'nochange' ? 'Already on the wiki, exactly this file'
                  : `The wiki didn’t accept it: ${name}`);
        }
        Object.keys(upload.warnings).forEach((name) => { if (WORDS[name]) notes.push(WORDS[name](upload.warnings[name])); });
        // Every request counts for the wiki's limit. In two parts: a longer pause would be announced as a wait
        if (!api.can('noratelimit') && await api.pause(4)) await api.pause(4);
        // Sending can take minutes, and from here on the wiki no longer objects
        unchanged(await current(row.title, api), replace);
        ({ upload } = await api.write(Object.assign({ action: 'upload', filekey: upload.filekey, ignorewarnings: true }, params)));
      }
      if (!upload || upload.result !== 'Success') throw new Error('The wiki didn’t say that it saved the file. Look for it before trying again');
      return { message: [replace ? 'Replaced' : 'Uploaded'].concat(notes).join('. ') };
    },
  };
}
