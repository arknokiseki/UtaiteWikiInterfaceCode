/** Keeps each table's search in the page address, so a reload or a shared link brings it back. */

/** Links on the wiki use this name (Template:AI), so the first table on a page must keep it. */
const NAME = 'searchName';

/** The address parameter of a table: searchName for the first one that can be searched, then searchName2, … */
export function searchKey(table: HTMLTableElement): string {
  const tables = [...document.querySelectorAll('table.dataTable, table.datatable, table.songlist-dt')]
    .filter((t) => !t.classList.contains('dt-short'));
  const i = tables.indexOf(table);
  return i > 0 ? NAME + (i + 1) : NAME;
}

export function readSearch(key: string): string {
  return new URLSearchParams(location.search).get(key) ?? '';
}

/** Leaves the other parameters exactly as they were written. */
export function writeSearch(key: string, value: string): void {
  if (readSearch(key) === value) return;
  const others = location.search.slice(1).split('&').filter((part) => part && part.split('=')[0] !== key);
  if (value) others.push(`${key}=${encodeURIComponent(value)}`);
  history.replaceState(history.state, '', location.pathname + (others.length ? `?${others.join('&')}` : '') + location.hash);
}
