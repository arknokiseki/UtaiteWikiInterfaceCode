/** Splits lyrics into lines that can be lit one at a time. */
export const LINE_CLASS = 'ccl-line';

interface Row {
  /** The newline or <br> before this line, null for the first */
  br: Node | null;
  /** The element's piece of this line, null when the line is empty in it */
  node: Node | null;
}

/** An inline element as one piece per line it covers; the element itself for a single line */
function splitInline(el: HTMLElement): Row[] {
  if (el.tagName === 'RUBY') return [{ br: null, node: el }];
  const rows: { br: Node | null; nodes: Node[] }[] = [{ br: null, nodes: [] }];
  const put = (node: Node | null): void => { if (node) rows[rows.length - 1].nodes.push(node); };
  Array.from(el.childNodes).forEach(child => {
    if (child.nodeType === Node.TEXT_NODE) {
      (child as Text).data.split('\n').forEach((piece, i) => {
        if (i > 0) rows.push({ br: el.ownerDocument.createTextNode('\n'), nodes: [] });
        if (piece !== '') put(el.ownerDocument.createTextNode(piece));
      });
    } else if (child instanceof HTMLElement && child.tagName === 'BR') {
      rows.push({ br: child, nodes: [] });
    } else if (child instanceof HTMLElement) {
      splitInline(child).forEach((row, i) => {
        if (i > 0) rows.push({ br: row.br, nodes: [] });
        put(row.node);
      });
    } else {
      put(child);
    }
  });
  if (rows.length === 1) return [{ br: null, node: el }];
  return rows.map(({ br, nodes }, i) => {
    if (nodes.length === 0) return { br, node: null };
    const piece = el.cloneNode(false) as HTMLElement;
    if (i > 0) piece.removeAttribute('id');
    piece.append(...nodes);
    return { br, node: piece };
  });
}

/**
 * Splits a lyric part's cell (or a <div> part) into its lines, each wrapped in
 * <span class="ccl-line" data-line="i">, so one line can be lit at a time.
 *
 * Lines are separated by newlines inside text nodes (lyrics are laid out with
 * white-space: pre-line) and by MediaWiki's <p> wrapping: in a part of two or more
 * lines, the lines after the first sit in a <p>. A <br> ends a line too. Inline
 * elements (ruby, links, spans from templates) are kept whole inside their line; one
 * that holds several lines, like <i> around a verse, is split into one per line.
 * The newlines stay outside the spans, so the text lays out exactly as before.
 * Running it again on the same element returns the spans it already made.
 */
export function wrapLines(container: HTMLElement): HTMLElement[] {
  if (container.dataset.cclLines !== undefined) {
    return Array.from(container.querySelectorAll<HTMLElement>(`.${LINE_CLASS}`));
  }
  const doc = container.ownerDocument;
  const lines: HTMLElement[] = [];
  let current: HTMLElement | null = null;

  /** Puts node in the current line, starting one (in place of `before`) if needed */
  const add = (node: Node, parent: Node, before: Node): void => {
    if (!current) {
      current = doc.createElement('span');
      current.className = LINE_CLASS;
      current.dataset.line = String(lines.length);
      parent.insertBefore(current, before);
      lines.push(current);
    }
    current.appendChild(node);
  };

  const walk = (parent: Node): void => {
    Array.from(parent.childNodes).forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) {
        (node as Text).data.split('\n').forEach((piece, i) => {
          if (i > 0) {
            parent.insertBefore(doc.createTextNode('\n'), node);
            current = null;
          }
          if (piece === '') return;
          const text = doc.createTextNode(piece);
          // blank text between lines isn't a line of its own
          if (!current && piece.trim() === '') parent.insertBefore(text, node);
          else add(text, parent, node);
        });
        parent.removeChild(node);
        return;
      }
      if (!(node instanceof HTMLElement)) return; // comments stay where they are
      if (node.tagName === 'P' || node.tagName === 'DIV') {
        current = null;
        walk(node);
        current = null;
        return;
      }
      if (node.tagName === 'BR') {
        current = null;
        return;
      }
      const rows = splitInline(node);
      if (rows.length === 1) {
        add(node, parent, node);
        return;
      }
      rows.forEach(({ br, node: piece }) => {
        if (br) {
          parent.insertBefore(br, node);
          current = null;
        }
        if (piece) add(piece, parent, node);
      });
      parent.removeChild(node);
    });
  };

  walk(container);
  container.dataset.cclLines = String(lines.length);
  return lines;
}

const SAFE_CLASS = /^[A-Za-z][\w-]*$/;

/**
 * The elements whose lines get wrapped, for every lyric part under root (part
 * classes like "sxfn"), in page order: each cell of a part row, and each part that
 * isn't a row. A part inside another part, and the member chips of the data block
 * and legend, are skipped.
 *
 * Wrapping every part, timed or not, is what lets each line carry its own copy of
 * the part's gradient (see ColorCodedLyrics.less), so a short line shows all of its
 * singers' colors instead of only the first ones.
 */
export function partContainers(root: ParentNode, parts: string[]): HTMLElement[] {
  const safe = parts.filter(part => SAFE_CLASS.test(part));
  if (safe.length === 0) return [];
  const any = safe.map(part => `.${part}`).join(', ');
  const selector = safe.map(part => `tr.${part} > td, tr.${part} > th, .${part}:not(tr)`).join(', ');
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(el => {
    if (el.closest('.ccl-data, .ccl-legend')) return false;
    const part = el instanceof HTMLTableCellElement ? el.parentElement! : el;
    return !(part.parentElement && part.parentElement.closest(any));
  });
}
