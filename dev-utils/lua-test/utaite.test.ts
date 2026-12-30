import { loadLuaModule, toLua } from './lua-harness.ts';

const m = loadLuaModule('wiki/modules/Utaite.lua', 'M', { modules: {
  'Module:SNS/sites': 'wiki/modules/SNS/sites.lua',
  'Module:Utaite/fields': 'wiki/modules/Utaite/fields.lua',
  'Module:SNS': 'wiki/modules/SNS.lua',
  'Module:TextCleaner': 'wiki/modules/TextCleaner.lua',
} });
type Args = Record<string, string>;
const SNS = (args: Args) => `require('Module:SNS')._collect(${toLua(args)}, require('Module:SNS/sites'))`;
const TODAY = '{ year = 2026, month = 12, day = 31 }';
const marker = '\x7f\'"`UNIQ--ref-00000002-QINU`"\'\x7f';

describe('Module:Utaite caption', () => {
  const caption = (args: Args) => m.eval(`M._caption(${toLua(args)}, 'Ado')`);
  it.each<[Args, string]>([
    [{ image: 'a.png' }, 'Ado'],
    [{ imagesong: '[[A]]', songfeat: '[[B]]', gender: 'Male' }, 'Ado&nbsp;as seen in his [[B]] cover of [[A]]'],
    [{ imagesong: 'A', gender: 'Androgynous' }, 'Ado&nbsp;as seen in their cover of A'],
    [{ imagesong: 'A', gender: `Female${marker}` }, 'Ado&nbsp;as seen in her cover of A'],
    [{ imagedescr: 'at home', imagesong: 'x', officialillustrator: 'C' }, 'Ado&nbsp;at home, illust. by C'],
    [{ pagename: 'P', imagegroup: 'G', otherillustrator: 'D' }, 'P&nbsp;as seen in G'],
    [{ otherillustrator: 'D' }, 'Ado&nbsp;as depicted by D'],
  ])('%j', (args, out) => expect(caption(args)).toBe(out));
});

describe('Module:Utaite birthday', () => {
  const birth = (args: Args) => m.eval(`M._birth(${toLua(args)}, ${TODAY}, 'CITE')`);
  it.each<[Args, string]>([
    [{ birthmonth: '04', birthday: '5', birthyear: '2000', birthref: 'R' }, 'April&nbsp;5, 2000&nbsp;(age 26)R'],
    [{ birthmonth: '12', birthday: '31', birthyear: '2000', birthref: 'R' }, 'December&nbsp;31, 2000&nbsp;(age 26)R'],
    [{ birthmonth: '12', birthday: '31' }, 'December&nbsp;31CITE'],
    [{ birthmonth: '5', birthref: 'R' }, 'MayR'],
    [{ birthmonth: '5', birthyear: '1990', birthref: 'R' }, 'May, 1990R'],
    [{ birthyear: '2000' }, ''],
    [{}, ''],
    [{ birthmonth: '5', birthday: '9', birthyear: '1980', birthref: 'R', status: '<span>Deceased</span>', deathyear: '2015' }, 'May&nbsp;9, 1980&nbsp;(aged 34 or 35)R'],
    [{ birthmonth: '5', birthday: '9', birthyear: '1980', birthref: 'R', status: '<span>Deceased</span>', deathyear: '2015', deathmonth: '04' }, 'May&nbsp;9, 1980&nbsp;(aged 34)R'],
    [{ birthmonth: '5', birthday: '9', birthyear: '1980', birthref: 'R', status: '<span>Deceased</span>', deathyear: '2015', deathmonth: '06' }, 'May&nbsp;9, 1980&nbsp;(aged 35)R'],
    [{ birthmonth: '5', birthday: '9', birthyear: '1980', birthref: 'R', status: '<span>Deceased</span>', deathyear: '2015', deathmonth: '5' }, 'May&nbsp;9, 1980&nbsp;(aged 34 or 35)R'],
    [{ birthmonth: '5', birthday: '9', birthyear: '1980', birthref: 'R', status: '<span>Deceased</span>', deathyear: '2015', deathmonth: '5', deathday: '8' }, 'May&nbsp;9, 1980&nbsp;(aged 34)R'],
    [{ birthmonth: '5', birthday: '9', birthyear: '1980', birthref: 'R', status: '<span>Deceased</span>', deathyear: '2015', deathmonth: '05', deathday: '09' }, 'May&nbsp;9, 1980&nbsp;(aged 35)R'],
    [{ birthmonth: '1', birthday: '2', birthyear: '199X', birthref: 'R' }, 'January&nbsp;2, 199XR'],
  ])('%j', (args, out) => expect(birth(args)).toBe(out));
});

describe('Module:Utaite categories', () => {
  const categories = (args: Args, sns: Args = {}, repeated: string[] = []) =>
    m.json(`M._categories(${toLua(args)}, ${TODAY}, ${SNS(sns)}, ${toLua(repeated)})`) as string[];
  it('a utaite whose birthday is today', () => {
    const c = categories({ gender: 'Male', birthmonth: '12', birthday: '31', birthref: 'R', status: 'Inactive' }, { nnd: '1' });
    expect([...c].sort()).toEqual(['Birthday/12/31', 'Has NND', 'Inactive Singers', 'Male Utaite', 'Page with Utaite Template',
      "Today's Birthdays", 'Utaite']);
  });
  it('pads the birthday, and wants a source for it', () => {
    expect(categories({ birthmonth: '4', birthday: '5', birthref: 'R' })).toContain('Birthday/04/05');
    expect(categories({ birthmonth: '4', birthday: '5' })).toContain('Utaite with Missing Birth Reference');
    expect(categories({ birthmonth: '4', birthday: '5' })).not.toContain('Birthday/04/05');
  });
  it('gender with a reference', () => expect(categories({ gender: `Male${marker}` })).toContain('Male Utaite'));
  it('only the three known genders', () => expect(categories({ gender: 'Undisclosed' })).not.toContain('Undisclosed Utaite'));
  it('the old check categories', () => expect(categories({ age: '5', imagedescr: 'a', songfeat: 'b' })).toEqual(
    expect.arrayContaining(['Has Age Parameter', 'Page with imagedescr parameter', 'Page with songfeat parameter'])));
  it('the new check categories', () => {
    expect(categories({}, { x: 'foo bar', x002: 'a' }, ['x'])).toEqual(expect.arrayContaining(
      ['Utaite with accounts to check', 'Utaite with unknown fields', 'Utaite with a field filled in twice']));
    expect(categories({}, { x: 'a', image: 'b', site: 'nnd', cat: 'Utaite', YTsample: 'a' }).join())
      .not.toMatch(/to check|unknown fields|filled in twice/);
  });
});

describe('Module:Utaite known fields', () => {
  it('stray text, except the harmless thumb', () => {
    expect(m.eval("M._known('1', ' thumb')")).toBe('true');
    expect(m.eval("M._known('1', 'nicommu3info')")).toBe('false');
  });
  it('suggests the right name', () => {
    const say = (n: string) => m.eval(`require('Module:SNS').unknownMessage(${toLua(n)}, require('Module:SNS')._index(require('Module:SNS/sites')), M._known)`);
    expect(say('officialil\nlustrator')).toContain('"officialillustrator"');
    expect(say('Image')).toContain('Write it as "image"');
  });
  it.each(['image', 'uaca', 'sign-invert', 'site', 'cat', 'YTsample', 'ytsampleproducer', 'officialpinyinname', 'deathyear', 'partner'])(
    'knows %s', (name) => expect(m.eval(`M._known(${toLua(name)})`)).toBe('true'));
  it.each(['Image', 'origin', '1', 'nnndsample'])('not %s', (name) => expect(m.eval(`M._known(${toLua(name)})`)).toBe('false'));
});

describe('Module:Utaite data', () => {
  const rows = (args: Args, sns: Args = {}) => m.json(`M._rows(${toLua(args)}, ${SNS(sns)}.accounts, 'Ado')`) as { utaite: object; accounts: object[] };
  it('one row for the utaite, one per account', () => {
    expect(rows({ gender: `Male${marker}`, image: 'a.png' }, { X: 'Foo', xi: '[[main]]', x2: 'b', x2d: '1' })).toEqual({
      utaite: { name: 'Ado', image: 'a.png', category: 'Male Utaite', has_profile: true },
      accounts: [
        { name: 'Ado', profile: 'utaite', site: 'twitter', account: 'Foo', account_key: 'foo', url: 'https://x.com/Foo', info: 'main', deleted: false, position: 1 },
        { name: 'Ado', profile: 'utaite', site: 'twitter', account: 'b', account_key: 'b', deleted: true, position: 2 },
      ] });
  });
  it('saves the birthday as numbers', () => {
    expect(rows({ birthyear: '1990', birthmonth: '04', birthday: '5' }).utaite).toMatchObject({ birthyear: 1990, birthmonth: 4, birthday: 5 });
    const odd = rows({ birthyear: '199X', birthmonth: '13', birthday: '0' }).utaite;
    expect(Object.keys(odd).filter((k) => k.startsWith('birth'))).toEqual([]);
  });
  it('youtaite rows', () => expect(m.json(`M._row({ gender = 'Non-binary<ref>a</ref>', image = 'b.png', birthmonth = '7' }, 'Rachie', 'Youtaite')`)).toEqual(
    { name: 'Rachie', image: 'b.png', category: 'Non-binary Youtaite', has_profile: true, birthmonth: 7 }));
  it('the birthday card', () => {
    const card = (row: object) => m.json(`M._birthdayCard('Ado', ${toLua(row)})`);
    expect(card({ image: 'a.png', birthyear: 1990, birthmonth: 4, birthday: 5 })).toEqual(
      { name: 'Ado', image: 'a.png', birthyear: '1990', birthmonth: '04', birthday: '05' });
    expect(card({ birthmonth: 12, birthday: 31 })).toEqual(
      { name: 'Ado', image: 'Unknown', birthyear: 'Unknown', birthmonth: '12', birthday: '31' });
    expect(m.json(`M._birthdayCard('Ado', nil)`)).toEqual(
      { name: 'Ado', image: 'Unknown', birthyear: 'Unknown', birthmonth: 'Unknown', birthday: 'Unknown' });
  });
  it('othersns icons made by hand are not saved', () => expect(rows({}, { othersns: '[[File:A.png]]' }).accounts).toEqual([]));

  const schema = (args: Args, sns: Args) => m.eval(`M._schema(${toLua(args)}, ${SNS(sns)}.accounts, 'Ado')`);
  it('tells Google about the accounts that are still there', () => {
    const html = schema({ officialjapname: 'ア<br>イ', affiliation: '[[G|Group]]' }, { x: 'a', x2: 'b', x2d: '1', ig: 'c', nicommu1: 'co1' });
    expect(html).toContain('id="utaite-schema-data"');
    expect(html).toContain('data-sameas="https://x.com/a https://www.instagram.com/c"');
    expect(html).toContain('data-altname="ア"');
    expect(html).toContain('data-memberof="Group"');
    expect(html).toContain('data-twitter="a"');
  });
  it('the name without codes', () => expect(m.eval(`M._schema({}, {}, 'Koma&#39;n')`)).toContain(`data-name="Koma'n"`));
  it('quotes can not break out of an attribute', () => expect(schema({ affiliation: 'a" onclick="b' }, {})).toContain('data-memberof="a&quot; onclick=&quot;b"'));

  const seo = (args: Args) => m.json(`M._seo(${toLua(args)}, 'Ado')`) as Record<string, string>;
  it('SEO', () => {
    const s = seo({ officialjapname: 'ア', gender: 'Female', country: 'Japan<ref>x</ref>', years: '2008<br>2010-present', affiliation: '[[G]]', image: 'a.png' });
    expect(s.title).toBe('ア (Ado) — Utaite Wiki');
    expect(s.description).toBe('Ado (ア) is a female utaite from Japan, active 2008, 2010-present. Affiliated with G.&nbsp;See profile, covers and discography on Utaite Wiki.');
    expect(s.keywords).toBe('utaite, Ado, ア, utattemita, Japanese cover singer');
    expect(s.image).toBe('a.png');
    expect(seo({}).title).toBe('Ado (Ado) — Utaite Wiki');
    expect(seo({}).description).toBe('Ado is an utaite. See profile, covers and discography on Utaite Wiki.');
  });
});

describe('Module:Utaite TemplateData', () => {
  interface Param { label: string; description: string; aliases?: string[] }
  const data = m.json('M._templateData()') as { params: Record<string, Param>; paramOrder: string[] };
  it('has each site once, under its shortest name', () => {
    expect(data.params.x).toMatchObject({ label: 'Twitter', aliases: ['Twitter'] });
    expect(data.params.Twitter).toBeUndefined();
    expect(data.params.yth.aliases).toEqual(['YThandle']);
    expect(data.params.Twitch.aliases).toBeUndefined();
    expect(data.paramOrder.filter((n) => /\d/.test(n))).toEqual([]);
  });
  it('explains numbers, notes and deleted marks', () => expect(data.params.x.description).toBe(
    'The part after x.com/ in the address, or the whole address. For more accounts, add a number right after the name, like x2. '
    + 'Add i for a note (xi, x2i), and d if it is deleted (xd, x2d).'));
  it('knows addresses with the name in front, and closed sites', () => {
    expect(data.params.Booth.description).toMatch(/^The part before \.booth\.pm in the address/);
    expect(data.params.Tmbox.description).toMatch(/closed/);
  });
  it('has the other fields, but not the ones that do nothing', () => {
    expect(data.params.image.label).toBe('Image');
    expect(data.params.cat).toBeUndefined();
    expect(new Set(data.paramOrder).size).toBe(data.paramOrder.length);
    expect(data.paramOrder.length).toBe(Object.keys(data.params).length);
  });
});
