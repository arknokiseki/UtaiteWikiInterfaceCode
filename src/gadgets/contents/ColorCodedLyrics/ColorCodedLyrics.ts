/**
 * ColorCodedLyrics — shows who sings a lyric part: hovering a part (or tapping it
 * on a touch screen) opens a tooltip with the singers' round icons, and their
 * names in their colors when the page asks for them ({{ColorCodedLyrics|names=yes}}).
 * Without names, the names are still the tooltip's aria-label.
 *
 * Multi-language tables (table.ccl-lyrics, one column per language) also get a
 * row of buttons that show and hide columns; see columns.ts. The column display
 * is inspired by Vocaloid Lyrics Wiki's lyrics options.
 *
 * On a page with a YouTube PV (EmbedVideo), lyric parts timed with data-t follow
 * the video: the line being sung lights up, and clicking a line seeks to it (see
 * sync.ts).
 *
 * Loads only on pages in Category:Pages with color-coded lyrics, which
 * Module:ColorCodedLyrics adds. All data comes from the page (see singers.ts), so
 * nothing is fetched: the icons are the thumbnails the page already has.
 *
 * The tooltip lives on <body>, outside .mw-parser-output, where the TemplateStyles
 * sheets don't reach: each member's color is read from its chip as a computed
 * color, and the icon crop comes along in the copied icon's inline variables.
 */
import { readGroups, singersOf, groupOf, singerless, Group, Member } from './singers.js';
import { headerLabels, filledColumns, applyVisibility, initialVisibility, updateHidden, readHidden, writeHidden } from './columns.js';
import { SIZE_KEY, parseScale, readScale, writeScale, applyScale, sizeControl, type SizeControl } from './size.js';
import { LyricsSync, TIMED_PARTS } from './sync.js';
import { wrapLines, partContainers } from './lines.js';
import { YouTubePlayer, watchIframe } from './player.js';

(function (mw) {
  'use strict';

  const OFFSET = 14;
  let groups = new Map<string, Group>();
  let tip: HTMLElement | null = null;
  let shownFor: Element | null = null;

  function partOf(target: EventTarget | null): { el: Element; group: Group } | null {
    if (!(target instanceof Element)) return null;
    for (let el: Element | null = target.closest('.mw-parser-output *'); el; el = el.parentElement) {
      if (el.classList.contains('mw-parser-output')) return null;
      const group = groupOf(el, groups);
      // a part nobody sings ("sxfn none") has no tooltip
      if (group) return singerless(el) ? null : { el, group };
    }
    return null;
  }

  function tooltip(): HTMLElement {
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'ccl-tooltip';
      tip.setAttribute('role', 'tooltip');
      tip.hidden = true;
      document.body.appendChild(tip);
    }
    return tip;
  }

  /** A copy of the member's round icon, with its color resolved */
  function icon(member: Member, color: string): HTMLElement {
    const source = member.chip.querySelector<HTMLElement>('.ccl-member__icon');
    const out = (source ? source.cloneNode(true) : document.createElement('span')) as HTMLElement;
    out.classList.add('ccl-member__icon');
    out.style.setProperty('--ccl-color', color);
    const img = out.querySelector('img');
    if (img) {
      // a lazy-loaded thumbnail may not have its src yet
      const original = member.chip.querySelector('img');
      const src = original && (original.currentSrc || original.getAttribute('src') || original.getAttribute('data-src'));
      if (src) img.src = src;
      img.removeAttribute('loading');
      img.alt = '';
    }
    return out;
  }

  function fill(el: Element, group: Group): void {
    const { members, everyone } = singersOf(el, group);
    const box = tooltip();
    box.textContent = '';

    const icons = document.createElement('div');
    icons.className = 'ccl-tooltip__icons';
    const names = document.createElement('div');
    names.className = 'ccl-tooltip__names';

    members.forEach((member, i) => {
      const color = getComputedStyle(member.chip).color;
      icons.appendChild(icon(member, color));
      if (!everyone) {
        if (i > 0) names.appendChild(document.createTextNode(', '));
        const name = document.createElement('span');
        name.textContent = member.name;
        name.style.color = color;
        names.appendChild(name);
      }
    });
    if (everyone) names.textContent = 'Everyone';

    box.setAttribute('aria-label', everyone ? 'Everyone' : members.map(m => m.name).join(', '));
    box.appendChild(icons);
    if (group.names) box.appendChild(names);
  }

  function place(x: number, y: number): void {
    const box = tooltip();
    const { width, height } = box.getBoundingClientRect();
    let left = x + OFFSET;
    let top = y + OFFSET;
    if (left + width > window.innerWidth - 8) left = Math.max(8, x - OFFSET - width);
    if (top + height > window.innerHeight - 8) top = Math.max(8, y - OFFSET - height);
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
  }

  function show(el: Element, group: Group, x: number, y: number): void {
    if (shownFor !== el) {
      fill(el, group);
      shownFor = el;
    }
    tooltip().hidden = false;
    place(x, y);
  }

  function hide(): void {
    if (tip) tip.hidden = true;
    shownFor = null;
  }

  function bind(): void {
    document.addEventListener('pointerover', e => {
      if (e.pointerType === 'touch') return;
      const hit = partOf(e.target);
      if (hit) show(hit.el, hit.group, e.clientX, e.clientY);
      else if (shownFor) hide();
    });
    document.addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch' && shownFor) place(e.clientX, e.clientY);
    });
    document.documentElement.addEventListener('pointerleave', hide);

    // Touch: a tap shows the tooltip under the part, a tap elsewhere (or a second
    // tap on the same part) hides it. A tap on a link still follows the link.
    // The pointer type is taken from pointerdown: not every browser puts it on click.
    let lastPointer = '';
    document.addEventListener('pointerdown', e => { lastPointer = e.pointerType; });
    document.addEventListener('click', e => {
      if (lastPointer !== 'touch') return;
      const hit = partOf(e.target);
      if (!hit || hit.el === shownFor) {
        hide();
        return;
      }
      const rect = hit.el.getBoundingClientRect();
      show(hit.el, hit.group, rect.left + rect.width / 2 - OFFSET, rect.bottom);
    });
    window.addEventListener('scroll', () => { if (shownFor) hide(); }, { passive: true });
  }

  function storage(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  // The reader's lyrics text size, one for the whole page (see size.ts)
  let scale = readScale(storage());
  applyScale(document.documentElement, scale);
  const sizeControls: SizeControl[] = [];

  function setScale(n: number, from: SizeControl | null): void {
    scale = n;
    applyScale(document.documentElement, n);
    sizeControls.forEach(control => {
      if (control !== from) control.set(n);
    });
  }

  /** A row of reader controls: column buttons when there are any, and the size slider */
  function controlsRow(columns: HTMLElement | null): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'ccl-controls';
    if (columns) row.appendChild(columns);
    const size: SizeControl = sizeControl(document, scale, n => {
      setScale(n, size);
      writeScale(storage(), n);
    });
    sizeControls.push(size);
    row.appendChild(size);
    return row;
  }

  // Another tab moved its slider
  window.addEventListener('storage', event => {
    if (event.key === SIZE_KEY) setScale(parseScale(event.newValue), null);
  });

  /** Buttons above a multi-language table, one per language column */
  function columnButtons(table: HTMLTableElement): void {
    const labels = headerLabels(table);
    if (labels.length < 2) {
      table.parentNode!.insertBefore(controlsRow(null), table);
      return;
    }
    const filled = filledColumns(table);
    let visible = initialVisibility(labels, readHidden(storage()), window.innerWidth, filled);

    const bar = document.createElement('div');
    bar.className = 'ccl-columns';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Lyrics columns');
    const buttons = labels.map((label, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ccl-columns__button';
      button.textContent = label;
      button.addEventListener('click', () => {
        const next = visible.slice();
        next[i] = !next[i];
        if (!next.some(Boolean)) return; // keep at least one column
        visible = next;
        writeHidden(storage(), updateHidden(readHidden(storage()), labels, visible, filled));
        render();
      });
      bar.appendChild(button);
      return button;
    });
    function render(): void {
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(visible[i])));
      applyVisibility(table, visible);
      // For the phone layout, which separates parts only when they hold several languages
      table.dataset.cclShown = String(visible.filter(Boolean).length);
    }
    table.parentNode!.insertBefore(controlsRow(bar), table);
    render();
  }

  // A part class is the group's own short name ("sxfn"); anything else isn't used
  // in a selector.
  const SAFE_CLASS = /^[A-Za-z][\w-]*$/;

  /** Lyrics written as <div> parts, with no table: one slider above the first part */
  function partsSlider(content: HTMLElement): void {
    if (content.querySelector('.ccl-controls')) return;
    let first: Element | null = null;
    groups.forEach(group => {
      if (!SAFE_CLASS.test(group.part)) return;
      content.querySelectorAll(`.${group.part}:not(tr)`).forEach(el => {
        if (el.closest('table, .ccl-data, .ccl-legend')) return;
        if (!first || (first.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING)) first = el;
      });
    });
    const target = first as Element | null;
    if (target && target.parentNode) target.parentNode.insertBefore(controlsRow(null), target);
  }

  function sessionStore(): Storage | null {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }

  // Lyrics following the PV: the first YouTube EmbedVideo on the page (normally the
  // header's), once the page has timed parts
  let sync: LyricsSync | null = null;
  function videoSync(): void {
    // The page's content was replaced, and the video with it
    if (sync && !sync.figure.isConnected) {
      sync.destroy();
      sync = null;
    }
    if (!document.querySelector(TIMED_PARTS)) return;
    if (!sync) {
      const figure = document.querySelector<HTMLElement>('.mw-parser-output figure.embedvideo[data-service="youtube"]');
      if (!figure) return;
      sync = new LyricsSync(figure, {
        win: window,
        doc: document,
        now: () => performance.now(),
        frame: cb => window.requestAnimationFrame(() => cb()),
        cancelFrame: id => window.cancelAnimationFrame(id),
        stores: { session: sessionStore(), local: storage() },
        observe: (el, cb) => {
          if (!('IntersectionObserver' in window)) return;
          new IntersectionObserver(entries => entries.forEach(entry => cb(entry.intersectionRatio >= 0.5)), {
            threshold: [0, 0.5, 1],
          }).observe(el);
        },
        connect: iframe => new YouTubePlayer(iframe),
        watch: (el, found) => watchIframe(el, found, listener => { mw.hook('embedVideo.iframeChanged').add(listener); }),
      });
    }
    sync.refresh();
  }

  let bound = false;
  mw.hook('wikipage.content').add(($content: JQuery) => {
    $content[0].querySelectorAll<HTMLTableElement>('table.ccl-lyrics:not([data-ccl-columns])').forEach(table => {
      table.dataset.cclColumns = '1';
      columnButtons(table);
    });
    groups = readGroups(document);
    // every line gets its own copy of its part's gradient (see lines.ts)
    partContainers($content[0], Array.from(groups.keys())).forEach(el => wrapLines(el));
    partsSlider($content[0]);
    videoSync();
    // The hidden data block's thumbnails are lazy, so they'd only load on the
    // first hover and that tooltip would open with empty circles: fetch them now.
    groups.forEach(group => group.members.forEach(member => {
      const img = member.chip.querySelector('img');
      if (img && img.loading === 'lazy') img.loading = 'eager';
    }));
    hide();
    if (groups.size > 0 && !bound) {
      bind();
      bound = true;
    }
  });
})(mediaWiki);
