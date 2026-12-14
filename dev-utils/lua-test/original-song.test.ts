import { loadLuaModule, type LuaModule } from './lua-harness.ts';

const MODULE = 'wiki/modules/OriginalSong.lua';

describe('Module:OriginalSong _titlesFromPage', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const titles = (page: string) => {
    const t = m.eval(`(function() local a, b = M._titlesFromPage(${JSON.stringify(page)}); return a .. '|' .. tostring(b) end)()`);
    return t.split('|');
  };

  it('splits the last segment at the trailing parentheses', () => {
    expect(titles('SIXFONIA/Songs/Meguri JP (Meguri)')).toEqual(['Meguri JP', 'Meguri']);
  });
  it('keeps a title without parentheses whole', () => {
    expect(titles('SIXFONIA/Songs/J0KER')).toEqual(['J0KER', 'nil']);
  });
  it('takes only the last parenthesised group as the romanization', () => {
    expect(titles('G/Songs/A (b) (c)')).toEqual(['A (b)', 'c']);
  });
  it('works without a space before the parentheses', () => {
    expect(titles('G/Songs/Kanji(Romaji)')).toEqual(['Kanji', 'Romaji']);
  });
  it('works on a root page', () => {
    expect(titles('Song (Romaji)')).toEqual(['Song', 'Romaji']);
  });
});
