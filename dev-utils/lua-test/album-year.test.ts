import { loadLuaModule, toLua } from './lua-harness.ts';

describe('the year of an album', () => {
  const m = loadLuaModule('wiki/modules/Album.lua');
  it.each([
    ['December 31, 2011', '2011'], ['December 31, 2015 (Comiket 89)', '2015'], ['October 31, 2010 (M3-26)', '2010'], ['August 13, 2011 (C80)', '2011'],
    ['December 31, 2015 (Comiket 89) / January 07, 2016', '2015'], ['August 2, 2019 (Comiket 96), October 9, 2019 (Commercial)', '2019'],
    ['19/01/2019', '2019'], ['2016.08.05', '2016'], ['2015', '2015'], ['2017年3月1日', '2017'],
    ['[https://example.org/2009/x 2012]', '2012'], ['October 25, 2015 (M3) - [https://soundcloud.com/7uta/2ndalbum_xfd Crossfade]', '2015'],
    ['', ''], ['TBA', ''], ['Comiket 89', ''], ['catalogue 0123, 20151231', ''], ['0000', ''],
  ])('%s → %s', (date, year) => expect(m.eval(`M._year(${JSON.stringify(date)})`)).toBe(year));
  it('is empty without a date', () => expect(m.eval('M._year(nil)')).toBe(''));
  it.each([
    [{ datereleased: 'April 03, 20091' }, true], [{ date: 'TBA' }, true], [{ releasedate: 'soon' }, true],
    [{ datereleased: 'December 31, 2015 (Comiket 89)' }, false], [{ date: '19/01/2019' }, false], [{ datereleased: ' ' }, false], [{ date: '-' }, false], [{}, false],
  ])('%j is listed for editors: %s', (args, listed) => {
    expect(m.eval(`M._dateCheck(${toLua(args)})`)).toBe(listed ? '[[Category:Albums with unreadable dates]]' : '');
  });
});
