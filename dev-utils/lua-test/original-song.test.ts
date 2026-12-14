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

describe('Module:OriginalSong _mergeCredits', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const luaArgs = (o: Record<string, string>) =>
    `{${Object.entries(o).map(([k, v]) => `[${JSON.stringify(k)}]=${JSON.stringify(v)}`).join(',')}}`;
  const credits = (o: Record<string, string>) => m.eval(`(function()
      local out = {}
      for _, c in ipairs(M._mergeCredits(${luaArgs(o)})) do out[#out + 1] = c.label .. '=' .. c.value end
      return table.concat(out, ';')
    end)()`);

  it('keeps different people in separate cells, in role order', () => {
    expect(credits({ music: 'B', lyrics: 'A' })).toBe('Lyrics=A;Music=B');
  });
  it('merges roles with the same people', () => {
    expect(credits({ lyrics: 'A', music: 'B', arrangement: 'B' })).toBe('Lyrics=A;Music · Arrangement=B');
  });
  it('one person for everything is one cell', () => {
    expect(credits({ lyrics: 'A', music: 'A', arrangement: 'A' })).toBe('Lyrics · Music · Arrangement=A');
  });
  it('compares whole values, trimmed', () => {
    expect(credits({ lyrics: ' A ', music: 'A, C' })).toBe('Lyrics=A;Music=A, C');
  });
  it('adds extra roles after the standard ones, in number order, merging too', () => {
    expect(credits({ music: 'B', credit2label: 'Bass', credit2: 'D', credit1label: 'Guitar', credit1: 'B' }))
      .toBe('Music · Guitar=B;Bass=D');
  });
  it('skips an extra without a label or a value, and empty roles', () => {
    expect(credits({ credit1: 'X', credit2label: 'Bass', mix: '' })).toBe('');
  });
});
