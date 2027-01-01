import { loadLuaModule, toLua } from './lua-harness.ts';

const SITES = 'wiki/modules/ServiceLink/sites.lua';

interface Site { key: string; name: string; kind: string; url: string; logo?: string | false; icon?: string | false; names?: string[] }

describe('Module:ServiceLink/sites', () => {
  const { sites, kinds } = loadLuaModule(SITES).json('M') as { sites: Site[]; kinds: { key: string }[] };
  const site = (key: string) => sites.find((s) => s.key === key);

  it('has the kinds in order', () => expect(kinds.map((k) => k.key)).toEqual(['shop', 'music', 'video']));
  it('every code means one site', () => {
    const codes = sites.flatMap((s) => [s.key, ...(s.names ?? [])]);
    expect(new Set(codes).size).toBe(codes.length);
    codes.forEach((c) => expect(c).toBe(c.toLowerCase()));
  });
  it('every site has a name, a known kind and one place for the id', () => sites.forEach((s) => {
    expect(s.name).toBeTruthy();
    expect(kinds.map((k) => k.key)).toContain(s.kind);
    if (s.key !== '00') expect(s.url.match(/%s/g)).toHaveLength(1);
  }));
  it.each([
    ['amazon', 'shop', 'http://www.amazon.co.jp/dp/%s'],
    ['spotify', 'music', 'https://open.spotify.com/intl-ja/album/%s'],
    ['sixfonia', 'shop', 'https://shop.sixfonia.com/products/%s'],
    ['yt', 'video', 'https://www.youtube.com/watch?v=%s'],
    ['nn', 'video', 'https://www.nicovideo.jp/watch/%s'],
    ['bb', 'video', 'https://www.bilibili.com/video/%s'],
    ['pp', 'music', 'https://piapro.jp/t/%s'],
    ['sc', 'music', 'https://soundcloud.com/%s'],
    ['tm', 'music', 'http://tmbox.net/pl/%s'],
  ])('%s', (key, kind, url) => expect(site(key)).toMatchObject({ kind, url }));
  it.each([['sp', 'spotify-track'], ['youtube', 'yt'], ['external', '00'], ['other', '00'], ['other shop', '00'], ['other shops', '00']])(
    '%s means %s', (code, key) => expect(site(key)?.names).toContain(code));
  it.each(['nicochokuhan', 'nn', 'bb', 'pp', 'sc', 'tm', '00'])(
    '%s has no logo', (key) => expect(site(key)?.logo).toBe(false));
  it.each(['sofmap', 'chrono store', 'voising-store', 'cielkocka', 'amatsuki', 'rakutenmusic', 'linemusic', 'amiami', 'dwango'])(
    '%s has no icon', (key) => expect(site(key)?.icon).toBe(false));
});

describe('Module:ServiceLink', () => {
  const { sites } = loadLuaModule(SITES).json('M') as { sites: Site[] };
  const m = loadLuaModule('wiki/modules/ServiceLink.lua', 'M', { modules: { 'Module:ServiceLink/sites': SITES } });
  /** The numbered parameters in a list, and the named ones. */
  const draw = (args: string[], named: Record<string, string> = {}) => m.eval(
    `(function() local a = ${toLua(args)}; for k, v in pairs(${toLua(named)}) do a[k] = v end
      local l = M._read(a, M._index(require('Module:ServiceLink/sites')))
      return l and M._draw(l) .. (l.check and ' CHECK' or '') or '' end)()`);

  it.each<[string[], Record<string, string>, string]>([
    // logo
    [['spotify', 'X'], {}, '[[File:spotify logo.png|160x32px|link=https://open.spotify.com/intl-ja/album/X|class=service-logo|Spotify]]'],
    [['Spotify ', ' X'], {}, '[[File:spotify logo.png|160x32px|link=https://open.spotify.com/intl-ja/album/X|class=service-logo|Spotify]]'],
    [['amazon', 'X', 'Type A'], {}, '[[File:amazon logo.png|160x32px|link=http://www.amazon.co.jp/dp/X|class=service-logo skin-invert|Amazon (Type A)]]'],
    [['fasic', 'X', '', 'JP'], {}, '[[File:fasic logo.png|160x32px|link=http://shop.fasic.jp/?pid=X|class=service-logo|Fasic (JP)]]'],
    [['fasic', 'X', 'CD', 'JP'], { style: 'big' }, '[[File:fasic logo.png|160x32px|link=http://shop.fasic.jp/?pid=X|class=service-logo|Fasic (CD, JP)]]'],
    [['toranoana2', 'X'], {}, '[[File:toranoana logo.png|160x32px|link=http://www.toranoana.jp/mailorder/article/X.html|class=service-logo|Toranoana]]'],
    // icon
    [['spotify-track', 'X'], { style: 'icon' }, '[[File:spotify-track.png|12px|link=https://open.spotify.com/intl-ja/track/X|Spotify]]&nbsp;'],
    [['amiami', 'X'], { style: 'Icon' }, '[[File:World.png|12px|link=https://www.amiami.jp/top/detail/detail?gcode=X|amiami]]&nbsp;'],
    // text, and sites without a logo
    [['yt', 'X', 'Official'], { style: 'text' }, '[[File:yt.png|16px|link=https://www.youtube.com/watch?v=X|YouTube]] [https://www.youtube.com/watch?v=X YouTube] <small>(Official)</small> '],
    [['nn', 'sm1'], {}, '[[File:Nnd32.png|16px|link=https://www.nicovideo.jp/watch/sm1|Niconico]] [https://www.nicovideo.jp/watch/sm1 Niconico] '],
    // any address
    [['00', 'http://a.jp/x', 'Shop A', 'CD'], {}, '[[File:World.png|16px|link=http://a.jp/x|Shop A]] [http://a.jp/x Shop A] <small>(CD)</small> '],
    [['other shop', 'http://www.a.jp/x'], {}, '[[File:World.png|16px|link=http://www.a.jp/x|a.jp]] [http://www.a.jp/x a.jp] '],
    [['VoxWave', 'http://a.fr/x', 'CD'], { style: 'icon' }, '[[File:World.png|12px|link=http://a.fr/x|VoxWave (CD)]]&nbsp;'],
    [['Amazon', 'http://www.amazon.de/dp/X'], {}, '[[File:amazon logo.png|160x32px|link=http://www.amazon.de/dp/X|class=service-logo skin-invert|Amazon]]'],
    [['comiczin', '123'], {}, '[[File:World.png|16px|link=|comiczin]] comiczin  CHECK'],
    [['other', '123'], {}, '[[File:World.png|16px|link=|123]] 123  CHECK'],
    // booth
    [['booth', '1', 'relu', 'DL'], {}, "[[File:booth logo.png|160x32px|link=https://relu.booth.pm/items/1|class=service-logo|relu's Booth (DL)]]"],
    [['booth', '1'], {}, '[[File:booth logo.png|160x32px|link=https://booth.pm/en/items/1|class=service-logo|Booth]]'],
    [['booth', '', 'relu', 'JP'], { style: 'icon' }, "[[File:booth.png|12px|link=https://relu.booth.pm|relu's Booth (JP)]]&nbsp;"],
    [['BOOTH', 'https://booth.pm/ja/items/1', '', 'JP'], {}, '[[File:booth logo.png|160x32px|link=https://booth.pm/ja/items/1|class=service-logo|Booth (JP)]]'],
    // = in the values: MediaWiki gives these as named parameters
    [['smapa', '', 'JP'], { 'http://smapa.jp/?pid': '35' }, '[[File:World.png|16px|link=http://smapa.jp/?pid=35|smapa]] [http://smapa.jp/?pid=35 smapa] <small>(JP)</small> '],
    [['smapa', 'JP'], { 'http://smapa.jp/?pid': '35' }, '[[File:World.png|16px|link=http://smapa.jp/?pid=35|smapa]] [http://smapa.jp/?pid=35 smapa] <small>(JP)</small> '],
    [['other', 'Shop A', 'CD'], { 'http://a.jp/?id': '3' }, '[[File:World.png|16px|link=http://a.jp/?id=3|Shop A]] [http://a.jp/?id=3 Shop A] <small>(CD)</small> '],
    [['amazon', 'X'], { 'gift: MAD': 'KAN' }, '[[File:amazon logo.png|160x32px|link=http://www.amazon.co.jp/dp/X|class=service-logo skin-invert|Amazon]] CHECK'],
    [['actfamily'], { pid: '48' }, ' CHECK'],
    [['amazon', 'Limited'], { 'B00X?tag': 'foo' }, '[[File:amazon logo.png|160x32px|link=http://www.amazon.co.jp/dp/B00X?tag=foo|class=service-logo skin-invert|Amazon (Limited)]]'],
    // closed sites: no link, the old address on hover
    [['three', '1', 'CD'], {}, '[[File:three logo.png|160x32px|link=|class=service-logo|THREE! (CD), closed. Old link: http&#58;//www.lagoa.jp/shopdetail/1]]'],
    [['three', '1'], { style: 'icon' }, '[[File:three.png|12px|link=|THREE!, closed. Old link: http&#58;//www.lagoa.jp/shopdetail/1]]&nbsp;'],
    [['tm', '1', 'a "b"'], {}, '[[File:tm.png|16px|link=|TmBox (a "b"), closed. Old link: http&#58;//tmbox.net/pl/1]] '
      + '<abbr title="TmBox (a &quot;b&quot;), closed. Old link: http&#58;//tmbox.net/pl/1">TmBox</abbr> <small>(a "b")</small> '],
    [['other shop', 'http://Bunkyodojoy.com/x', 'Shop'], { style: 'icon' }, '[[File:World.png|12px|link=|Shop, closed. Old link: http&#58;//Bunkyodojoy.com/x]]&nbsp;'],
    [['three', 'https://web.archive.org/web/2015/http://www.lagoa.jp/1'], {}, '[[File:three logo.png|160x32px|link=https://web.archive.org/web/2015/http://www.lagoa.jp/1|class=service-logo|THREE!]]'],
    // a white logo
    [['stapola', 'X'], {}, '[[File:stapola logo.png|160x32px|link=https://shop.starpola.com/products/X|class=service-logo logo-white|Starlight PolaRis Official Store]]'],
    [['7net', 'X'], {}, '[[File:7net logo.png|160x32px|link=https://7net.omni7.jp/detail/X|class=service-logo logo-bright|7 net shopping]]'],
    [['animate', '1'], {}, '[[File:animate logo.png|160x32px|link=http://www.animate-onlineshop.jp/pd/1/|class=service-logo logo-bright service-japan|Animate]]'],
    [['googleplaymusic', 'B1'], {}, '[[File:googleplaymusic logo.svg|160x32px|link=|class=service-logo logo-bright|Google Play Music, closed. Old link: https&#58;//play.google.com/store/music/album?id&#61;B1]]'],
    // only the music part of Google Play is gone
    [['00', 'https://play.google.com/store/apps/details?id=a', 'App'], {}, '[[File:World.png|16px|link=https://play.google.com/store/apps/details?id=a|App]] [https://play.google.com/store/apps/details?id=a App] '],
    [['Loudr', 'http://www.loudr.fm/release/r/6yf5q'], {}, '[[File:loudr logo.png|160x32px|link=|class=service-logo|Loudr, closed. Old link: http&#58;//www.loudr.fm/release/r/6yf5q]]'],
    // characters that end a link
    [['00', 'http://a.jp/x[1]"', 'A'], {}, '[[File:World.png|16px|link=http://a.jp/x%5B1%5D%22|A]] [http://a.jp/x%5B1%5D%22 A] '],
    [['00', 'http://a.jp/x', 'Shop [JP]'], {}, '[[File:World.png|16px|link=http://a.jp/x|Shop &#91;JP&#93;]] [http://a.jp/x Shop &#91;JP&#93;] '],
    [['spotify', 'X Y'], {}, '[[File:spotify logo.png|160x32px|link=https://open.spotify.com/intl-ja/album/X%20Y|class=service-logo|Spotify]]'],
    // addresses as people paste them
    [['grep', 'http://a.jp/x Grep'], {}, '[[File:World.png|16px|link=http://a.jp/x|grep]] [http://a.jp/x grep] '],
    [['comiczin', '[http://a.jp/?id=1]'], {}, '[[File:World.png|16px|link=http://a.jp/?id=1|comiczin]] [http://a.jp/?id=1 comiczin] '],
    [['comiczin'], { '[http://a.jp/?id': '1' }, '[[File:World.png|16px|link=http://a.jp/?id=1|comiczin]] [http://a.jp/?id=1 comiczin] '],
    [['Amazon', 'www.amazon.com/dp/1'], {}, '[[File:amazon logo.png|160x32px|link=https://www.amazon.com/dp/1|class=service-logo skin-invert|Amazon]]'],
    // everything in the first parameter
    [['https://buzzg.booth.pm/items/1'], {}, '[[File:World.png|16px|link=https://buzzg.booth.pm/items/1|buzzg.booth.pm]] [https://buzzg.booth.pm/items/1 buzzg.booth.pm] '],
    [['[http://a.jp Shinseido]'], {}, '[http://a.jp Shinseido] '],
    [[], { '[http://a.jp/?KEY': 'A-1 Neowing]' }, '[http://a.jp/?KEY=A-1 Neowing] '],
    // nothing to show
    [['itunes', ''], {}, ''], [['google', ''], {}, ''], [['other', ''], {}, ''], [['booth', ''], {}, ''], [[''], {}, ''], [[], { style: 'icon' }, ''],
  ])('%j %j', (args, named, expected) => expect(draw(args, named)).toBe(expected));

  describe('_logosToIcons', () => {
    const icons = (text: string) => m.eval(`M._logosToIcons(${JSON.stringify(text)})`);
    it.each([
      ['spotify-track', 'abc'], ['amazon', 'B01', 'Limited (A)'], ['booth', '4086496', 'store'], ['toranoana2', '1'],
    ])('%s gives the same as style=icon', (...args) => expect(icons(draw(args))).toBe(draw(args, { style: 'icon' })));
    it('works for every site that has a logo', () => sites.filter((s) => s.logo !== false).forEach(({ key }) => {
      const args = [key, '1', 'x'];
      expect(icons(draw(args))).toBe(draw(args, { style: 'icon' }));
    }));
    it('leaves other text, pictures and links alone', () => {
      const text = `Single [[File:Other.png|120px|link=x|y]] ${draw(['nn', 'sm9'], { style: 'text' })}`;
      expect(icons(text)).toBe(text);
    });
    it('keeps the text around several links', () => {
      const [a, b] = [['spotify-track', 'a'], ['booth', '2', 'store']];
      expect(icons(`Single ${draw(a)}, ${draw(b)}!`)).toBe(`Single ${draw(a, { style: 'icon' })}, ${draw(b, { style: 'icon' })}!`);
    });
  });
  it('puts the page in a category when something is wrong', () => {
    const link = (args: string) => m.eval(`M.link({ getParent = function() return { args = ${args} } end })`);
    expect(link("{ 'comiczin', '123' }")).toContain('[[Category:Service links to check]]');
    expect(link("{ 'spotify', '123' }")).not.toContain('Category');
    expect(link("{ 'itunes', '' }")).toBe('');
  });
  it('draws a table of one kind', () => {
    const table = m.eval("M.sites({ args = { 'video' } })");
    expect(table).toContain('<code>nn</code>');
    expect(table).toContain('<code>yt</code>, <code>youtube</code>');
    expect(table).not.toContain('<code>amazon</code>');
  });
});
