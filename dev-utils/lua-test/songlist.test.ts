import { loadLuaModule, type LuaModule } from './lua-harness.ts';

const MODULE = 'wiki/modules/SonglistFromJson.lua';

/** JS value → Lua table literal, enough for songs.json rows. */
export function toLua(v: unknown): string {
  if (v === null || v === undefined) return 'nil';
  if (Array.isArray(v)) return `{${v.map(toLua).join(',')}}`;
  if (typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `[${JSON.stringify(k)}]=${toLua(x)}`).join(',')}}`;
  }
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  return JSON.stringify(v);
}

/** A frame whose preprocess returns the wikitext unchanged. */
export const FRAME = '{ preprocess = function(_, s) return s end }';

describe('Module:SonglistFromJson owner matching', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const isOwner = (artist: string, owner: string) =>
    m.eval(`M._isOwnerArtist(${JSON.stringify(artist)}, ${JSON.stringify(owner)})`);

  it('matches a linked name', () => {
    expect(isOwner('[[Rinu]]', 'Rinu')).toBe('true');
  });
  it('matches plain text, ignoring case', () => {
    expect(isOwner('rinu', 'Rinu')).toBe('true');
  });
  it('matches the link target with underscores', () => {
    expect(isOwner('[[Light_Akarui|Akarui Light]]', 'Light Akarui')).toBe('true');
  });
  it('matches the display text', () => {
    expect(isOwner('[[Light Akarui|Akarui Light]]', 'Akarui Light')).toBe('true');
  });
  it('matches through the legacy {{!}} pipe', () => {
    expect(isOwner('[[Light Akarui{{!}}Akarui Light]]', 'Akarui Light')).toBe('true');
  });
  it('does not match someone else', () => {
    expect(isOwner('Jel', 'Rinu')).toBe('false');
  });
  it('does not match a longer name that contains the owner', () => {
    expect(isOwner('[[Rinu-chan]]', 'Rinu')).toBe('false');
  });
  it('never matches an empty owner', () => {
    expect(isOwner('', '')).toBe('false');
  });
  it('takes the owner from the first path segment', () => {
    expect(m.eval('M._ownerOf("Rinu/Songs/songs.json")')).toBe('Rinu');
    expect(m.eval('M._ownerOf("Ado")')).toBe('Ado');
  });
});

describe('Module:SonglistFromJson list row', () => {
  let m: LuaModule;
  beforeEach(() => { m = loadLuaModule(MODULE); });
  const row = (song: object, owner = 'Rinu') =>
    m.eval(`M._buildMobileItem(${FRAME}, ${toLua(song)}, 1, ${JSON.stringify(owner)})`);

  it('wraps the row in a grid div inside the li', () => {
    expect(row({ title: 'Kilmer', upload_date: '2020-05-05' }))
      .toMatch(/^<li><div class="songlist-ml-row"><div class="songlist-ml-main">/);
  });
  it('puts the date in its own span', () => {
    expect(row({ title: 'Kilmer', upload_date: '2020-05-05' }))
      .toContain('<span class="songlist-ml-date">2020-05-05</span>');
  });
  it('leaves the date empty when it is unknown', () => {
    expect(row({ title: 'Kilmer', upload_date: 'N/A' }))
      .toContain('<span class="songlist-ml-date"></span>');
  });
  it('emits links only for the sites the song has', () => {
    const html = row({ title: 'Kilmer', youtube_id: 'N2oCvXq3rOc' });
    expect(html).toContain('<span class="songlist-ml-links">{{yt|N2oCvXq3rOc}}</span>');
    expect(html).not.toContain('{{nnd');
  });
  it('omits the links span when there are no links', () => {
    expect(row({ title: 'Kilmer' })).not.toContain('songlist-ml-links');
  });
  it('puts featured artists on their own line, without the owner', () => {
    const html = row({ title: 'We Are!', featured_artists: ['Rinu', '[[Root]]', '[[Vau]]'] });
    expect(html).toContain('<span class="songlist-ml-feat">{{feat|[[Root]]}}{{feat|[[Vau]]}}</span>');
    expect(html).not.toContain('{{feat|Rinu}}');
  });
  it('omits the featured line when only the owner is listed', () => {
    expect(row({ title: 'Solo', featured_artists: ['[[Rinu]]'] })).not.toContain('songlist-ml-feat');
  });
  it('joins info parts with spaces, not line breaks', () => {
    const html = row({ title: 'Song', is_original: true, notes: ['Birthday cover'] });
    expect(html).toContain('<span class="songlist-ml-info">{{Orikyoku}} (Birthday cover)</span>');
  });
  it('omits the info span when there is nothing to say', () => {
    expect(row({ title: 'Kilmer' })).not.toContain('songlist-ml-info');
  });
});
