/** Getting a wiki table ready: header row, short tables, default order, card labels. */
import { trackNumber } from './shared.js';

/** Up to this many rows a table shows in full, without DataTables. Same limit as Module:Album. */
export const SHORT_ROWS = 15;

const bodyRows = (table: HTMLTableElement): HTMLTableRowElement[] =>
  [...table.tBodies].flatMap((body) => [...body.rows]);

/**
 * MediaWiki has no <thead>, so the header row sits among the others. Moves it to one.
 * Returns false for a table without rows.
 */
export function addHeader(table: HTMLTableElement): boolean {
  if (table.tHead) return true;
  const rows = [...table.rows];
  const header = rows.find((row) => row.matches('.thead, .album-track-head')) ?? rows[0];
  if (!header) return false;
  table.createTHead().append(header);
  return true;
}

/** For the cards on phones: the name of its column on each cell, or a mark that there is nothing in it. */
export function labelCells(table: HTMLTableElement): void {
  const names = [...(table.tHead?.rows[0]?.cells ?? [])].map((cell) => (cell.textContent ?? '').trim());
  bodyRows(table).forEach((row) => {
    if (row.cells.length !== names.length) return;
    names.forEach((name, i) => {
      const cell = row.cells[i];
      if (name) cell.dataset.label = name;
      const isBlank = !cell.textContent?.trim() && !cell.querySelector('a, img, svg, iframe, video, [class*="icon"]');
      cell.classList.toggle('dt-blank', isBlank);
    });
  });
}

/**
 * Tables that need no search or pages. Not the ones that load their rows (data-json) or
 * group them, and not albums: Module:Album has already decided for those.
 */
export function isShort(table: HTMLTableElement): boolean {
  return !table.matches('[data-json], [data-row-group], .album-track-table') && bodyRows(table).length <= SHORT_ROWS;
}

/**
 * Takes a table back from MediaWiki's own sorting (class "sortable"), which would sort
 * only the rows of the page on show. A copy of the header leaves its click handlers behind.
 */
export function dropWikiSorting(table: HTMLTableElement): void {
  if (!table.matches('.sortable, .jquery-tablesorter')) return;
  table.classList.remove('sortable', 'jquery-tablesorter');
  const head = table.tHead!.cloneNode(true) as HTMLElement;
  head.querySelectorAll('th').forEach((th) => {
    th.classList.remove('headerSort', 'headerSortUp', 'headerSortDown');
    ['tabindex', 'role', 'title'].forEach((name) => th.removeAttribute(name));
  });
  table.tHead!.replaceWith(head);
}

type Order = Array<[number, string]>;

function readOrder(table: HTMLTableElement): Order {
  const order = JSON.parse(table.dataset.order ?? '[]');
  return typeof order[0] === 'number' ? [order] : order;
}

/**
 * Drops a data-order that is not JSON: DataTables stops with an error on one. Module:Album
 * writes the quotes in it unescaped, so all that arrives is "[[0,".
 */
export function dropBrokenOrder(table: HTMLTableElement): void {
  try {
    readOrder(table);
  } catch {
    table.removeAttribute('data-order');
  }
}

/** Puts the rows in the order that data-order asks for, as DataTables would have. */
export function sortRows(table: HTMLTableElement): void {
  const rows = bodyRows(table);
  const columns = table.tHead?.rows[0]?.cells.length;
  const order = readOrder(table).filter(([column]) => column < (columns ?? 0));
  if (!order.length || rows.some((row) => row.cells.length !== columns)) return;

  const keys = order.map(([column]) => {
    const text = rows.map(({ cells }) => {
      const cell = cells[column];
      return (cell.dataset.order ?? cell.dataset.sort ?? cell.textContent ?? '').trim().toLowerCase();
    });
    if (column === 0 && table.closest('.tracklist')) return text.map(trackNumber);
    return text.every((t) => t !== '' && !isNaN(Number(t))) ? text.map(Number) : text;
  });
  const compare = (a: number, b: number): number => {
    for (let i = 0; i < order.length; i++) {
      const [x, y] = [keys[i][a], keys[i][b]];
      if (x !== y) return (x < y ? -1 : 1) * (order[i][1] === 'desc' ? -1 : 1);
    }
    return a - b;
  };
  const sorted = rows.map((_row, i) => i).sort(compare).map((i) => rows[i]);
  rows[0]?.parentElement?.append(...sorted);
}
