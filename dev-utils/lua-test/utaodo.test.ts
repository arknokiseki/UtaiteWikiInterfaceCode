import { loadLuaModule, toLua } from './lua-harness.ts';

const m = loadLuaModule('wiki/modules/Utaodo Collection.lua');
const acc = `M._accounts({ {page_name='Glutamine',account_key='5390149'}, {page_name='A',account_key='7'}, {page_name='B',account_key='7'},
  {page_name='Tsukimi',account_key='1'}, {page_name='Tsukimi',account_key='2'}, {page_name='Tsukimi',account_key='2'} })`;
m.eval(`(function() _PAGES = { ['No such page'] = false, glutamine = { exists = true, prefixedText = 'Glutamine' }, Old = { isRedirect = true, redirectTarget = { exists = true, prefixedText = 'New' } } } return true end)()`);
const HOSTILE = ['[[File:x.png]]', '{{Delete}}', 'a|b', '<script>alert(1)</script>', '=x=', 'https://evil.example'];

describe('Module:Utaodo Collection rows', () => {
  const singer = (row: object) => m.eval(`(M._singer(${toLua(row)}, ${acc}))`);
  it('links by account, Japanese name below', () => expect(singer({ uploader: 'ぐるたみん', user: '5390149' }))
    .toBe('[[Glutamine]]<div class="udc-sub" lang="ja">ぐるたみん</div>'));
  it('a name alone never links', () => expect(singer({ uploader: 'Glutamine' })).toBe('Glutamine'));
  it('unknown account: plain, with the romanized name below if there is one', () => {
    expect(singer({ uploader: 'あられ', user: '99' })).toBe('あられ');
    expect(singer({ uploader: 'あられ', user: '99', uploader_romaji: 'Arare' })).toBe('あられ<div class="udc-sub">Arare</div>');
  });
  it('two articles, one account: no link', () => {
    expect(singer({ uploader: 'x', user: '7' })).toBe('x');
    expect(m.json(`{ select(2, M._article({user='7'}, ${acc})), select(2, M._article({user='99'}, ${acc})) or false }`)).toEqual([true, false]);
  });
  it('both accounts of one utaite', () => expect(singer({ uploader: 'つき', user: '2' })).toContain('[[Tsukimi]]'));
  it('a typed article wins', () => expect(singer({ uploader: 'x', user: '5390149', article: 'Sou' })).toContain('[[Sou]]'));
  it('a typed article under its real name, and never a red link', () => {
    expect(singer({ uploader: 'x', article: 'glutamine' })).toContain('[[Glutamine]]');
    expect(singer({ uploader: 'x', article: 'Old' })).toContain('[[New]]');
    expect(singer({ uploader: 'x', article: 'No such page' })).toBe('x');
    expect(singer({ uploader: 'x', article: 'No such page', user: '5390149' })).toContain('[[Glutamine]]');
  });
  it('the name only once', () => expect(m.eval(`(M._singer({uploader='Sou',article='Sou'}, {}))`)).toBe('[[Sou]]'));

  it.each(HOSTILE)('%j is only text', (text) => {
    const video = m.eval(`M._video(${toLua({ video: 'sm9', title: text, title_romaji: text })})`);
    expect(video.startsWith('[https://www.nicovideo.jp/watch/sm9 ')).toBe(true);
    for (const out of [video, singer({ uploader: text, uploader_romaji: text })]) {
      for (const c of ['[[', '{{', '|', '<script', '://evil']) expect(out).not.toContain(c);
      expect(out).not.toMatch(/=x=/);
    }
    const awards = m.eval(`M._awards({${toLua({ award: text, tier: text, uploader: 'A', title: 'T' })}}, {})`);
    expect(awards).not.toContain(text);
  });
  it('odd or missing videos are not linked', () => {
    expect(m.eval(`M._video({video='sm9]x',title='T'})`)).toBe('T');
    expect(m.eval(`M._video({video='',title='T'})`)).toBe('T');
    expect(m.eval(`M._video({title='T'})`)).toBe('T');
  });
  it('a romanized title below', () => expect(m.eval(`M._video({video='sm9',title='T',title_romaji='R'})`)).toBe('[https://www.nicovideo.jp/watch/sm9 T]<div class="udc-sub">R</div>'));

  it('a table', () => {
    const t = m.eval(`M._table({label='Top 100',rows={{rank=1,video='sm9',uploader='A',title='T'}}}, {})`);
    expect(t).toMatch(/^\{\| class="wikitable dataTable udc-table" data-order='\[\[0, "asc"\]\]'/);
    expect(t).toContain('! class="dt-type-numeric" | No.\n! Singer\n! Video');
    expect(t).not.toContain('nil');
  });
  it('awards without a video', () => {
    const t = m.eval(`M._awards({{award='NRC賞',tier='優秀賞',video='',uploader='A',title='T'}}, {})`);
    expect(t).toContain('NRC賞');
    expect(t).not.toMatch(/nil|nicovideo/);
  });
});

describe('Module:Utaodo Collection season', () => {
  it.each([
    ['2026-09-24', '2026-09-28', '24–28 September 2026'], ['2025-02-27', '2025-03-02', '27 February – 2 March 2025'],
    ['2025-12-30', '2026-01-02', '30 December 2025 – 2 January 2026'], ['2025-03-20', undefined, ''], [undefined, undefined, ''],
  ])('dates %j %j', (a, b, out) => expect(m.eval(`M._dates(${toLua(a)}, ${toLua(b)})`)).toBe(out));

  const site = (link: unknown, url: unknown = 'https://utaodo-collection.jp/2026-autumn/') => m.eval(`M._site(${toLua(link)}, ${toLua(url)})`);
  it('the link of the template wins over the one in the data', () => {
    expect(site('https://utaodo-collection.jp/')).toBe('[https://utaodo-collection.jp/ Official site]');
    for (const none of [undefined, '', '  ']) expect(site(none)).toBe('[https://utaodo-collection.jp/2026-autumn/ Official site]');
    expect(site(undefined, null)).toBe('');
  });
  it.each(['javascript:alert(1)', 'https://x.jp/ evil]', '[[File:x.png]]', 'utaodo-collection.jp'])('%j is not a link, the one in the data stays', (link) =>
    expect(site(link)).toBe('[https://utaodo-collection.jp/2026-autumn/ Official site]'));

  it('rows for Bucket', () => expect(m.json(`M._bucketRows(${toLua({ season: '2026-autumn',
    rankings: [{ id: 'top100', label: 'Top 100', rows: [{ rank: 2, video: 'sm1', uploader: 'あ', user: '5', title: 'T' }, { rank: 3, video: 'sm2', uploader: 'え', article: 'glutamine', title: 'V' }] }],
    awards: [{ award: 'NRC賞', tier: '優秀賞', video: '', uploader: 'い', title: 'U' }] })})`)).toEqual([
    { season: '2026-autumn', ranking: 'Top 100', place: 2, video: 'sm1', singer: 'あ', account: '5', title: 'T' },
    { season: '2026-autumn', ranking: 'Top 100', place: 3, video: 'sm2', singer: 'え', article: 'Glutamine', title: 'V' },
    { season: '2026-autumn', award: 'NRC賞', tier: '優秀賞', singer: 'い', title: 'U' }]));

  it('one winner per ranking', () => expect(m.eval(`M._winners(${toLua({ rankings: [
    { label: 'Top 100', rows: [{ rank: 1, uploader: 'A', title: 'T' }, { rank: 2, uploader: 'B', title: 'U' }] }, { label: 'Rookie', rows: [] }] })}, {})`))
    .toMatch(/^(?=.*Top 100)(?=.*A)(?!.*Rookie)(?!.*B)/s));

  const chosen = { label: 'Ine', winners: [{ video: 'sm5', uploader: 'W', title: 'T' }, { video: 'sm6', uploader: 'X', title: 'U' }],
    rows: [{ rank: 1, video: 'sm4', uploader: 'First', title: 'F' }, { rank: 38, video: 'sm5', uploader: 'W', title: 'T' }] };
  it('a producer chooses the winners, whatever their place', () => {
    const out = m.eval(`M._winners(${toLua({ rankings: [chosen] })}, {})`);
    expect(out).toMatch(/Ine[^|]*chosen by the producer/);
    expect(out).toMatch(/W[\s\S]*X/);
    expect(out).not.toContain('First');
  });
  it('an article typed in the ranking counts for the winner too', () => {
    const rows = chosen.rows.map((row) => (row.video === 'sm5' ? { ...row, article: 'Sou' } : row));
    expect(m.eval(`M._winners(${toLua({ rankings: [{ ...chosen, rows }] })}, {})`)).toContain('[[Sou]]');
  });
  it('winners in Bucket, with their place if they have one', () => expect(m.json(`M._bucketRows(${toLua({ season: 's', rankings: [chosen] })})`)).toEqual([
    { season: 's', ranking: 'Ine', place: 1, video: 'sm4', singer: 'First', title: 'F' },
    { season: 's', ranking: 'Ine', place: 38, video: 'sm5', singer: 'W', title: 'T', award: 'Winner' },
    { season: 's', ranking: 'Ine', video: 'sm6', singer: 'X', title: 'U', award: 'Winner' }]));

  const seasons = [{ slug: 'c' }, { slug: 'b' }, { slug: 'a' }];
  it.each([['c', ['b', '-']], ['b', ['a', 'c']], ['a', ['-', 'b']], ['x', ['-', '-']]])('before and after %s', (slug, out) => expect(m.json(
    `(function() local x, y = M._around(${toLua(seasons)}, '${slug}'); return { x and x.slug or '-', y and y.slug or '-' } end)()`)).toEqual(out));
});

describe('Module:Utaodo Collection results', () => {
  const slugs = (rows: object[]) => (m.json(`M._sortResults(${toLua(rows)})`) as any[]).map((r) => `${r.season} ${r.place ?? r.award}`);
  it('newest first, awards last', () => expect(slugs([{ season: '2025-spring', place: 1 }, { season: '2025-autumn', award: 'X' },
    { season: '2025-autumn', place: 9 }, { season: '2026-spring', place: 50 }, { season: '2025-autumn', place: 2 }]))
    .toEqual(['2026-spring 50', '2025-autumn 2', '2025-autumn 9', '2025-autumn X', '2025-spring 1']));

  it('LAN is not LaN', () => expect(m.json(`M._mine({{article='LAN',place=1},{article='LaN',place=2}}, 'LaN')`)).toEqual([{ article: 'LaN', place: 2 }]));
  it('a row given to somebody else is not mine', () => expect(m.json(`M._mine({{account='1',place=1},{account='1',article='Other',place=2}}, 'Me', {['1']=true})`))
    .toEqual([{ account: '1', place: 1 }]));
  it('both accounts, each place once', () => expect(m.json(`M._mine({{season='s',ranking='R',video='sm1',account='1',article='Me',place=1},{season='s',ranking='R',video='sm1',account='1',article='Me',place=1},{season='s',ranking='R',video='sm2',account='2',place=2}}, 'Me', {['1']=true,['2']=true})`))
    .toHaveLength(2));

  it('accounts of one page only, exact name, not the shared ones', () => expect(m.json(
    `M._own({{page_name='LAN',account_key='1'},{page_name='LaN',account_key='2'},{page_name='LaN',account_key='3'},{page_name='X',account_key='3'}}, 'LaN')`)).toEqual({ 2: true }));

  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ season: '2025-autumn', ranking: 'Top 100', place: i + 1, title: 'T', video: 'sm1' }));
  it('folds after 8', () => {
    expect(m.eval(`M._results(${toLua(rows(8))}, {})`)).not.toContain('mw-collapsible');
    const long = m.eval(`M._results(${toLua(rows(11))}, {})`);
    expect(long).toContain('3 more');
    expect(long.match(/class="udc-result"/g)).toHaveLength(11);
  });
  it('season with its page and name', () => expect(m.eval(`M._results(${toLua(rows(1))}, {{slug='2025-autumn',page='Utaodo Collection/2025/Autumn',label='Autumn 2025'}})`))
    .toContain('[[Utaodo Collection/2025/Autumn|Autumn 2025]]'));
  it('awards show the prize', () => {
    const out = m.eval(`M._results({{season='2025-autumn',award='NRC賞',tier='優秀賞',title='T'}}, {})`);
    expect(out).toContain('優秀賞');
    expect(out).not.toContain('nil');
  });
  it('a winner of a producer category', () => {
    const out = m.eval(`M._results({{season='s',ranking='Ine',award='Winner',place=38,title='T'}}, {})`);
    expect(out).toContain('Ine<div class="udc-sub">Winner</div>');
    expect(out).toContain('#38');
  });
  it('nothing to show', () => expect(m.eval(`M._results({}, {})`)).toBe(''));
});
