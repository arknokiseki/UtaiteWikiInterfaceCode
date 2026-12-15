/**
 * Splits a lyric part's cell (or a <div> part) into its lines, each wrapped in
 * <span class="ccl-line" data-line="i">, so one line can be lit at a time.
 *
 * Lines are separated by newlines inside text nodes (lyrics are laid out with
 * white-space: pre-line) and by MediaWiki's <p> wrapping: in a part of two or more
 * lines, the lines after the first sit in a <p>. A <br> ends a line too. Inline
 * elements (ruby, links, spans from templates) are kept whole inside their line.
 * The newlines stay outside the spans, so the text lays out exactly as before.
 * Running it again on the same element returns the spans it already made.
 */
export const LINE_CLASS = 'ccl-line';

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
      add(node, parent, node);
    });
  };

  walk(container);
  container.dataset.cclLines = String(lines.length);
  return lines;
}
