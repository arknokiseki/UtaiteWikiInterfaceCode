import { anchorsIn, compare, read } from './render.ts';

const row = (n: string, title: string) => `<tr><td class="album-track-n">${n}</td><td><b>${title}</b></td><td>Someone</td><td></td></tr>`;
const page = (html: string, images: string[] = []) => read({ text: html, images, externallinks: [], categories: [] });

test('reads tracks without their number', () => {
  const r = page(`<div class="album x" id="A_&amp;_B">${row('1', 'One')}${row('1-ani', 'One')}</div><div class="album-other"></div>`);
  expect([...r.rows]).toEqual([['One | Someone', 2]]);
  expect(r.albums).toBe(1);
  expect(r.ids.has('A_&_B')).toBe(true);
});
test('a track that is gone is lost, a shared one is only there fewer times', () => {
  const result = compare([page(row('1', 'Shared') + row('1', 'Shared') + row('2', 'Bonus'), ['A.png'])], page(row('1', 'Shared') + row('2-fr', 'Bonsu')));
  expect(result.lost).toEqual(['track: Bonus | Someone', 'image: A.png']);
  expect(result.fewer).toEqual(['2 → 1: Shared | Someone']);
  expect(result.added).toEqual(['track: Bonsu | Someone']);
});
test('finds errors and raw template code', () => {
  expect(page('<strong class="error">Bad</strong><p>{{Album</p>').errors).toEqual(['Bad', 'raw code: {{Album</p>']);
});
test('finds links to anchors of the old pages', () => {
  expect(anchorsIn('[[rib/Discography/2016-2020#Some album|x]] [[Other#a]] [[Rib/Discography]]', ['Rib/Discography/2016-2020']))
    .toEqual([{ title: 'Rib/Discography/2016-2020', anchor: 'Some_album' }]);
});
