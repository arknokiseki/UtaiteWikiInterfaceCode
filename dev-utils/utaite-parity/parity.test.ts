import { diff, type Rendered } from './parity.ts';

const cell = (href: string, title = '') =>
  `<div class="pi-smart-data-value pi-data-value" style="width: 14%" data-source="A"><center><abbr title="${title}"><a href="${href}"><i class="fa-brands fa-x"></i></a></abbr></center></div>`;
const page = (cells: string, row = 'Ado', extra: Partial<Rendered> = {}): Rendered => ({
  html: `<div id="utaite-schema-data" data-name="Ado"></div><aside class="portable-infobox"><div data-source="b">${row}</div><section>${cells}</section></aside>`,
  categories: [], links: [], properties: {}, bucket: [], warnings: [], ms: [], ...extra });
const kinds = (a: Rendered, b: Rendered) => diff(a, b).map((d) => d.kind);

describe('utaite parity', () => {
  const two = cell('https://a/1') + cell('https://a/2');
  it('the same', () => expect(diff(page(two), page(two))).toEqual([]));
  it('spaces do not count', () => expect(diff(page(two, 'A  b'), page(two, 'A \n b '))).toEqual([]));
  it('a missing, changed or doubled icon', () => {
    expect(kinds(page(two), page(cell('https://a/1')))).toEqual(['icon']);
    expect(kinds(page(two), page(cell('https://a/1') + cell('https://a/3')))).toEqual(['icon', 'icon']);
    expect(kinds(page(two), page(two + cell('https://a/2')))).toEqual(['icon']);
  });
  it('another order', () => expect(kinds(page(two), page(cell('https://a/2') + cell('https://a/1')))).toEqual(['icon']));
  it('another hover text', () => expect(kinds(page(cell('https://a/1', 'x')), page(cell('https://a/1', 'y')))).toEqual(['hover']));
  it('rows, categories, links and data', () => {
    expect(kinds(page('', 'A'), page('', 'B'))).toEqual(['row']);
    expect(kinds(page(''), page('', 'Ado', { categories: ['X', 'Utaite_with_unknown_fields'] }))).toEqual(['category', 'check-category']);
    expect(kinds(page('', 'Ado', { links: ['HasUtaiteProfile::true', 'Eve'] }), page(''))).toEqual(['junk-link', 'link']);
    expect(kinds(page('', 'Ado', { bucket: [{ bucket: 'utaite', data: { name: 'a' } }] }), page(''))).toEqual(['bucket']);
  });
});
