import { addHeader, dropBrokenOrder, dropWikiSorting, isShort, labelCells, SHORT_ROWS, sortRows } from './table-prep.js';

function table(attrs: string, rows: string[][], head = ['Art', 'Singer']): HTMLTableElement {
  const tr = (cells: string[], tag: string) => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
  document.body.innerHTML = `<table ${attrs}><tbody>${tr(head, 'th')}${rows.map((r) => tr(r, 'td')).join('')}</tbody></table>`;
  const t = document.querySelector('table')!;
  addHeader(t);
  return t;
}
const column = (t: HTMLTableElement, i: number) => [...t.tBodies[0].rows].map((r) => r.cells[i].textContent);
const rows = (n: number) => Array.from({ length: n }, (_, i) => [`a${i}`, `b${i}`]);

test('the header row moves out of the body, once', () => {
  const t = table('', rows(2));
  addHeader(t);
  expect(t.tHead!.rows).toHaveLength(1);
  expect(column(t, 1)).toEqual(['b0', 'b1']);
  document.body.innerHTML = '<table></table>';
  expect(addHeader(document.querySelector('table')!)).toBe(false);
});

test('15 rows are short, 16 are not', () => {
  expect(isShort(table('', rows(SHORT_ROWS)))).toBe(true);
  expect(isShort(table('', rows(SHORT_ROWS + 1)))).toBe(false);
});

test.each(['data-json="x"', 'data-row-group="{}"', 'class="album-track-table"'])('%s is never short', (attrs) => {
  expect(isShort(table(attrs, rows(2)))).toBe(false);
});

describe('default order', () => {
  test('by the text of the column, whatever the case and markup', () => {
    const t = table(`data-order='[[1, "asc"]]'`, [['1', 'nayuta'], ['2', '<a>Kano</a>'], ['3', 'Amatsuki']]);
    sortRows(t);
    expect(column(t, 1)).toEqual(['Amatsuki', 'Kano', 'nayuta']);
  });

  test('by number, and downwards', () => {
    const t = table(`data-order='[0, "desc"]'`, [['2', ''], ['10', ''], ['1', '']]);
    sortRows(t);
    expect(column(t, 0)).toEqual(['10', '2', '1']);
  });

  test('by a second column when the first is equal', () => {
    const t = table(`data-order='[[1, "asc"], [0, "asc"]]'`, [['c', 'x'], ['a', 'x'], ['b', 'w']]);
    sortRows(t);
    expect(column(t, 0)).toEqual(['b', 'a', 'c']);
  });

  test('stays as written without data-order, or when rows are not alike', () => {
    const t = table('', [['b', ''], ['a', '']]);
    sortRows(t);
    expect(column(t, 0)).toEqual(['b', 'a']);
    const uneven = table(`data-order='[[0, "asc"]]'`, [['b', ''], ['a']]);
    sortRows(uneven);
    expect(column(uneven, 0)).toEqual(['b', 'a']);
  });

  test('a broken one is dropped, a good one stays', () => {
    const album = table('data-order="[[0, "asc"]]"', [['b', ''], ['a', '']]);
    expect(album.dataset.order).toBe('[[0, ');
    dropBrokenOrder(album);
    expect(album.hasAttribute('data-order')).toBe(false);
    expect(() => sortRows(album)).not.toThrow();
    const good = table(`data-order='[[1, "asc"]]'`, []);
    dropBrokenOrder(good);
    expect(good.hasAttribute('data-order')).toBe(true);
  });
});

test('MediaWiki no longer sorts a table that DataTables takes over', () => {
  const t = table('class="dataTable sortable jquery-tablesorter"', rows(2));
  const clicked = jest.fn();
  const th = t.tHead!.querySelector('th')!;
  th.className = 'headerSort noVis';
  th.title = 'Sort ascending';
  th.addEventListener('click', clicked);
  dropWikiSorting(t);
  const after = t.tHead!.querySelector('th')!;
  after.click();
  expect(clicked).not.toHaveBeenCalled();
  expect([t.className, after.className, after.title, after.textContent]).toEqual(['dataTable', 'noVis', '', 'Art']);
});

test('a cell with nothing to show is marked blank, one with only an icon is not', () => {
  const t = table('', [['<div>\n</div>', '<span class="nnd-icon"></span>']]);
  labelCells(t);
  expect([...t.tBodies[0].rows[0].cells].map((c) => c.classList.contains('dt-blank'))).toEqual([true, false]);
});

test('a lone dash counts as nothing', () => {
  const t = table('', [['-', '\u2014'], ['a - b', '-1']]);
  labelCells(t);
  expect([...t.querySelectorAll('td')].map((c) => c.classList.contains('dt-blank'))).toEqual([true, true, false, false]);
});

test('columns of pictures, videos and icons are marked, header included; text ones are not', () => {
  const art = '<img width="80">';
  const t = table('', [
    [art, '<div class="embedvideo"><button>Load video</button></div>', '<img width="20">', 'Kano'],
    [art, '', '<a href="#"></a>', `${art} Nayuta`],
    ['no picture', '', '', ''],
  ], ['Art', 'Video', 'Links', 'Singer']);
  labelCells(t);
  const kinds = (row: HTMLTableRowElement) => [...row.cells].map((c) => /dt-col-(\w+)/.exec(c.className)?.[1]);
  expect(kinds(t.tHead!.rows[0])).toEqual(['art', 'video', 'icons', undefined]);
  expect(kinds(t.tBodies[0].rows[2])).toEqual(['art', 'video', 'icons', undefined]);
});

test('cells get the name of their column', () => {
  const t = table('', [['x', 'y'], ['odd']]);
  labelCells(t);
  expect([...t.tBodies[0].querySelectorAll('td')].map((c) => c.dataset.label)).toEqual(['Art', 'Singer', undefined]);
});
