import { readSearch, searchKey, writeSearch } from './url-search.js';

const at = (query: string) => history.replaceState(null, '', '/wiki/Magnet' + query);

test('each long table has its own name, and the first keeps searchName', () => {
  document.body.innerHTML = '<table class="dataTable dt-short"></table><table class="datatable"></table>'
    + '<table class="songlist-dt"></table><table class="dataTable"></table>';
  const [, a, b, c] = document.querySelectorAll('table');
  expect([a, b, c].map(searchKey)).toEqual(['searchName', 'searchName2', 'searchName3']);
});

test('reads what Template:AI links to', () => {
  at('?searchName=Yunomi%20A%26B');
  expect(readSearch('searchName')).toBe('Yunomi A&B');
  expect(readSearch('searchName2')).toBe('');
});

test('writes one table without touching the rest of the address', () => {
  at('?title=A/B:C&searchName=kano#covers');
  writeSearch('searchName2', '花たん & co');
  expect(location.search).toBe(`?title=A/B:C&searchName=kano&searchName2=${encodeURIComponent('花たん & co')}`);
  writeSearch('searchName2', '');
  writeSearch('searchName', '');
  expect(location.search + location.hash).toBe('?title=A/B:C#covers');
});
