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
