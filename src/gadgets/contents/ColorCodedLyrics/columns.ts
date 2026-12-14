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
 * (one on a phone, two on a tablet, three otherwise), from the left. At least one
 * column always shows.
 */
export function initialVisibility(labels: string[], hidden: string[] | null, width: number): boolean[] {
  let visible: boolean[];
  if (hidden) {
    const off = new Set(hidden.map(norm));
    visible = labels.map(label => !off.has(norm(label)));
  } else {
    const fit = width < 640 ? 1 : width < 1000 ? 2 : 3;
    visible = labels.map((_, i) => i < fit);
  }
  if (!visible.some(Boolean) && visible.length > 0) visible[0] = true;
  return visible;
}

/** The saved hidden set after this table's columns change; other names keep their state */
export function updateHidden(previous: string[] | null, labels: string[], visible: boolean[]): string[] {
  const out = new Set((previous || []).map(norm));
  labels.forEach((label, i) => {
    if (visible[i]) out.delete(norm(label));
    else out.add(norm(label));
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
