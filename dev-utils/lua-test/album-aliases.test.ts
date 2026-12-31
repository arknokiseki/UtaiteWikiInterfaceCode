import { loadLuaModule, type LuaModule } from './lua-harness.ts';

const MODULE = 'wiki/modules/Album.lua';

function luaTable(o: Record<string, string>): string {
  return `{${Object.entries(o).map(([k, v]) => `['${k}']=${JSON.stringify(v)}`).join(',')}}`;
}

const TRACK_SHORT: Record<string, string> = {
  t: 'title', i: 'info', u: 'utaite', s: 'utaite', l: 'lyricist', c: 'composer',
  a: 'arranger', g: 'group', len: 'length', op: 'otherprod',
};
const ALBUM_SHORT: Record<string, string> = {
  xfdy: 'crossfadeyt', xfdyt: 'crossfadeyt', xfdn: 'crossfadennd', xfdnnd: 'crossfadennd', xfdsc: 'crossfadesc', at: 'albumtitle', ojt: 'officialjaptitle',
  ort: 'officialromtitle', oet: 'officialengtitle', date: 'datereleased', art: 'albumartist',
  catno: 'catalognumber', spid: 'spotifyalbumid', plyt: 'playlistyt',
};

describe('Module:Album short parameter names', () => {
  let m: LuaModule;
  beforeEach(() => {
    m = loadLuaModule(MODULE);
  });

  const track = (args: Record<string, string>, i: number, field: string): string =>
    m.eval(`M._collectTracks(${luaTable(args)})[${i}].${field}`);

  it.each(Object.entries(TRACK_SHORT))('t<N>%s is t<N>%s', (short, field) => {
    expect(m.eval(`M._canonical('t12${short}')`)).toBe(`t12${field}`);
    expect(m.eval(`M._canonical('track12${short}')`)).toBe(`track12${field}`);
    // After a suffix letter, for every letter: t14bt is the title of 14b.
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      expect(m.eval(`M._canonical('t14${letter}${short}')`)).toBe(`t14${letter}${field}`);
    }
  });

  it.each(Object.entries(ALBUM_SHORT))('%s is %s', (short, long) => {
    expect(m.eval(`M._canonical('${short}')`)).toBe(long);
  });

  it('keeps every long name as it is, so none reads as a suffix plus a short name', () => {
    for (const f of ['title', 'info', 'utaite', 'lyricist', 'composer', 'arranger', 'group',
      'length', 'otherprod', 'n', 'bonus', 'hidden']) {
      expect(m.eval(`M._canonical('t3${f}')`)).toBe(`t3${f}`);
      expect(m.eval(`M._canonical('t3b${f}')`)).toBe(`t3b${f}`);
    }
    for (const k of ['track', 'tsp', 'tss', 'type', 'toctitle', 'image3', 'imagealt1', 'download2', 'label', 'notes', 'singers']) {
      expect(m.eval(`M._canonical('${k}')`)).toBe(k);
    }
  });

  it('collects a tracklist written in short names, suffixed tracks included', () => {
    const args = {
      t1t: 'Melt', t1l: 'ryo', t1c: 'ryo', t1a: 'halyosy', t1u: 'Gero', t1i: 'Live', t1len: '4:16',
      t1bt: 'Extra', t1ba: 'Someone', t1n: '01', t2t: 'Alone', t2s: 'Ado', t2title: '',
    };
    expect(m.eval(`#M._collectTracks(${luaTable(args)})`)).toBe('3');
    expect(track(args, 1, 'title')).toBe('Melt');
    expect(track(args, 1, 'arranger')).toBe('halyosy');
    expect(track(args, 1, 'utaite')).toBe('Gero');
    expect(track(args, 1, 'length')).toBe('4:16');
    expect(track(args, 1, 'n')).toBe('01');
    expect(track(args, 2, 'title')).toBe('Extra');
    expect(track(args, 2, 'arranger')).toBe('Someone');
    expect(track(args, 3, 'title')).toBe('Alone');
    expect(track(args, 3, 'utaite')).toBe('Ado');
  });

  it('prefers the long name when both are filled, and the filled one when not', () => {
    expect(track({ t1title: 'Long', t1t: 'Short' }, 1, 'title')).toBe('Long');
    expect(track({ t1title: '', t1t: 'Short' }, 1, 'title')).toBe('Short');
    expect(track({ t1t: 'A', t1utaite: 'Long', t1singers: 'Other', t1s: 'S' }, 1, 'utaite')).toBe('Long');
  });

  const html = (args: Record<string, string>): string => m.eval(
    `(function() local b = M._build(${luaTable(args)}, 'Root') local s = b.card for _, t in ipairs(b.tabs) do s = s .. t.label .. t.content end return s end)()`,
  );

  it('reads short album names in the card and the tabs', () => {
    const out = html({
      at: 'My Album', date: 'July 7, 2024', art: 'Painter', catno: 'LGIN-1', ort: 'Romaji',
      xfdy: '7oYbEQ1_pjg', xfdn: 'sm20071610', spid: '3y5m8YvNm0yGHYoi4ada4V',
    });
    for (const s of ['My Album', 'July 7, 2024', 'Painter', 'LGIN-1', 'Romaji', '>Crossfade Preview<',
      '7oYbEQ1_pjg', 'sm20071610', '3y5m8YvNm0yGHYoi4ada4V']) {
      expect(out).toContain(s);
    }
  });

  it.each(['crossfadesc', 'crossfadesoundcloud', 'crossfadeSoundCloud', 'xfdsc'])('reads the SoundCloud crossfade from %s', (name) => {
    const out = html({ at: 'A', [name]: 'https://soundcloud.com/bu2fr6/0zrjktulc2ed' });
    expect(out).toContain('>Crossfade Preview<');
    expect(out).toContain('https://soundcloud.com/bu2fr6/0zrjktulc2ed');
  });

  it('reads the older album spellings live pages still use', () => {
    const out = html({
      albumtitle: 'A', crossfadeYTID: '7oYbEQ1_pjg', crossfadeNNDID: 'sm20071610', albumArtist: 'Painter',
    });
    for (const s of ['7oYbEQ1_pjg', 'sm20071610', 'Painter']) expect(out).toContain(s);
  });

  it('reads short names in the legacy design too', () => {
    const v = `M._legacyParts(${luaTable({ at: 'My Album', art: 'Painter', xfdy: '7oYbEQ1_pjg', t1t: 'Melt' })}).values`;
    expect(m.eval(`${v}.albumtitle`)).toBe('My Album');
    expect(m.eval(`${v}.albumartist`)).toContain('Painter');
    expect(m.eval(`${v}.crossfade`)).toContain('7oYbEQ1_pjg');
    expect(m.eval(`${v}.track1title`)).toContain('Melt');
  });
});
