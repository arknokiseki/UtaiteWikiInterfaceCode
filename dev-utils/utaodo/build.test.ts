import { findVideos, keepEdits, problems, problemsOfOthers, removed, seasonsLua } from './build.ts';
import { readFileSync } from 'node:fs';
import { parseCsv, type Row } from './read.ts';
import { SEASONS } from './seasons.ts';

const r = (rank: number, video = `sm${rank}`, uploader = 'A'): Row => ({ rank, video, uploader, title: 'T' });

it.each([
  ['fine', [r(1), r(2)], []], ['a gap', [r(1), r(3)], ['rank 2 is missing']],
  ['a rank twice', [r(1), r(1, 'sm9')], ['rank 1 is there twice', 'rank 2 is missing']],
  ['a video twice', [r(1), r(2, 'sm1')], ['sm1 is there twice']], ['no name', [r(1), r(2, 'sm2', '')], ['rank 2 has no name']],
  ['no video', [r(1), r(2, '')], ['rank 2 has no video']], ['too few', [r(1)], ['1 row instead of 2']], ['nothing', [], ['0 rows instead of 2']],
])('%s', (_name, rows, out) => expect(problems({ id: 'x', label: 'X', rows }, 2)).toEqual(out));

it('winners and awards need a name, a title and a video; an award may have no video', () => {
  const x = { video: 'sm9', uploader: 'A', title: 'T' };
  expect(problemsOfOthers([x, { ...x, award: 'N', tier: '', video: '' }])).toEqual([]);
  expect(problemsOfOthers([{ ...x, uploader: '', title: '' }, { ...x, video: 'sm' }, { ...x, award: 'N', tier: '', video: 'http' }])).toEqual(
    ['winner sm9 has no name', 'winner sm9 has no title', 'winner sm has no video', 'award "N" http has no video']);
});

describe('awards without a video', () => {
  const rows: Row[] = [{ rank: 1, video: 'sm1', uploader: '黒兎 ウル', title: '「アルカリレットウセイ / かいりきベア」歌ってみた' }, { rank: 2, video: 'sm2', uploader: 'えぬ（歌い手）', title: '千本桜' },
    { rank: 3, video: 'sm3', uploader: 'えぬ（歌い手）', title: '千本桜 ver.2' }];
  const find = (uploader: string, title: string) => findVideos([{ award: 'N', tier: 'T', video: '', uploader, title }], [{ id: 'x', label: 'X', rows }, { id: 'y', label: 'Y', rows: rows.slice(0, 1) }])[0].video;
  it.each([['黒兎ウル', 'アルカリレットウセイ [x]', 'sm1'], ['黒兎ウル', 'ロキ', ''], ['ウサギ', 'アルカリレットウセイ', ''], ['えぬ', '千本桜', '']])(
    '%s, %s: %j', (uploader, title, out) => expect(find(uploader, title)).toBe(out));
});

describe('edits on the wiki', () => {
  const season = (row: object, award: object = {}) => ({
    season: 's', name: 'n', label: 'l', awards: [{ award: 'N', tier: 'T', video: '', uploader: 'A', title: 'T', ...award }],
    rankings: [{ id: 'x', label: 'X', rows: [{ ...r(1), ...row }] }],
  });
  it('stay after another import', () => {
    const out = keepEdits(season({ title: 'New', title_romaji: 'Old R' }), season({ article: 'Sou', title_romaji: 'R' }, { article: 'Cocoa' }));
    expect(out.rankings[0].rows[0]).toMatchObject({ title: 'New', article: 'Sou', title_romaji: 'R' });
    expect(out.awards[0].article).toBe('Cocoa');
  });
  it('a winner gets what was filled in at their place', () => {
    const won = season({ video: 'sm1' });
    won.rankings[0] = { ...won.rankings[0], winners: [{ video: 'sm1', uploader: 'A', title: 'T' }] } as any;
    expect((keepEdits(won, season({ article: 'Sou' })).rankings[0] as any).winners[0].article).toBe('Sou');
  });
  it('a value from the import stays if the wiki has none', () => expect(keepEdits(season({ title_romaji: 'R' }), season({})).rankings[0].rows[0].title_romaji).toBe('R'));
  it('the account of a deleted video stays, a new one wins', () => {
    expect(keepEdits(season({}), season({ user: '5' })).rankings[0].rows[0].user).toBe('5');
    expect(keepEdits(season({ user: '6' }), season({ user: '5' })).rankings[0].rows[0].user).toBe('6');
  });
  it('names what would be removed', () => {
    const live = season({});
    live.awards.push({ award: 'M', tier: 'U', video: '', uploader: 'B', title: 'V' });
    expect(removed(season({}), live)).toEqual(['M, U: B – V']);
    expect(removed(season({ title: 'New', uploader: 'Corrected' }), season({}))).toEqual([]);
    expect(removed(season({ video: 'sm8' }), season({}))).toEqual(['X: sm1 A']);
  });
  it('first import', () => expect(keepEdits(season({}), null)).toEqual(season({})));
});

describe('seasons', () => {
  it('ten, newest first, with matching pages and names', () => {
    expect(SEASONS.map((s) => s.slug)).toEqual(['2026-autumn', '2026-spring', '2025-autumn', '2025-spring', '2024-autumn', '2024-spring', '2023-autumn', '2023-spring', '2022-autumn', '2022-spring']);
    for (const s of SEASONS) {
      const [year, half] = s.slug.split('-');
      expect(s.page).toBe(`Utaodo Collection/${year}/${half[0].toUpperCase()}${half.slice(1)}`);
      expect(s.name).toBe(s.slug >= '2025-autumn' && s.slug !== '2025-spring' ? 'Utaodo Collection' : 'Utattemita Collection');
      if (s.start) expect([s.end! >= s.start, s.start.startsWith(year), !!s.source]).toEqual([true, true, true]);
    }
  });
  it('every producer has a winner, and nobody else', () => {
    const winners = parseCsv(readFileSync('dev-utils/utaodo/winners.csv', 'utf8'));
    const having = [...new Set(winners.map((w) => `${w.season} ${w.ranking}`))].sort();
    expect(having).toEqual(SEASONS.flatMap((s) => s.rankings.filter((x) => x.producer).map((x) => `${s.slug} ${x.id}`)).sort());
  });
  it('3,556 places', () => expect(SEASONS.flatMap((s) => s.rankings).reduce((sum, x) => sum + x.expected, 0)).toBe(3556));
  it('as Lua, quotes safe', () => expect(seasonsLua([{ ...SEASONS[0], label: "It's", start: undefined, end: undefined }])).toContain("label = 'It\\'s', url ="));
});
