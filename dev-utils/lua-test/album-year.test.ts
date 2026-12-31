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
    ['December 31, 2015', '2015-12-31'], ['July 07, 2024', '2024-07-07'], ['Dec 30, 2015', '2015-12-30'], ['Sept. 3rd, 2015', '2015-09-03'],
    // Several dates or events: the first one
    ['August 2, 2019 (Comiket 96), October 9, 2019 (Commercial)', '2019-08-02'], ['December 31, 2015 (Comiket 89) / January 07, 2016', '2015-12-31'],
    ['November 14, 2015 (THE VOC@LOiD M@STER 33)', '2015-11-14'], ['October 25, 2015 (M3) - [https://soundcloud.com/7uta/2ndalbum_xfd Crossfade]', '2015-10-25'],
    ['August 27, 2016 (Pre-sale in XYZ Tour Summer 2016)\nAugust 31, 2016 (Village Vanguard ver.)\nSeptember 07, 2016 (Tsutaya ver.)\nSeptember 14, 2016 (Animate ver.)', '2016-08-27'],
    ['August 27, 2016 (Pre-sale)<br />August 31, 2016', '2016-08-27'], ['Comiket 96: August 2, 2019', '2019-08-02'],
    // Day first, unless there is no such month
    ['19/01/2019', '2019-01-19'], ['30/06/2019', '2019-06-30'], ['05/06/2019', '2019-06-05'], ['01/19/2019', '2019-01-19'], ['1.2.2019', '2019-02-01'],
    ['2016.08.05', '2016-08-05'], ['2016-8-5 (C90)', '2016-08-05'], ['2017年3月1日', '2017-03-01'], ['2017年3月', '2017-03'],
    ['2 August 2019', '2019-08-02'], ['August&nbsp;2, 2019', '2019-08-02'], ['August 2019', '2019-08'], ['2015', '2015'], ['Summer 2016', '2016'],
    // No such day
    ['February 30, 2019', '2019-02'], ['February 29, 2020', '2020-02-29'], ['45/45/2019', '2019'],
    ['', ''], ['TBA', ''], ['Comiket 89', ''],
  ])('the first date of %j is %s', (date, iso) => expect(m.eval(`M._isoDate(${JSON.stringify(date)})`)).toBe(iso));
  it('writes the date for the list, from saved dates and from ones as typed', () => {
    const list = (date: string, release: string) => m.eval(`M._listDate(${JSON.stringify(date)}, ${JSON.stringify(release)})`);
    expect(list('2019-08-02', 'August 2, 2019 (Comiket 96)')).toBe('2019.08.02');
    expect(list('December 31, 2015 (Comiket 89)', '')).toBe('2015.12.31');
    expect(list('2019', '2019')).toBe('2019');
    expect(list('', 'TBA')).toBe('TBA');
    expect(list('', '')).toBe('');
  });
  it.each([
    [{ datereleased: 'April 03, 20091' }, true], [{ date: 'TBA' }, true], [{ releasedate: 'soon' }, true],
    [{ datereleased: 'December 31, 2015 (Comiket 89)' }, false], [{ date: '19/01/2019' }, false], [{ datereleased: ' ' }, false], [{ date: '-' }, false], [{}, false],
  ])('%j is listed for editors: %s', (args, listed) => {
    expect(m.eval(`M._dateCheck(${toLua(args)})`)).toBe(listed ? '[[Category:Albums with unreadable dates]]' : '');
  });
});
