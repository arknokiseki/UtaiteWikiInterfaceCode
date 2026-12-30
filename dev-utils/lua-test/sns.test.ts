import { loadLuaModule, toLua } from './lua-harness.ts';

const SITES = 'wiki/modules/SNS/sites.lua';

interface Site { key: string; name: string; group: string; fields: string[]; noteFields?: string[]; template?: string }

describe('Module:SNS/sites', () => {
  const { sites, groups } = loadLuaModule(SITES).json('M') as { sites: Site[]; groups: { key: string }[] };

  it('has the approved order', () => expect(sites.map((s) => s.key)).toEqual([
    'youtube-channel', 'youtube-user', 'youtube-handle', 'niconico', 'bilibili',
    'twitter', 'instagram', 'tiktok', 'line', 'line-page', 'line-qr', 'threads', 'weibo', 'bluesky', 'ameba', 'pixiv',
    'twitcast', 'twitch', 'chzzk', 'spotify', 'soundcloud', 'nana', 'applemusic', 'tunecore', 'piapro',
    'booth', 'marshmallow', 'fanbox', 'litlink', 'other', 'voiceblog', 'tmbox',
    'mylist', 'nicommu', 'niconico-channel']));
  it('no field name can be read in two ways', () => {
    const read = sites.flatMap((s) => [
      ...s.fields.flatMap((f) => ['', 'i', 'd', 'info', 'deleted'].map((e) => f.toLowerCase() + e)),
      ...(s.noteFields ?? []).map((f) => f.toLowerCase() + 'info')]);
    expect(new Set(read).size).toBe(read.length);
  });
  it('no name ends in a digit', () => sites.flatMap((s) => s.fields).forEach((f) => expect(f).not.toMatch(/\d$/)));
  it('every site has a group and a template', () => sites.forEach((s) => {
    expect(groups.map((g) => g.key)).toContain(s.group);
    if (s.key !== 'other') expect(s.template).toBeTruthy();
  }));
  it.each([
    ['ytc', 'YTchannel'], ['ytu', 'YTusername'], ['yth', 'YThandle'], ['nnd', 'NNDuserpage'], ['bili', 'BBuserspace'],
    ['x', 'Twitter'], ['ig', 'Instagram'], ['tt', 'Tiktok'], ['lineqr', 'Lineqrpage'], ['bsky', 'Bluesky'],
    ['pxv', 'pixiv'], ['Twitcasting', 'Twitcast'], ['sc', 'Soundcloud'], ['nndch', 'NNDchannel'],
  ])('%s is short for %s', (short, old) => expect(sites.find((s) => s.fields[0] === old)?.fields).toContain(short));
});

const SNS = 'wiki/modules/SNS.lua';

interface Account {
  site: string; name: string; group: string; field: string; id: string; key: string; note?: string;
  deleted: boolean; closed: boolean; url?: string; hover?: string;
}
interface Collected { accounts: Account[]; warnings: string[]; unknown: boolean; check: boolean; rest: string[] }

/** The module with the site list as SITES and its index as INDEX. */
function load() {
  const m = loadLuaModule(SNS, 'M', { modules: { 'Module:SNS/sites': SITES } });
  m.eval("(function() SITES = require('Module:SNS/sites'); INDEX = M._index(SITES) return '' end)()");
  return m;
}

describe('Module:SNS _parseField', () => {
  const m = load();
  const parse = (name: string) => m.json(`M._parseField(${toLua(name)}, INDEX)`);

  it.each([
    ['x', 'twitter', '', 'account'], ['X2', 'twitter', '2', 'account'], ['x0', 'twitter', '0', 'account'],
    ['xi', 'twitter', '', 'info'], ['x1i', 'twitter', '1', 'info'], ['x2d', 'twitter', '2', 'deleted'],
    ['Twitter6767info', 'twitter', '6767', 'info'], ['yth2i', 'youtube-handle', '2', 'info'],
    ['YTHinfo', 'youtube-handle', '', 'info'], ['YThandle2info', 'youtube-handle', '2', 'info'],
    ['YTinfo', 'youtube-user', '', 'info'], ['YT2info', 'youtube-user', '2', 'info'],
    ['YTchannel2deleted', 'youtube-channel', '2', 'deleted'], ['LineQRpage', 'line-qr', '', 'account'],
    ['Twitcasting', 'twitcast', '', 'account'], ['mylist1info', 'mylist', '1', 'info'],
    ['NNDchannel', 'niconico-channel', '', 'account'], ['othersns5', 'other', '5', 'account'],
    ['bili', 'bilibili', '', 'account'], ['bilii', 'bilibili', '', 'info'],
  ])('%s', (name, site, number, part) => expect(parse(name)).toMatchObject({ site, number, part }));

  it.each(['x002', 'x01i', 'Twitter 3', 'YTHinfo2', 'YThandledeleted2', 'NNDuserpag e', 'yt', 'yt2', 'yti', 'tc', 'image', '1', '', 'info'])(
    'rejects "%s"', (name) => expect(parse(name)).toBeNull());

  it('sorts long numbers', () => expect(m.json(
    "(function() local t = { '99999999999999999999', '10', '', '99999999999999999998', '2', '0' }; table.sort(t, M._numberLess); return t end)()",
  )).toEqual(['', '0', '2', '10', '99999999999999999998', '99999999999999999999']));
});

describe('Module:SNS _clean', () => {
  const m = load();
  const clean = (site: string, raw: string) => m.json(`M._clean(${toLua(site)}, ${toLua(raw)}, INDEX)`);

  it.each([
    ['twitter', ' @xouzli ', 'twitter', 'xouzli'],
    ['twitter', 'https://twitter.com/foo_1?s=20', 'twitter', 'foo_1'],
    ['twitter', 'http://www.x.com/foo_1/', 'twitter', 'foo_1'],
    ['twitter', 'x.com/foo_1', 'twitter', 'foo_1'],
    ['twitcast', 'boost_solt/', 'twitcast', 'boost_solt'],
    ['marshmallow', 'https://marshmallow-qa.com/robo_frostor', 'marshmallow', 'robo_frostor'],
    ['line-qr', '@soraru', 'line-qr', '@soraru'], ['line-qr', '%40xin3297h', 'line-qr', '%40xin3297h'],
    ['line-page', 'https://lin.ee/abC', 'line', 'abC'], ['line', '@oikasano', 'line-qr', '@oikasano'],
    ['youtube-channel', '@koolizm_', 'youtube-handle', 'koolizm_'],
    ['youtube-user', '@UTOCHAMA', 'youtube-handle', 'UTOCHAMA'],
    ['youtube-handle', 'https://m.youtube.com/channel/UCODkGvSCCPw19ibnqP1qn4w', 'youtube-channel', 'UCODkGvSCCPw19ibnqP1qn4w'],
    ['youtube-channel', 'https://www.youtube.com/@name?si=abc', 'youtube-handle', 'name'],
    ['youtube-handle', 'ゼブラ', 'youtube-handle', 'ゼブラ'],
    ['niconico', '15383688/video', 'niconico', '15383688'],
    ['mylist', 'https://www.nicovideo.jp/user/1/mylist/22', 'mylist', '22'],
    ['applemusic', 'https://itunes.apple.com/jp/artist/jyakusansei/1606646915', 'applemusic', '1606646915'],
    ['applemusic', 'https://itunes.apple.com/jp/artist/a/id603480600?l=en', 'applemusic', '603480600'],
    ['pixiv', 'http://www.pixiv.net/member.php?id=123', 'pixiv', '123'],
    ['ameba', 'http://ameblo.jp/dasog/', 'ameba', 'dasog'], ['litlink', 'https://lit.link/en/ssry', 'litlink', 'ssry'],
    ['booth', 'https://foo-1.booth.pm/', 'booth', 'foo-1'], ['fanbox', 'https://www.fanbox.cc/@foo', 'fanbox', 'foo'],
    ['other', 'https://lit.link/chomaiyo', 'litlink', 'chomaiyo'], ['other', 'https://foo.fanbox.cc', 'fanbox', 'foo'],
  ])('%s: %s', (site, raw, toSite, id) => expect(clean(site, raw)).toEqual({ site: toSite, id }));

  it('takes the note from a channel ID with text after it', () =>
    expect(clean('youtube-channel', 'UCP4QyPybi43ui0C99SxpR_w izu channel')).toEqual(
      { site: 'youtube-channel', id: 'UCP4QyPybi43ui0C99SxpR_w', note: 'izu channel' }));
  it('leaves out an address of another site', () =>
    expect(clean('instagram', 'https://x.com/foo')).toEqual({ site: 'instagram', problem: 'othersite' }));
  it('keeps a strange ID', () =>
    expect(clean('twitter', 'foo bar')).toEqual({ site: 'twitter', id: 'foo bar', problem: 'strange' }));
  it('keeps hand-made othersns as it is', () => {
    const raw = '[[File:Litlink.png|link=https://lit.link/a]]';
    expect(clean('other', raw)).toEqual({ site: 'other', id: raw });
  });
  it('gives an unknown othersns address a link', () => expect(clean('other', 'https://glumusic.net/a')).toEqual(
    { site: 'other', id: 'https://glumusic.net/a', url: 'https://glumusic.net/a' }));
  it('an address of the site without an account', () =>
    expect(clean('youtube-handle', 'https://www.youtube.com/c/Example')).toEqual({ site: 'youtube-handle', problem: 'noaccount' }));
  it('a post or a work is not an account', () => {
    expect(clean('other', 'https://x.com/search?q=utaite')).toMatchObject({ site: 'other' });
    expect(clean('other', 'https://x.com/foo/status/1')).toMatchObject({ site: 'other' });
    expect(clean('other', 'https://piapro.jp/t/abcd')).toMatchObject({ site: 'other' });
  });
  it('drops references and comments from an account', () => {
    expect(clean('twitter', 'foo<!-- old: bar -->')).toEqual({ site: 'twitter', id: 'foo' });
    expect(clean('twitter', 'foo\x7f\'"`UNIQ--ref-00000002-QINU`"\'\x7f')).toEqual({ site: 'twitter', id: 'foo' });
  });
  it('drops wide and invisible spaces', () => {
    expect(clean('mylist', '34746813\u3000')).toEqual({ site: 'mylist', id: '34746813' });
    expect(clean('twitter', '\u200bfoo\u200e')).toEqual({ site: 'twitter', id: 'foo' });
  });
  it.each(['', '  ', '<!-- x -->', '@', '/'])('"%s" is nothing', (raw) => expect(clean('twitter', raw)).toBeNull());
});

describe('Module:SNS small helpers', () => {
  const m = load();
  it.each([
    ['with [[ZERO]]', 'with ZERO'], ['[[a|b]] c', 'b c'], ['with [http://hx3.example Hx3 Project]', 'with Hx3 Project'],
    ['main<ref name="a">x</ref>', 'main'], ['main<ref name="a"/> b', 'main b'], ["main\x7f'\"`UNIQ--ref-00000002-QINU`\"'\x7f", 'main'],
    ['a<!-- b --> c', 'a c'], ['朱色[syuiro]', '朱色[syuiro]'], ["''sub''<br>x", 'sub x'],
  ])('plain: %s', (raw, out) => expect(m.eval(`M._plain(${toLua(raw)})`)).toBe(out));
  it.each([
    ['true', true, false], ['Yes', true, false], ['1', true, false], ['false', false, false], ['no', false, false],
    ['0', false, false], ['', false, false], ['2019', false, true],
  ])('deleted: "%s"', (raw, yes, unclear) =>
    expect(m.json(`{ M._isDeleted(${toLua(raw)}) }`)).toEqual([yes, unclear]));
});

const M4 = load();
const collect = (args: Record<string, string>) => M4.json(`M._collect(${toLua(args)}, SITES)`) as Collected;
const ids = (args: Record<string, string>) => collect(args).accounts.map((a) => a.id);
const fields = (args: Record<string, string>) => collect(args).accounts.map((a) => a.field);

describe('Module:SNS _collect', () => {
  it('sorts by site, then number', () => expect(fields({ x10: 'd', ig: 'z', x2: 'c', x: 'a', x0: 'b', yth: 'y' }))
    .toEqual(['YThandle', 'Twitter', 'Twitter0', 'Twitter2', 'Twitter10', 'Instagram']));
  it('x and x1 are two accounts with their own notes', () =>
    expect(collect({ x: 'a', xi: 'main', x1: 'b', x1i: 'staff' }).accounts.map((a) => [a.id, a.note]))
      .toEqual([['a', 'main'], ['b', 'staff']]));
  it('Twitter and x both show, Twitter first, each with its note', () => {
    const r = collect({ x: 'b', xi: 'note b', Twitter: 'a', Twitterinfo: 'note a' });
    expect(r.accounts.map((a) => [a.field, a.id, a.note])).toEqual([['Twitter', 'a', 'note a'], ['x', 'b', 'note b']]);
    expect(r.warnings).toHaveLength(1);
  });
  it('old names of notes find their account', () => {
    expect(collect({ YThandle2: 'a', YTH2info: 'n', YThandle2deleted: 'true' }).accounts[0]).toMatchObject({ note: 'n', deleted: true });
    expect(collect({ YTusername: 'a', YTinfo: 'n' }).accounts[0].note).toBe('n');
  });
  it('the same account shows once, with the note that is there', () => {
    const r = collect({ Twitter: 'ehscse', Twitter2: 'EHSCSE', Twitter2info: 'sub' });
    expect(r.accounts).toHaveLength(1);
    expect(r.accounts[0]).toMatchObject({ field: 'Twitter', note: 'sub' });
    expect(r.check).toBe(true);
  });
  it('channel IDs keep their case', () =>
    expect(ids({ ytc: 'UCaaaaaaaaaaaaaaaaaaaaaa', ytc2: 'UCaaaaaaaaaaaaaaaaaaaaaA' })).toHaveLength(2));
  it('nothing filled in', () => expect(collect({ x: '', x2i: '' })).toEqual(
    { accounts: [], warnings: [], unknown: false, check: false, rest: [] }));
  it('a note without an account', () => expect(collect({ NNDuserpage: '1', NNDuserpage1info: 'a' })).toMatchObject({ unknown: true }));
  it('deleted has no link', () => {
    const [a] = collect({ x: 'a', xd: 'yes' }).accounts;
    expect(a.deleted).toBe(true);
    expect(a.url).toBeUndefined();
  });
  it('closed sites have no link', () => expect(collect({ nicommu1: 'co1' }).accounts[0].url).toBeUndefined());
  it('every account has its own field', () => {
    expect(fields({ x: 'b', Twitter: 'a' })).toEqual(['Twitter', 'x']);
    expect(fields({ ytc: '@a', yth: 'b' })).toEqual(['YTchannel', 'YThandle']);
    expect(collect({ ytc: '@a' }).accounts[0]).toMatchObject({ site: 'youtube-handle', url: 'https://www.youtube.com/@a' });
  });
  it('a plain othersns address sorts with its site', () =>
    expect(ids({ othersns: 'https://x.com/z', ig: 'b', x: 'a' })).toEqual(['a', 'z', 'b']));
  it('an address of another site is left out, with a warning', () =>
    expect(collect({ ig: 'https://x.com/z' })).toMatchObject({ accounts: [], check: true, warnings: [expect.stringContaining('ig')] }));
  it('an unclear deleted value counts as no', () =>
    expect(collect({ x: 'a', xd: '2019' })).toMatchObject({ check: true, accounts: [{ deleted: false }] }));
  it('hands back the other fields', () =>
    expect(collect({ x: 'a', image: 'b', x002: 'c', empty: '' }).rest.sort()).toEqual(['image', 'x002']));
  it.each<[Record<string, string>, string | undefined]>([
    [{ x: 'a' }, '@a'], [{ x: 'a', xi: 'main' }, '@a, main'], [{ nnd: '12', nndi: 'main' }, 'main'], [{ nnd: '12' }, '12'],
    [{ x: 'a', xd: '1', xi: 'old' }, 'old'], [{ x: 'a', xi: 'with [[Ado]]' }, '@a, with Ado'], [{ Twitch: 'a' }, 'a'],
    [{ nicommu1: 'co1' }, undefined], [{ nicommu1: 'co1', nicommu1info: 'n' }, 'n'],
  ])('hover %#', (args, hover) => expect(collect(args).accounts[0].hover).toBe(hover));
});

describe('Module:SNS warnings', () => {
  const unknown = (name: string) => M4.eval(`M.unknownMessage(${toLua(name)}, INDEX)`);
  it('says how to write it', () => {
    expect(unknown('x002')).toContain('x2');
    expect(unknown('Twitter 3')).toContain('Twitter3');
    expect(unknown('YTHinfo2')).toContain('YTH2info');
    expect(unknown('Twiter')).toContain('Twiter');
  });
  const repeated = (text: string) => M4.json(`M._repeated(${toLua(text)}, { 'Utaite' })`);
  it('finds a field written twice', () => expect(repeated(
    '{{Uptodate|x=1|x=2}}{{Utaite\n|x=a<!-- |ig=q -->\n|note={{T|x=5}} [[a|x=6]]\n| x = b\n|ig=\n|ig=c\n}}{{Other|x=7|x=8}}')).toEqual(['x']));
  it('ignores nowiki, and other templates with a similar name', () => {
    expect(repeated('{{Utaite|a=<nowiki>|a=1</nowiki>}}')).toEqual([]);
    expect(repeated('{{UtaiteGroup|x=1|x=2}}')).toEqual([]);
    expect(repeated('{{utaite|x=1|x=2}}')).toEqual(['x']);
  });
  it('no call, or a call that never ends', () => {
    expect(repeated('text')).toEqual([]);
    expect(repeated('{{Utaite|x=1|x=2')).toEqual([]);
  });
});

describe('Module:SNS box', () => {
  const box = (args: Record<string, string>, group: number) => M4.json(`(function()
    local values, markup = M.box(M._collect(${toLua(args)}, SITES).accounts, SITES.groups[${group}], function(a) return a.id end)
    return { values, markup } end)()`);
  it('one cell per account', () => expect(box({ x: 'a', x2: 'b', mylist1: '5' }, 1)).toEqual([
    { Twitter: '<center>a</center>', Twitter2: '<center>b</center>' },
    '<group collapse="open" row-items="7"><header>SNS</header><data source="Twitter"/><data source="Twitter2"/></group>']));
  it('the other headings', () => {
    expect((box({ mylist1: '5' }, 2) as string[])[1]).toContain('<header>NND Mylist</header><data source="mylist1"/>');
    expect((box({ nicommu1: 'co5' }, 3) as string[])[1]).toContain('collapse="closed"');
  });
  it('nothing without accounts', () => expect(box({}, 1)).toEqual([[], '']));
});

describe('Module:SNS icon', () => {
  const icon = (args: Record<string, string>) => M4.json(`(function()
    local got
    local frame = { expandTemplate = function(_, t) got = t return 'ICON' end }
    local text = M.icon(frame, M._collect(${toLua(args)}, SITES).accounts[1], INDEX)
    if not got then return { text = text } end
    local flat = {} for k, v in pairs(got.args) do flat['_' .. tostring(k)] = v end
    return { title = got.title, args = flat } end)()`);
  it.each<[Record<string, string>, string, Record<string, string>]>([
    [{ yth: 'a' }, 'YtC', { _1: '@a', _2: '@a' }],
    [{ yth: 'a', ythd: 'yes', ythi: 'old' }, 'YtC', { _1: '@a', _2: 'old', _4: 'true' }],
    [{ ytu: 'a' }, 'YtC', { _1: 'a', _2: 'a', _3: 'username' }],
    [{ x: 'a', xd: 'yes' }, 'Twitter', { _1: 'a', _deleted: 'yes' }],
    [{ x: 'a', xi: 'the "b" one' }, 'Twitter', { _1: 'a', _2: '@a, the &quot;b&quot; one' }],
    [{ tt: 'a' }, 'Tiktok', { _1: 'a', _2: '@a', _size: '16px' }],
    [{ nicommu1: 'co1' }, 'Nicovideo', { _1: 'co1', _3: 'community' }],
    [{ tmbox: 'abc', tmboxi: 'old' }, 'TmBox', { _1: 'abc, old', _2: 'old' }],
    [{ tmbox: 'a"b' }, 'TmBox', { _1: 'a&quot;b' }],
  ])('%j', (args, title, expected) => expect(icon(args)).toEqual({ title, args: expected }));
  it('othersns: by hand, or only an address', () => {
    expect(icon({ othersns: '[[File:A.png]]' })).toEqual({ text: '[[File:A.png]]' });
    expect(icon({ othersns: 'https://glumusic.net/a' })).toEqual({ text: expect.stringContaining('[https://glumusic.net/a <i class="fa-solid fa-globe"></i>]') });
    const gone = (icon({ othersns: 'https://glumusic.net/a', othersnsd: 'yes' }) as { text: string }).text;
    expect(gone).toContain('title="Deleted: https://glumusic.net/a"');
    expect(gone).not.toContain('[https');
  });
});

describe('Module:SNS users', () => {
  it('one line per utaite', () => {
    const rows = [
      { page_name: 'eve', name: 'Eve', account: 'b', url: 'https://x.com/b', position: 2, info: 'sub' },
      { page_name: 'Ado', name: 'Ado', account: 'z', position: 1, deleted: true },
      { page_name: 'eve', name: 'Eve', account: 'a', url: 'https://x.com/a', position: 1 }];
    expect(M4.eval(`M._usersTable(${toLua(rows)}, 'Twitter')`)).toBe(['2 on Twitter, with 3 accounts.', '{| class="wikitable sortable"',
      '! Name !! Accounts', '|-', '| [[Ado|Ado]] || <s>z</s>', '|-',
      '| [[eve|Eve]] || [https://x.com/a a]<br>[https://x.com/b b] (sub)', '|}'].join('\n'));
  });
  it('totals, most used first', () => {
    const rows = [{ site: 'line', page_name: 'A' }, { site: 'twitter', page_name: 'A' }, { site: 'twitter', page_name: 'A' }, { site: 'twitter', page_name: 'B' }];
    expect(M4.eval(`M._totalsTable(${toLua(rows)}, SITES)`)).toContain('| Twitter || 2 || 3\n|-\n| LINE || 1 || 1');
  });
});

describe('Module:SNS _pick: icons outside the infobox', () => {
  const row = (site: string, account: string, position: number, more = {}) => ({ site, account, position, deleted: false, ...more });
  const ROWS = [
    row('twitter', 'b', 4), row('youtube-user', 'u', 2, { deleted: true }), row('youtube-handle', 'h', 3, { info: 'main' }),
    row('twitter', 'c', 5), row('booth', 's', 7), row('nicommu', 'co1', 9), row('mylist', '5', 8), row('line-qr', '@q', 6)];
  const pick = (options: object, rows: object[] = ROWS) =>
    (M4.json(`M._pick(${toLua(rows)}, INDEX, ${toLua(options)})`) as Account[]).map((a) => `${a.site}:${a.id}`);

  it('all open accounts, in the order of the infobox', () => expect(pick({})).toEqual(
    ['youtube-handle:h', 'twitter:b', 'twitter:c', 'line-qr:@q', 'booth:s']));
  it('only some sites; any YouTube name means all of YouTube', () => {
    expect(pick({ sites: ['x'] })).toEqual(['twitter:b', 'twitter:c']);
    expect(pick({ sites: ['yth', 'Booth'] })).toEqual(['youtube-handle:h', 'booth:s']);
    expect(pick({ sites: ['ytc'] })).toEqual(['youtube-handle:h']);
  });
  it('member cards: the first account of eight sites', () => {
    expect(pick({ card: true })).toEqual(['youtube-handle:h', 'twitter:b', 'line-qr:@q']);
    const many = ['youtube-channel', 'youtube-handle', 'niconico', 'bilibili', 'twitter', 'instagram', 'tiktok', 'line', 'line-page',
      'threads', 'twitcast', 'twitch', 'spotify', 'booth'].map((s, i) => row(s, `a${i}`, i));
    expect(pick({ card: true }, many)).toHaveLength(8);
  });
  it('has the address and the hover text of the infobox', () => {
    const [a] = M4.json(`M._pick(${toLua([row('youtube-handle', 'h', 1, { info: 'main' })])}, INDEX, {})`) as Account[];
    expect(a).toMatchObject({ hover: '@h, main', url: 'https://www.youtube.com/@h', deleted: false });
  });
});

describe('Module:SNS _query: what to search for', () => {
  const query = (text: string) => M4.json(`M._query(${toLua(text)}, INDEX)`);
  it.each<[string, object]>([
    ['NORISTRY2525', { key: 'noristry2525', id: 'NORISTRY2525' }], [' @Foo ', { key: 'foo', id: 'Foo' }],
    ['https://x.com/NORISTRY2525?s=20', { site: 'twitter', key: 'noristry2525', id: 'NORISTRY2525' }],
    ['youtube.com/@Name', { site: 'youtube-handle', key: 'name', id: 'Name' }],
    ['https://www.youtube.com/channel/UCAbc', { site: 'youtube-channel', key: 'UCAbc', id: 'UCAbc' }],
    ['https://foo.booth.pm/items/5', { site: 'booth', key: 'foo', id: 'foo' }],
    ['ennsings.bsky.social', { key: 'ennsings.bsky.social', id: 'ennsings.bsky.social' }],
    ['https://x.com/foo/status/1', { site: 'twitter', key: 'foo', id: 'foo' }],
  ])('%s', (text, expected) => expect(query(text)).toEqual(expected));
  it.each(['https://www.youtube.com/watch?v=abc', 'https://example.com/a', 'https://x.com/search?q=a'])(
    '%s is not an account', (text) => expect(query(text)).toEqual({ problem: 'noaccount' }));
  it.each(['', '  ', '@', '<!-- -->'])('"%s" is nothing', (text) => expect(query(text)).toBeNull());
});

describe('Module:SNS results', () => {
  const R = (page_name: string, site: string, account: string, more = {}) => ({ page_name, name: page_name, site, account, account_key: account.toLowerCase(), deleted: false, position: 1, ...more });
  const icon = "function(a) return '(' .. a.site .. ')' end";
  it('one line per utaite', () => {
    const html = M4.eval(`M._resultList(${toLua([R('Eve', 'twitter', 'Foo', { info: 'main' }), R('Eve', 'instagram', 'foo'), R('Ado', 'twitter', 'foo', { deleted: true })])}, INDEX, ${icon})`);
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain('[[Eve]]');
    expect(html).toContain('Twitter: Foo, main');
    expect(html).toContain('deleted');
  });
  it('accounts that two articles share', () => {
    const rows = [R('A', 'twitter', 'x'), R('B', 'twitter', 'X'), R('A', 'instagram', 'x'), R('C', 'twitter', 'y'), R('C', 'twitter', 'y')];
    expect(M4.json(`M._shared(${toLua(rows)}, INDEX)`)).toEqual([{ site: 'twitter', name: 'Twitter', id: 'x', url: 'https://x.com/x', pages: ['A', 'B'] }]);
  });
});

it('Module:SNS _exact: LAN and LaN are two people', () => expect(
  M4.json("M._exact({ { page_name = 'LaN', a = 1 }, { page_name = 'LAN', a = 2 } }, 'LAN')")).toEqual([{ page_name: 'LAN', a: 2 }]));
