import { loadLuaModule, type LuaModule } from './lua-harness.ts';

const MODULE = 'wiki/modules/Album.lua';

function luaTable(o: Record<string, string>): string {
  return `{${Object.entries(o).map(([k, v]) => `['${k}']=${JSON.stringify(v)}`).join(',')}}`;
}

describe('Module:Album assembly', () => {
  let m: LuaModule;
  beforeEach(() => {
    m = loadLuaModule(MODULE);
  });

  const build = (o: Record<string, string>, root = 'Test Singer') =>
    `M._build(${luaTable(o)}, ${JSON.stringify(root)})`;

  const base = { albumtitle: 'A', datereleased: '2024-01-01', t1title: 'Melt', t1composer: 'ryo' };

  it('always produces a Tracklist tab first', () => {
    expect(m.eval(`${build(base)}.tabs[1].label`)).toBe('Tracklist');
  });

  it('includes the card', () => {
    expect(m.eval(`${build(base)}.card`)).toContain('album-row');
  });

  it('omits the Cover Art tab when there is no gallery', () => {
    expect(m.eval(`table.concat((function() local t={} for _,x in ipairs(${build(base)}.tabs) do t[#t+1]=x.label end return t end)(), '|')`))
      .not.toContain('Cover Art');
  });

  it('adds the Cover Art tab when a gallery exists', () => {
    const o = { ...base, gallery: '{{Gallery|a.png}}' };
    expect(m.eval(`table.concat((function() local t={} for _,x in ipairs(${build(o)}.tabs) do t[#t+1]=x.label end return t end)(), '|')`))
      .toContain('Cover Art');
  });

  it('adds a Crossfade tab only when crossfadeyt is set', () => {
    const labels = (o: Record<string, string>) =>
      m.eval(`table.concat((function() local t={} for _,x in ipairs(${build(o)}.tabs) do t[#t+1]=x.label end return t end)(), '|')`);
    expect(labels(base)).not.toContain('Crossfade');
    expect(labels({ ...base, crossfadeyt: 'oGOLMXW2E3Y' })).toContain('Crossfade');
    // No video id in it, so there is nothing to embed
    expect(labels({ ...base, crossfadeyt: '???' })).not.toContain('Crossfade');
    expect(labels({ ...base, crossfadeyt: 'https://www.youtube.com/playlist?list=OLAK5uy_l9AX81oea4' })).not.toContain('Crossfade');
  });

  it('threads the root name into the utaite fallback', () => {
    expect(m.eval(`${build(base, 'Mafumafu')}.tracklist`)).toContain('Mafumafu');
  });

  it('renders legacy <tr> passthrough unchanged', () => {
    const o = { albumtitle: 'A', datereleased: 'x', track: '<tr><td>1</td><td>Old</td></tr>' };
    const html = m.eval(`${build(o)}.tracklist`);
    expect(html).toContain('<td>Old</td>');
    expect(html).toContain('album-track-legacy');
  });

  // _build takes an `expand` callback so it stays frame-free and testable;
  // main passes frame:preprocess. #invoke output is not re-expanded for
  // parser functions, so generated {{#ev:}} wikitext must go through it.
  const buildX = (o: Record<string, string>) =>
    `M._build(${luaTable(o)}, 'Test Singer', function(s) return '<<' .. s .. '>>' end)`;

  const tabContent = (o: Record<string, string>, label: string) =>
    m.eval(
      `(function() for _,t in ipairs(${buildX(o)}.tabs) do if t.label == '${label}' then return t.content end end return '' end)()`,
    );

  it('embeds the YouTube crossfade rather than printing the id', () => {
    const html = tabContent({ ...base, crossfadeyt: 'oGOLMXW2E3Y' }, 'Crossfade');
    expect(html).toContain('<<{{#ev:youtube|oGOLMXW2E3Y||inline|}}>>');
  });

  it('finds the video id in a messy crossfade value', () => {
    for (const v of ['z0cw7x9jno0&feature=youtu.be', 'v=z0cw7x9jno0', 'https://www.youtube.com/watch?v=z0cw7x9jno0&t=31s', 'https://youtu.be/z0cw7x9jno0']) {
      expect(tabContent({ ...base, crossfadeyt: v }, 'Crossfade')).toContain('{{#ev:youtube|z0cw7x9jno0||inline|}}');
    }
  });

  it('passes the YouTube description through', () => {
    const html = tabContent(
      { ...base, crossfadeyt: 'oGOLMXW2E3Y', ytxfddesc: 'Official crossfade' },
      'Crossfade',
    );
    expect(html).toContain('{{#ev:youtube|oGOLMXW2E3Y||inline|Official crossfade}}');
  });

  it('embeds the NND crossfade', () => {
    const html = tabContent({ ...base, crossfadennd: 'sm12345' }, 'Crossfade');
    expect(html).toContain('<<{{#ev:niconico|sm12345||inline|}}>>');
  });

  it('embeds the SoundCloud crossfade from any form of its address', () => {
    const url = 'https://soundcloud.com/bu2fr6/0zrjktulc2ed';
    for (const v of [url, `${url}/`, `${url}?si=abc&utm_source=clipboard`, 'http://www.soundcloud.com/bu2fr6/0zrjktulc2ed',
      'https://m.soundcloud.com/bu2fr6/0zrjktulc2ed', 'soundcloud.com/bu2fr6/0zrjktulc2ed', 'bu2fr6/0zrjktulc2ed']) {
      const o = { ...base, crossfadesc: v, scxfddesc: 'Official' };
      expect(tabContent(o, 'Crossfade')).toContain(`<<{{#ev:soundcloud|${url}|640x300|inline|Official}}>>`);
      expect(m.eval(`M._soundcloudCheck(${luaTable(o)})`)).toBe('');
    }
    expect(tabContent({ ...base, crossfadesc: 'user/sets/name' }, 'Crossfade')).toContain('|https://soundcloud.com/user/sets/name|');
    expect(tabContent({ ...base, crossfadesc: 'user/track/s-AbC123' }, 'Crossfade')).toContain('|https://soundcloud.com/user/track/s-AbC123|');
  });

  it('shows no SoundCloud player without a track, and lists the page', () => {
    for (const v of ['???', 'https://soundcloud.com/bu2fr6', 'https://on.soundcloud.com/AbCdE', 'https://example.org/a/b', 'a/b|c']) {
      const o = { ...base, xfdsc: v };
      expect(tabContent(o, 'Crossfade')).toBe('');
      expect(m.eval(`M._soundcloudCheck(${luaTable(o)})`)).toBe('[[Category:Albums with unreadable SoundCloud links]]');
    }
    expect(m.eval(`M._soundcloudCheck(${luaTable({ ...base, xfdsc: '' })})`)).toBe('');
  });

  it('puts every crossfade player in one tab, named when there are several', () => {
    const one = tabContent({ ...base, xfdn: 'sm12345' }, 'Crossfade');
    expect(one).not.toContain('<h5>');
    const o = { ...base, xfdy: 'oGOLMXW2E3Y', xfdn: 'sm12345', xfdsc: 'bu2fr6/0zrjktulc2ed' };
    expect(m.eval(`#${buildX(o)}.tabs`)).toBe('2');
    const all = tabContent(o, 'Crossfade');
    expect(all.match(/<h5>\w+<\/h5><<\{\{#ev:\w+/g)).toEqual([
      '<h5>YouTube</h5><<{{#ev:youtube', '<h5>Niconico</h5><<{{#ev:niconico', '<h5>SoundCloud</h5><<{{#ev:soundcloud',
    ]);
    expect(all.match(/Crossfade Preview/g)).toHaveLength(1);
  });

  it('embeds the Spotify album, which the first cut dropped', () => {
    const html = tabContent({ ...base, spotifyalbumid: '3oaULsMEJ1' }, 'Streaming');
    expect(html).toContain('<<{{#ev:spotifyalbum|3oaULsMEJ1}}>>');
  });

  it('embeds a YouTube playlist from its id or its address', () => {
    const id = 'OLAK5uy_l9AX81oea4_H9JPHVkSv_8Fv2q3OtGqHM';
    for (const v of [id, `https://www.youtube.com/playlist?list=${id}`, `https://music.youtube.com/playlist?list=${id}&si=abc`, `${id}&si=abc`]) {
      expect(tabContent({ ...base, playlistyt: v }, 'Streaming')).toContain(`<<{{#ev:youtubeplaylist|${id}}}>>`);
    }
  });

  it('shows no playlist player without a playlist id', () => {
    for (const v of ['', '???', 'oGOLMXW2E3Y', 'https://www.youtube.com/watch?v=oGOLMXW2E3Y']) {
      expect(tabContent({ ...base, playlistyt: v }, 'Streaming')).toBe('');
    }
  });

  it('still shows a Streaming tab with only streams and no spotify id', () => {
    const html = tabContent({ ...base, streams: '{{LType2|spotify|x}}' }, 'Streaming');
    expect(html).toContain('{{LType2|spotify|x}}');
    expect(html).not.toContain('#ev:spotifyalbum');
  });

  it('keeps the crossfade heading from the old template', () => {
    const html = tabContent({ ...base, crossfadeyt: 'oGOLMXW2E3Y' }, 'Crossfade');
    expect(html).toContain('Crossfade Preview');
  });
});
