/**
 * Showing and hiding the language columns of a multi-language lyrics table
 * (table.ccl-lyrics: a header row naming the languages, then one row per part).
 *
 * The reader's choice is kept as the set of hidden column names, so hiding
 * "Romaji" on one song hides it on every song with a Romaji column.
 */

export const STORAGE_KEY = 'ccl-hidden-columns';

const norm = (label: string): string => label.trim().toLowerCase();

/** The column names, from the table's first row */
export function headerLabels(table: HTMLTableElement): string[] {
  const head = table.rows[0];
  if (!head) return [];
  return Array.from(head.cells).flatMap(cell =>
    Array.from({ length: cell.colSpan || 1 }, () => (cell.textContent || '').trim()));
}

/**
 * Which columns have text: a column is filled when a cell of its own (not one
 * spanning several columns, like a shared ♪ line) has some below the header.
 */
export function filledColumns(table: HTMLTableElement): boolean[] {
  const filled = headerLabels(table).map(() => false);
  Array.from(table.rows).slice(1).forEach(row => {
    let col = 0;
    Array.from(row.cells).forEach(cell => {
      const span = Number(cell.dataset.cclColspan || cell.colSpan || 1);
      if (span === 1 && col < filled.length && (cell.textContent || '').trim() !== '') filled[col] = true;
      col += span;
    });
  });
  return filled;
}

/**
 * Show only the columns marked true. A cell spanning several columns stays while
 * any of them shows, with its colspan shrunk to the shown ones. The original
 * colspan is kept in data-ccl-colspan, so this can run again and again.
 */
export function applyVisibility(table: HTMLTableElement, visible: boolean[]): void {
  Array.from(table.rows).forEach(row => {
    let col = 0;
    Array.from(row.cells).forEach(cell => {
      if (!cell.dataset.cclColspan) cell.dataset.cclColspan = String(cell.colSpan || 1);
      const span = Number(cell.dataset.cclColspan);
      let shown = 0;
      for (let i = col; i < col + span; i++) {
        if (visible[i] !== false) shown++;
      }
      cell.hidden = shown === 0;
      if (span > 1) cell.colSpan = Math.max(1, shown);
      col += span;
    });
  });
}

/**
 * The columns shown at first: the reader's saved choice, or else as many as fit
 * from the left: all on a phone, where the table stacks the languages of a part
 * under each other (Template:ColorCodedLyrics/styles.css), two on a tablet,
 * three otherwise. Columns with
 * no text yet start hidden either way, and don't count toward the fit. At least
 * one column always shows.
 */
export function initialVisibility(
  labels: string[], hidden: string[] | null, width: number, filled: boolean[] = labels.map(() => true),
): boolean[] {
  let visible: boolean[];
  if (hidden) {
    const off = new Set(hidden.map(norm));
    visible = labels.map((label, i) => filled[i] !== false && !off.has(norm(label)));
  } else {
    let fit = width < 640 ? Infinity : width < 1000 ? 2 : 3;
    visible = labels.map((_, i) => {
      if (filled[i] === false || fit === 0) return false;
      fit--;
      return true;
    });
  }
  if (!visible.some(Boolean) && visible.length > 0) {
    const first = filled.indexOf(true);
    visible[first >= 0 ? first : 0] = true;
  }
  return visible;
}

/**
 * The saved hidden set after this table's columns change; other names keep their
 * state. An empty column left hidden isn't saved as hidden: it is hidden for being
 * empty, and should still show on songs where it has text.
 */
export function updateHidden(
  previous: string[] | null, labels: string[], visible: boolean[], filled: boolean[] = labels.map(() => true),
): string[] {
  const out = new Set((previous || []).map(norm));
  labels.forEach((label, i) => {
    if (visible[i]) out.delete(norm(label));
    else if (filled[i] !== false) out.add(norm(label));
  });
  return Array.from(out);
}

export function readHidden(storage: Pick<Storage, 'getItem'> | null): string[] | null {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

export function writeHidden(storage: Pick<Storage, 'setItem'> | null, hidden: string[]): void {
  try {
    if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(hidden));
  } catch {
    // storage full or blocked: the choice just isn't remembered
  }
}
