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

describe('Module:OriginalSong _displayTitleHtml', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const dt = (page: string) => m.eval(`tostring(M._displayTitleHtml(${JSON.stringify(page)}))`);

  it('hides the path and wraps the title before the romanization', () => {
    expect(dt('SIXFONIA/Songs/廻 (Meguri)')).toBe(
      '<span style="display:none">SIXFONIA/Songs/</span><span class="os-dt-main">廻</span> (Meguri)');
  });
  it('wraps a title without parentheses whole', () => {
    expect(dt('SIXFONIA/Songs/J0KER')).toBe(
      '<span style="display:none">SIXFONIA/Songs/</span><span class="os-dt-main">J0KER</span>');
  });
  it('keeps the spacing before the parentheses as written', () => {
    expect(dt('G/Songs/Kanji(Romaji)')).toBe(
      '<span style="display:none">G/Songs/</span><span class="os-dt-main">Kanji</span>(Romaji)');
  });
  it('gives nothing for a root page', () => {
    expect(dt('Song (Romaji)')).toBe('nil');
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
  it('credits the thumbnail after the illustration', () => {
    expect(credits({ video: 'E', thumbnail: 'S', illustration: 'D' })).toBe('Illustration=D;Video Thumbnail=S;Video=E');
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

describe('Module:OriginalSong formatting', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const pair = (expr: string) =>
    m.eval(`(function() local a, b = ${expr}; return tostring(a) .. '|' .. tostring(b) end)()`);

  it('formats full dates, months and years', () => {
    expect(pair(`M._formatDate('2026-02-21')`)).toBe('February 21, 2026|true');
    expect(pair(`M._formatDate('2026-12')`)).toBe('December 2026|true');
    expect(pair(`M._formatDate(' 2026 ')`)).toBe('2026|true');
  });
  it('returns unreadable dates as typed', () => {
    expect(pair(`M._formatDate('21/02/2026')`)).toBe('21/02/2026|false');
    expect(pair(`M._formatDate('2026-13-01')`)).toBe('2026-13-01|false');
    expect(pair(`M._formatDate('2026-02-32')`)).toBe('2026-02-32|false');
  });
  it('formats view counts with separators and a plus', () => {
    expect(pair(`M._formatViews('5000000')`)).toBe('5,000,000+|5000000');
    expect(pair(`M._formatViews('120,000+')`)).toBe('120,000+|120000');
    expect(pair(`M._formatViews('999')`)).toBe('999+|999');
  });
  it('returns a non-number as typed, without a number', () => {
    expect(pair(`M._formatViews('about 5M')`)).toBe('about 5M|nil');
  });
});

describe('Module:OriginalSong _selectSingers', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const DATA = `{ members = {
    { key = 'lan', aliases = {} },
    { key = 'kosame', aliases = {} },
    { key = 'natsu', aliases = { 'hima72' } },
  } }`;
  const pick = (list: string) => m.eval(`(function()
      local found, unknown = M._selectSingers(${DATA}, ${JSON.stringify(list)})
      local keys = {}
      for _, s in ipairs(found) do keys[#keys + 1] = s.key end
      return table.concat(keys, ',') .. '|' .. table.concat(unknown, ',')
    end)()`);

  it('the whole group when nothing is listed', () => {
    expect(pick('')).toBe('lan,kosame,natsu|');
  });
  it('a subset in group order, whatever order it is written in', () => {
    expect(pick('natsu, lan')).toBe('lan,natsu|');
  });
  it('aliases and case are accepted', () => {
    expect(pick('HIMA72')).toBe('natsu|');
  });
  it('reports names that are not members', () => {
    expect(pick('lan, someone')).toBe('lan|someone');
  });
});

describe('Module:OriginalSong _links', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const links = (o: Record<string, string>) => m.eval(`(function()
      local out = {}
      for _, l in ipairs(M._links(${`{${Object.entries(o).map(([k, v]) => `[${JSON.stringify(k)}]=${JSON.stringify(v)}`).join(',')}}`})) do
        out[#out + 1] = l.name .. '>' .. l.url
      end
      return table.concat(out, ';')
    end)()`);

  it('builds links in a fixed order', () => {
    expect(links({ spotify: 'T1', youtube: 'Y1', niconico: 'sm9' })).toBe(
      'YouTube>https://www.youtube.com/watch?v=Y1;Niconico>https://www.nicovideo.jp/watch/sm9;Spotify>https://open.spotify.com/track/T1');
  });
  it('uses the video ID as the YouTube link when there is none', () => {
    expect(links({ videoid: 'V1' })).toBe('YouTube>https://www.youtube.com/watch?v=V1');
  });
  it('keeps an Apple Music URL and drops anything that is not a URL', () => {
    expect(links({ applemusic: 'https://music.apple.com/jp/song/x/1' })).toBe('Apple Music>https://music.apple.com/jp/song/x/1');
    expect(links({ applemusic: 'not a url' })).toBe('');
  });
  it('builds Bilibili links', () => {
    expect(links({ bilibili: 'BV1xx' })).toBe('Bilibili>https://www.bilibili.com/video/BV1xx');
  });
});

describe('Module:OriginalSong _license', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const license = (o: Record<string, string>) => m.eval(`(function()
      local text, known = M._license({${Object.entries(o).map(([k, v]) => `[${JSON.stringify(k)}]=${JSON.stringify(v)}`).join(',')}})
      return tostring(known) .. '|' .. text
    end)()`);

  it('defaults to the fair use notice', () => {
    const out = license({});
    expect(out.startsWith('true|')).toBe(true);
    expect(out).toContain('[[Wikipedia:fair use|fair use]]');
    expect(out).toContain('[[Utaite Wiki:Administrators|administrators]]');
  });
  it('says so when the lyrics are here with permission, or from their owner', () => {
    expect(license({ license: 'permission' })).toBe('true|The lyrics on this page are presented with explicit permission from the copyright holder.');
    expect(license({ license: ' Self ' })).toBe('true|The lyrics on this page were added by the copyright holder.');
  });
  it('a custom license replaces the notice', () => {
    expect(license({ license: 'permission', customlicense: 'Licensed for this wiki only.' })).toBe('true|Licensed for this wiki only.');
  });
  it('an unknown license falls back to fair use and is reported', () => {
    const out = license({ license: 'cc-by-zz' });
    expect(out.startsWith('false|')).toBe(true);
    expect(out).toContain('fair use');
  });
});

describe('Module:OriginalSong _lyricsCredits', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const credits = (o: Record<string, string>) => m.eval(`(function()
      local out = {}
      for _, c in ipairs(M._lyricsCredits({${Object.entries(o).map(([k, v]) => `[${JSON.stringify(k)}]=${JSON.stringify(v)}`).join(',')}})) do
        out[#out + 1] = c.label .. '=' .. c.value
      end
      return table.concat(out, ';')
    end)()`);

  it('credits the romanization and the translation', () => {
    expect(credits({ romanization: '[[User:Ark|Ark]]', translation: 'Someone' }))
      .toBe('Romanization=[[User:Ark|Ark]];English translation=Someone');
  });
  it('an official translation with no known translator says so', () => {
    expect(credits({ translationofficial: 'yes' })).toBe('English translation=Official');
  });
  it('an official translation with a source or name keeps it', () => {
    expect(credits({ translation: 'YouTube subtitles', translationofficial: 'yes' }))
      .toBe('English translation=YouTube subtitles (official)');
  });
  it('nothing when neither is given', () => {
    expect(credits({ translationofficial: 'no' })).toBe('');
  });
});
