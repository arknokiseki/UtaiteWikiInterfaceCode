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

type Kind = 'text' | 'art' | 'video' | 'icons' | 'blank';

function kindOf(cell: HTMLTableCellElement): Kind {
  if (cell.querySelector('.embedvideo, iframe, video')) return 'video';
  const text = (cell.textContent ?? '').trim();
  if (/^[-–—]$/.test(text)) return 'blank';
  if (text) return 'text';
  if ([...cell.querySelectorAll('img')].some((img) => Number(img.getAttribute('width')) >= 48)) return 'art';
  return cell.querySelector('a, img, svg, [class*="icon"]') ? 'icons' : 'blank';
}

/**
 * What the styles need to know about each cell: the name of its column, whether there is
 * nothing in it, and whether its column is one of pictures, videos or icons (dt-col-…).
 */
export function labelCells(table: HTMLTableElement): void {
  const heads = [...(table.tHead?.rows[0]?.cells ?? [])];
  const rows = bodyRows(table).filter((row) => row.cells.length === heads.length);
  heads.forEach((head, i) => {
    const name = (head.textContent ?? '').trim();
    const cells = rows.map((row) => row.cells[i]);
    const kinds = cells.map(kindOf);
    const filled = kinds.filter((kind) => kind !== 'blank');
    const kind = (['art', 'video', 'icons'] as const)
      .find((k) => filled.filter((x) => x === k).length > filled.length / 2);
    if (kind) [head, ...cells].forEach((cell) => cell.classList.add(`dt-col-${kind}`));
    cells.forEach((cell, r) => {
      if (name) cell.dataset.label = name;
      cell.classList.toggle('dt-blank', kinds[r] === 'blank');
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
