import { awardsFromCsv, parseCsv, rowsFromCsv, rowsFromSite, winnersFromCsv } from './read.ts';

const csv = (row: object) => rowsFromCsv([{ rank: '1', video_id: 'sm1', uploader_raw: '', uploader_rom: '', title_raw: 'T', title_rom: '', ...row }])[0];

const card = (rank: number, video: string, title: string, name: string) => `<div class="ranked-card is-rank-${rank}"><span class="rank-badge" aria-label="第${rank}位"></span>
  <a
    class="ranking-card"
    href="https://www.nicovideo.jp/watch/${video}"
    target="_blank"
  ><span class="ranking-card-thumb"><img class="ranking-card-thumb-img" src="/x.jpg" alt="" /></span>
    <span class="ranking-card-content"><span class="ranking-card-text">${title}</span>
      <span class="ranking-card-user">

        <span class="ranking-card-username">${name}</span></span></span></a></div>`;
const cards = card(1, 'sm46816694', 'キングスレイヤー / マイキP 歌ってみた。あられ', 'あられ') + card(2, 'sm1', 'X &lt;3 &#39;Y&#39;', 'A &amp; B');
const SITE_SAMPLE = `<section class="winner is-uta"><a class="ranking-card" href="https://www.nicovideo.jp/watch/sm46816694"><span class="ranking-card-text">W</span></a></section>
<section class="final-ranking" data-final-ranking><div class="final-ranking-grid is-pc" data-x><div class="ranking-row is-row-1">${cards}</div></div>
<div class="final-ranking-grid is-sp">${cards}</div></section>`;

describe('CSV files of the earlier tool', () => {
  it('older files keep the Japanese name in uploader_rom', () => expect(csv({ rank: '2', video_id: 'sm40378252', uploader_rom: 'あらき' })).toEqual(
    { rank: 2, video: 'sm40378252', uploader: 'あらき', title: 'T' }));
  it('newer files have both', () => expect(csv({ uploader_raw: 'あ', uploader_rom: 'A', title_rom: 'R' })).toMatchObject({ uploader: 'あ', uploader_romaji: 'A', title_romaji: 'R' }));
  it('an account if the source has one', () => expect(csv({ uploader_raw: 'A', account: '5' }).user).toBe('5'));
  it('names that the site skipped', () => {
    expect(csv({ video_id: 'sm42112643', uploader_raw: '投稿者名取得をスキップしました' }).uploader).toBe('KqI');
    expect(csv({ uploader_raw: '投稿者名取得をスキップしました' }).uploader).toBe('');
  });
  it('leftover brackets go', () => expect(csv({ uploader_rom: '[[NG。[ノイズガアル。]]]' }).uploader).toBe('NG。[ノイズガアル。]'));
  it('own brackets stay', () => expect(csv({ uploader_raw: '[X]' }).uploader).toBe('[X]'));
  it('quotes, commas, line breaks and a BOM', () => expect(parseCsv('\ufeffa,b\r\n"x, ""y""","1\n2"\r\n')).toEqual([{ a: 'x, "y"', b: '1\n2' }]));
  it('text as MediaWiki saves it: composed, without control characters, on one line', () => {
    expect(csv({ title_raw: 'か\u3099\u0008 a\n b\u200b ' }).title).toBe('が a b');
  });
});

describe('winners', () => {
  const rows = [{ rank: 38, video: 'sm5', uploader: 'うに茶', title: 'T', title_romaji: 'R' }];
  it('as in the ranking, or as written if they have no place', () => expect(winnersFromCsv(
    [{ video_id: 'sm5', uploader_raw: '', title_raw: '' }, { video_id: 'sm6', uploader_raw: 'Kili', title_raw: 'U' }], rows)).toEqual(
    [{ video: 'sm5', uploader: 'うに茶', title: 'T', title_romaji: 'R' }, { video: 'sm6', uploader: 'Kili', title: 'U' }]));
});

describe('official site', () => {
  it('desktop grid only, rank from the class', () => expect(rowsFromSite(SITE_SAMPLE)).toEqual([
    { rank: 1, video: 'sm46816694', uploader: 'あられ', title: 'キングスレイヤー / マイキP 歌ってみた。あられ' },
    { rank: 2, video: 'sm1', uploader: 'A & B', title: "X <3 'Y'" }]));
  it('says so when the site looks different', () => expect(() => rowsFromSite('<main>new design</main>')).toThrow('final-ranking-grid'));
});

describe('awards', () => {
  const row = (award: string, tier: string, uploader_raw = 'A') => ({ award, tier, video_id: '', uploader_raw, title_raw: 'T' });
  it('the main prize first, awards in their order', () => expect(awardsFromCsv([row('N', '優秀賞'), row('N', '入選'), row('N', '特別賞 N'), row('J', '戦士賞'), row('J', 'J大賞'), row('N', '優秀賞', 'B')])
    .map((a) => `${a.award} ${a.tier} ${a.uploader}`)).toEqual(['N 特別賞 N A', 'N 優秀賞 A', 'N 優秀賞 B', 'N 入選 A', 'J J大賞 A', 'J 戦士賞 A']));
});
