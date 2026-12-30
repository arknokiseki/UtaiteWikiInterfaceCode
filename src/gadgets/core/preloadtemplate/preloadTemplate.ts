/**
 * Custom preload templates: two dropdowns under the edit summary that insert
 * the text of a Template:<name>/preload page at the cursor.
 *
 * @author Grunny
 * From https://harrypotter.wikia.com/wiki/MediaWiki:Wikia.js
 * edited by leviathan_89 (version 1.06 - 07/2021)
 * edited by CoolMikeHatsune22 (for use on Miraheze)
 * edited by Makudoumee (for use on Utaite Wiki)
 *
 * Original Source Code:
 * https://dev.fandom.com/wiki/MediaWiki:PreloadTemplates.js?oldid=208770
 * https://dev.miraheze.org/wiki/PreloadTemplates/code.js
 *
 * The lists are MediaWiki:PreloadTemplates/primary and /secondary, one per line:
 *   * Name            inserts Template:Name/preload
 *   * Name|Label      the same, shown as "Label"
 *   anything else     a heading
 */

interface PreloadTemplatesConfig {
  /** Page with the list of the first dropdown. */
  primary: string;
  placeholderPrimary: string;
  /** Page with the list of the second dropdown; null for no second dropdown. */
  secondary: string | null;
  placeholderSecondary: string;
  /** Subpage with the text to insert; 'case-by-case' inserts the listed page itself. */
  subpage: string;
  /** How long the browser keeps the lists, in milliseconds. */
  storageCacheAge: number;
  /** How long the server may keep the lists, in seconds. */
  serverCacheAge: number;
}

declare global {
  interface Window {
    PreloadTemplatesInitialized?: boolean;
    /** Set in a user's common.js to override the settings. */
    PreloadTemplates?: Partial<PreloadTemplatesConfig>;
  }
}

(function (): void {
  'use strict';

  // submit: the edit form again, after Show preview or Show changes
  if (window.PreloadTemplatesInitialized || !/^(edit|submit)$/.test(mw.config.get('wgAction'))) {
    return;
  }
  window.PreloadTemplatesInitialized = true;

  const config: PreloadTemplatesConfig = {
    primary: 'MediaWiki:PreloadTemplates/primary',
    placeholderPrimary: '(insert boilerplate)',
    secondary: 'MediaWiki:PreloadTemplates/secondary',
    placeholderSecondary: '(insert template)',
    subpage: 'preload',
    storageCacheAge: 15 * 60 * 1000,
    serverCacheAge: 15 * 60,
    ...window.PreloadTemplates,
  };
  const STORAGE_KEY = 'preload-templates-lists';
  const HELP = 'Insert the text of a template at the cursor';
  const HELP_PAGE = 'Utaite Wiki:Tutorial';
  const MAX_LINES = 99;

  /** The wikitext of a page, or null when it does not exist. Rejects when it cannot be loaded. */
  async function fetchPage(title: string, params: Record<string, string> = {}): Promise<string | null> {
    const query = new URLSearchParams({ title, action: 'raw', ctype: 'text/plain', ...params });
    const response = await fetch(`${mw.util.wikiScript()}?${query}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  /** What a page gives when it is preloaded: no noinclude parts, no includeonly tags. */
  function parseMW(source: string): string {
    return source.replace(/<includeonly>(\n)?|(\n)?<\/includeonly>|\s*<noinclude>[^]*?<\/noinclude>/g, '');
  }

  /**
   * Insert at the cursor. textSelection works on the plain box and on the
   * highlighted editor, whichever is in use.
   *
   * In Chrome it breaks Ctrl+Z when it inserts more than 100 lines at once, so
   * long texts go in parts. Its scrollToCaretPosition breaks Ctrl+Z as well.
   */
  function insert(text: string): void {
    const $box = $('#wpTextbox1');
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += MAX_LINES) {
      const isLast = i + MAX_LINES >= lines.length;
      $box.textSelection('replaceSelection', lines.slice(i, i + MAX_LINES).join('\n') + (isLast ? '' : '\n'));
      // The text can be left selected, and the next insert would replace it
      const [, end] = $box.textSelection('getCaretPosition', { startAndEnd: true });
      $box.textSelection('setSelection', { start: end });
    }
  }

  async function insertTemplate(name: string): Promise<void> {
    const template = `${mw.config.get('wgFormattedNamespaces')[10]}:${name}`;
    const page = config.subpage === 'case-by-case' ? template : `${template}/${config.subpage}`;
    let problem: string;
    try {
      const source = await fetchPage(page);
      const text = parseMW(source ?? '');
      if (text) {
        insert(text);
        return;
      }
      problem = source === null ? `${page} does not exist.` : `${page} has no text to insert.`;
    } catch {
      problem = `Could not load ${page}. Check your connection and try again.`;
    }
    mw.notify(problem, { type: 'error', tag: 'preload-templates' });
  }

  function option(label: string, value: string | null): HTMLOptionElement {
    const element = document.createElement('option');
    element.textContent = label;
    element.value = value ?? '';
    element.disabled = value === null;
    return element;
  }

  function dropdown(id: string, placeholder: string, list: string): HTMLSelectElement {
    const select = document.createElement('select');
    select.id = id;
    select.title = HELP;
    select.setAttribute('aria-label', placeholder.replace(/^\((.*)\)$/, '$1'));
    select.append(option(placeholder, null));
    list.split('\n').map((line) => line.trim()).filter(Boolean).forEach((line) => {
      if (!line.startsWith('*')) {
        select.append(option(line, null));
        return;
      }
      const [name, label] = line.slice(1).split('|').map((part) => part.trim());
      select.append(option(label || name, name));
    });
    select.selectedIndex = 0;
    select.addEventListener('change', () => {
      const name = select.value;
      select.selectedIndex = 0;
      void insertTemplate(name);
    });
    return select;
  }

  /** The text of both lists, from the browser's copy while it is fresh. */
  async function loadLists(): Promise<string[]> {
    const pages = [config.primary, config.secondary].filter((page): page is string => !!page);
    const saved = mw.storage.getObject(STORAGE_KEY) as { pages: string[]; lists: string[] } | null | false;
    if (saved && saved.pages.join('\n') === pages.join('\n')) return saved.lists;

    const age = String(config.serverCacheAge);
    const [primary, secondary] = await Promise.allSettled(
      pages.map((page) => fetchPage(page, { maxage: age, smaxage: age }))
    );
    if (primary.status === 'rejected') throw primary.reason;
    const lists = [primary, secondary].map((r) => (r?.status === 'fulfilled' ? parseMW(r.value ?? '').trim() : ''));
    // Without the second list the first still works; do not keep that for later
    if (secondary?.status !== 'rejected' && config.storageCacheAge > 0) {
      mw.storage.setObject(STORAGE_KEY, { pages, lists }, config.storageCacheAge / 1000);
    }
    return lists;
  }

  async function init(): Promise<void> {
    const summary = document.getElementById('wpSummaryLabel');
    if (!summary) return;

    const label = document.createElement('span');
    label.id = 'pt-label';
    label.textContent = 'Preload template:';

    const link = document.createElement('a');
    link.href = mw.util.getUrl(HELP_PAGE);
    link.target = '_blank';
    link.title = 'How to write pages (opens the tutorial)';
    link.setAttribute('aria-label', link.title);
    link.textContent = '?';
    const help = document.createElement('div');
    help.id = 'pt-help';
    help.append(link);

    const main = document.createElement('div');
    main.id = 'preload-templates';
    main.setAttribute('role', 'group');
    main.setAttribute('aria-labelledby', label.id);
    main.append(label, help);
    summary.after(main);

    try {
      const [primary, secondary] = await loadLists();
      if (primary) help.before(dropdown('pt-list', config.placeholderPrimary, primary));
      else help.before(`${config.primary} is missing or empty.`);
      if (secondary) help.before(dropdown('pt-list-secondary', config.placeholderSecondary, secondary));
    } catch {
      help.before('Could not load the list of templates. Reload the page to try again.');
    }
  }

  // Once per page: the form comes with the page, and a live preview does not replace it
  $(() => void init());
})();
